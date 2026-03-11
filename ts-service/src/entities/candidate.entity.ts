import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
} from 'typeorm';

import { SampleWorkspace } from './sample-workspace.entity';
import { CandidateDocument } from './candidate-document.entity';
import { CandidateSummary } from './candidate-summary.entity';

@Entity({ name: 'candidates' })
export class Candidate {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ name: 'workspace_id', type: 'varchar', length: 64 })
  workspaceId!: string;

  @Column({ name: 'full_name', type: 'varchar', length: 160 })
  fullName!: string;

  @Column({ type: 'varchar', length: 160, nullable: true })
  email!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @ManyToOne(() => SampleWorkspace, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace!: SampleWorkspace;

  @OneToMany(() => CandidateDocument, (doc) => doc.candidate)
  documents!: CandidateDocument[];

  @OneToMany(() => CandidateSummary, (summary) => summary.candidate)
  summaries!: CandidateSummary[];
}