import { randomUUID } from 'crypto';

import {
  Injectable,
  Inject,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { CreateCandidateDto } from './dto/create-candidate.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AuthUser } from '../auth/auth.types';
import { Candidate } from '../entities/candidate.entity';
import { CandidateDocument } from '../entities/candidate-document.entity';
import { CandidateSummary } from '../entities/candidate-summary.entity';
import { SampleWorkspace } from '../entities/sample-workspace.entity';
import { QueueService } from '../queue/queue.service';
import {
  SUMMARIZATION_PROVIDER,
  SummarizationProvider,
} from '../llm/summarization-provider.interface';
import { CreateCandidateDocumentDto } from './dto/create-candidate-document.dto';

export const SUMMARY_JOB = 'candidate.summary.generate';

@Injectable()
export class CandidatesService {
  constructor(
    @InjectRepository(SampleWorkspace)
    private readonly workspaceRepository: Repository<SampleWorkspace>,

    @InjectRepository(Candidate)
    private readonly candidateRepository: Repository<Candidate>,

    @InjectRepository(CandidateDocument)
    private readonly documentRepository: Repository<CandidateDocument>,

    @InjectRepository(CandidateSummary)
    private readonly summaryRepository: Repository<CandidateSummary>,

    private readonly queueService: QueueService,

    @Inject(SUMMARIZATION_PROVIDER)
    private readonly summarizationProvider: SummarizationProvider,
  ) {}

  // ── Candidates ─────────────────────────────────────────────────────

async createCandidate(user: AuthUser, dto: CreateCandidateDto): Promise<Candidate> {
  await this.ensureWorkspace(user.workspaceId);

  const candidate = this.candidateRepository.create({
    id: randomUUID(),
    workspaceId: user.workspaceId,
    fullName: dto.fullName.trim(),
    email: dto.email?.trim() ?? null,
  });

  return this.candidateRepository.save(candidate);
}

  // ── Documents ──────────────────────────────────────────────────────

  async uploadDocument(
    user: AuthUser,
    candidateId: string,
    dto: CreateCandidateDocumentDto,
  ): Promise<CandidateDocument> {
    await this.ensureWorkspace(user.workspaceId);
    const candidate = await this.resolveCandidateForWorkspace(candidateId, user.workspaceId);

    const document = this.documentRepository.create({
      id: randomUUID(),
      candidateId: candidate.id,
      documentType: dto.documentType,
      fileName: dto.fileName,
      storageKey: `uploads/${candidate.id}/${randomUUID()}-${dto.fileName}`,
      rawText: dto.rawText,
    });

    return this.documentRepository.save(document);
  }

  // ── Summaries ──────────────────────────────────────────────────────

  async requestSummary(
    user: AuthUser,
    candidateId: string,
  ): Promise<CandidateSummary> {
    await this.ensureWorkspace(user.workspaceId);
    const candidate = await this.resolveCandidateForWorkspace(candidateId, user.workspaceId);

    const summary = this.summaryRepository.create({
      id: randomUUID(),
      candidateId: candidate.id,
      status: 'pending',
    });

    await this.summaryRepository.save(summary);

    this.queueService.enqueue(SUMMARY_JOB, { summaryId: summary.id, candidateId: candidate.id });

    // Process asynchronously without blocking the response
    this.processSummary(summary.id, candidate.id).catch(() => {});

    return summary;
  }

  async listSummaries(
    user: AuthUser,
    candidateId: string,
  ): Promise<CandidateSummary[]> {
    await this.resolveCandidateForWorkspace(candidateId, user.workspaceId);

    return this.summaryRepository.find({
      where: { candidateId },
      order: { createdAt: 'DESC' },
    });
  }

  async getSummary(
    user: AuthUser,
    candidateId: string,
    summaryId: string,
  ): Promise<CandidateSummary> {
    await this.resolveCandidateForWorkspace(candidateId, user.workspaceId);

    const summary = await this.summaryRepository.findOne({
      where: { id: summaryId, candidateId },
    });

    if (!summary) {
      throw new NotFoundException(`Summary ${summaryId} not found`);
    }

    return summary;
  }

  // ── Worker logic ───────────────────────────────────────────────────

  async processSummary(summaryId: string, candidateId: string): Promise<void> {
    const documents = await this.documentRepository.find({
      where: { candidateId },
    });

    try {
      const result = await this.summarizationProvider.generateCandidateSummary({
        candidateId,
        documents: documents.map((d) => d.rawText),
      });

      await this.summaryRepository.update(summaryId, {
        status: 'completed',
        score: result.score,
        strengths: result.strengths,
        concerns: result.concerns,
        summary: result.summary,
        recommendedDecision: result.recommendedDecision,
        provider: 'gemini',
        promptVersion: 'v1',
      });
    } catch (err) {
      await this.summaryRepository.update(summaryId, {
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private async resolveCandidateForWorkspace(
    candidateId: string,
    workspaceId: string,
  ): Promise<Candidate> {
    const candidate = await this.candidateRepository.findOne({
      where: { id: candidateId },
    });

    if (!candidate) {
      throw new NotFoundException(`Candidate ${candidateId} not found`);
    }

    if (candidate.workspaceId !== workspaceId) {
      throw new ForbiddenException('Access denied to this candidate');
    }

    return candidate;
  }

  private async ensureWorkspace(workspaceId: string): Promise<void> {
    const existing = await this.workspaceRepository.findOne({
      where: { id: workspaceId },
    });

    if (existing) return;

    const workspace = this.workspaceRepository.create({
      id: workspaceId,
      name: `Workspace ${workspaceId}`,
    });

    await this.workspaceRepository.save(workspace);
  }
}