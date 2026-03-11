import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module';
import { QueueModule } from '../queue/queue.module';
import { LlmModule } from '../llm/llm.module';
import { Candidate } from '../entities/candidate.entity';
import { CandidateDocument } from '../entities/candidate-document.entity';
import { CandidateSummary } from '../entities/candidate-summary.entity';
import { SampleWorkspace } from '../entities/sample-workspace.entity';
import { CandidatesController } from './candidates.controller';
import { CandidatesService } from './candidates.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Candidate,
      CandidateDocument,
      CandidateSummary,
      SampleWorkspace,
    ]),
    AuthModule,
    QueueModule,
    LlmModule,
  ],
  controllers: [CandidatesController],
  providers: [CandidatesService],
})
export class CandidatesModule {}