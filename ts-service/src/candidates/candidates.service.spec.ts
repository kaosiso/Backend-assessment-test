import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ForbiddenException } from '@nestjs/common';

import { Candidate } from '../entities/candidate.entity';
import { CandidateDocument } from '../entities/candidate-document.entity';
import { CandidateSummary } from '../entities/candidate-summary.entity';
import { SampleWorkspace } from '../entities/sample-workspace.entity';
import { QueueService } from '../queue/queue.service';
import { SUMMARIZATION_PROVIDER } from '../llm/summarization-provider.interface';
import { CandidatesService } from './candidates.service';

describe('CandidatesService', () => {
  let service: CandidatesService;

  const workspaceRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const candidateRepository = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const documentRepository = {
    create: jest.fn(),
    save: jest.fn(),
    find: jest.fn(),
  };

  const summaryRepository = {
    create: jest.fn(),
    save: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };

  const queueService = {
    enqueue: jest.fn(),
  };

  const fakeSummarizationProvider = {
    generateCandidateSummary: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CandidatesService,
        { provide: getRepositoryToken(SampleWorkspace), useValue: workspaceRepository },
        { provide: getRepositoryToken(Candidate), useValue: candidateRepository },
        { provide: getRepositoryToken(CandidateDocument), useValue: documentRepository },
        { provide: getRepositoryToken(CandidateSummary), useValue: summaryRepository },
        { provide: QueueService, useValue: queueService },
        { provide: SUMMARIZATION_PROVIDER, useValue: fakeSummarizationProvider },
      ],
    }).compile();

    service = module.get<CandidatesService>(CandidatesService);
  });

  // ── createCandidate ────────────────────────────────────────────────

  describe('createCandidate', () => {
    it('creates a candidate within the current workspace', async () => {
      workspaceRepository.findOne.mockResolvedValue({ id: 'workspace-1' });
      candidateRepository.create.mockImplementation((v: unknown) => v);
      candidateRepository.save.mockImplementation(async (v: unknown) => v);

      const result = await service.createCandidate(
        { userId: 'user-1', workspaceId: 'workspace-1' },
        { fullName: 'John Doe', email: 'john@example.com' },
      );

      expect(result.fullName).toBe('John Doe');
      expect(result.workspaceId).toBe('workspace-1');
    });
  });

  // ── uploadDocument ─────────────────────────────────────────────────

  describe('uploadDocument', () => {
    it('uploads a document for a candidate in the same workspace', async () => {
      workspaceRepository.findOne.mockResolvedValue({ id: 'workspace-1' });
      candidateRepository.findOne.mockResolvedValue({
        id: 'candidate-1',
        workspaceId: 'workspace-1',
      });
      documentRepository.create.mockImplementation((v: unknown) => v);
      documentRepository.save.mockImplementation(async (v: unknown) => v);

      const result = await service.uploadDocument(
        { userId: 'user-1', workspaceId: 'workspace-1' },
        'candidate-1',
        { documentType: 'resume' as any, fileName: 'cv.pdf', rawText: 'some text' },
      );

      expect(result.candidateId).toBe('candidate-1');
      expect(result.fileName).toBe('cv.pdf');
      expect(result.rawText).toBe('some text');
    });

    it('throws 404 if candidate does not exist', async () => {
      workspaceRepository.findOne.mockResolvedValue({ id: 'workspace-1' });
      candidateRepository.findOne.mockResolvedValue(null);

      await expect(
        service.uploadDocument(
          { userId: 'user-1', workspaceId: 'workspace-1' },
          'non-existent',
          { documentType: 'resume' as any, fileName: 'cv.pdf', rawText: 'text' },
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws 403 if candidate belongs to a different workspace', async () => {
      workspaceRepository.findOne.mockResolvedValue({ id: 'workspace-1' });
      candidateRepository.findOne.mockResolvedValue({
        id: 'candidate-1',
        workspaceId: 'workspace-2',
      });

      await expect(
        service.uploadDocument(
          { userId: 'user-1', workspaceId: 'workspace-1' },
          'candidate-1',
          { documentType: 'resume' as any, fileName: 'cv.pdf', rawText: 'text' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ── requestSummary ─────────────────────────────────────────────────

  describe('requestSummary', () => {
    it('creates a pending summary and enqueues a job', async () => {
      workspaceRepository.findOne.mockResolvedValue({ id: 'workspace-1' });
      candidateRepository.findOne.mockResolvedValue({
        id: 'candidate-1',
        workspaceId: 'workspace-1',
      });
      summaryRepository.create.mockImplementation((v: unknown) => v);
      summaryRepository.save.mockImplementation(async (v: unknown) => v);
      summaryRepository.update.mockResolvedValue({});
      documentRepository.find.mockResolvedValue([]);
      fakeSummarizationProvider.generateCandidateSummary.mockResolvedValue({
        score: 80,
        strengths: ['Good communication'],
        concerns: ['Limited experience'],
        summary: 'A solid candidate.',
        recommendedDecision: 'advance',
      });

      const result = await service.requestSummary(
        { userId: 'user-1', workspaceId: 'workspace-1' },
        'candidate-1',
      );

      expect(result.status).toBe('pending');
      expect(result.candidateId).toBe('candidate-1');
      expect(queueService.enqueue).toHaveBeenCalledWith(
        'candidate.summary.generate',
        expect.objectContaining({ candidateId: 'candidate-1' }),
      );
    });
  });

  // ── listSummaries ──────────────────────────────────────────────────

  describe('listSummaries', () => {
    it('returns summaries for a candidate in the same workspace', async () => {
      candidateRepository.findOne.mockResolvedValue({
        id: 'candidate-1',
        workspaceId: 'workspace-1',
      });
      summaryRepository.find.mockResolvedValue([
        { id: 'summary-1', candidateId: 'candidate-1', status: 'completed' },
      ]);

      const result = await service.listSummaries(
        { userId: 'user-1', workspaceId: 'workspace-1' },
        'candidate-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].status).toBe('completed');
    });
  });

  // ── getSummary ─────────────────────────────────────────────────────

  describe('getSummary', () => {
    it('returns a single summary', async () => {
      candidateRepository.findOne.mockResolvedValue({
        id: 'candidate-1',
        workspaceId: 'workspace-1',
      });
      summaryRepository.findOne.mockResolvedValue({
        id: 'summary-1',
        candidateId: 'candidate-1',
        status: 'completed',
      });

      const result = await service.getSummary(
        { userId: 'user-1', workspaceId: 'workspace-1' },
        'candidate-1',
        'summary-1',
      );

      expect(result.id).toBe('summary-1');
      expect(result.status).toBe('completed');
    });

    it('throws 404 if summary does not exist', async () => {
      candidateRepository.findOne.mockResolvedValue({
        id: 'candidate-1',
        workspaceId: 'workspace-1',
      });
      summaryRepository.findOne.mockResolvedValue(null);

      await expect(
        service.getSummary(
          { userId: 'user-1', workspaceId: 'workspace-1' },
          'candidate-1',
          'non-existent',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});