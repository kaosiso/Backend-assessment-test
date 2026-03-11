import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  CandidateSummaryInput,
  CandidateSummaryResult,
  RecommendedDecision,
  SummarizationProvider,
} from './summarization-provider.interface';

@Injectable()
export class GeminiSummarizationProvider implements SummarizationProvider {
  private readonly logger = new Logger(GeminiSummarizationProvider.name);
  private readonly apiKey: string;
  private readonly model = 'gemini-2.0-flash';

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.getOrThrow<string>('GEMINI_API_KEY');
  }

  async generateCandidateSummary(
    input: CandidateSummaryInput,
  ): Promise<CandidateSummaryResult> {
    const prompt = this.buildPrompt(input);

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      },
    );

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Gemini API error: ${response.status} - ${error}`);
    }

    const data = await response.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!raw) {
      throw new Error('Empty response from Gemini API');
    }

    return this.parseAndValidate(raw);
  }

  private buildPrompt(input: CandidateSummaryInput): string {
    const docs = input.documents
      .map((d, i) => `--- Document ${i + 1} ---\n${d}`)
      .join('\n\n');

    return `
You are a recruitment assistant. Analyze the following candidate documents and return a structured JSON summary.

Candidate ID: ${input.candidateId}

${docs}

Return ONLY a valid JSON object with this exact shape:
{
  "score": <number between 0 and 100>,
  "strengths": [<string>, ...],
  "concerns": [<string>, ...],
  "summary": "<one paragraph summary>",
  "recommendedDecision": "<advance|hold|reject>"
}

Do not include any explanation or markdown. Return only the JSON object.
    `.trim();
  }

  private parseAndValidate(raw: string): CandidateSummaryResult {
    let parsed: unknown;

    try {
      const cleaned = raw.replace(/```json|```/g, '').trim();
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error(`Failed to parse Gemini response as JSON: ${raw}`);
    }

    const result = parsed as Record<string, unknown>;

    if (
      typeof result.score !== 'number' ||
      !Array.isArray(result.strengths) ||
      !Array.isArray(result.concerns) ||
      typeof result.summary !== 'string' ||
      !['advance', 'hold', 'reject'].includes(result.recommendedDecision as string)
    ) {
      throw new Error(`Invalid structure in Gemini response: ${JSON.stringify(result)}`);
    }

    return {
      score: result.score,
      strengths: result.strengths as string[],
      concerns: result.concerns as string[],
      summary: result.summary,
      recommendedDecision: result.recommendedDecision as RecommendedDecision,
    };
  }
}