import { IsEnum, IsNotEmpty, IsString } from 'class-validator';

export enum DocumentType {
  RESUME = 'resume',
  COVER_LETTER = 'cover_letter',
  PORTFOLIO = 'portfolio',
  OTHER = 'other',
}

export class CreateCandidateDocumentDto {
  @IsEnum(DocumentType, {
    message: `documentType must be one of: ${Object.values(DocumentType).join(', ')}`,
  })
  documentType!: DocumentType;

  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  rawText!: string;
}