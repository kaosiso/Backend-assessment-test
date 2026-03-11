# TalentFlow TypeScript Service

NestJS service implementing the candidate document intake and summary workflow (Part B of the backend assessment).

## What Was Built

- Candidate creation with workspace scoping
- Candidate document upload (resume, cover letter, etc.)
- Async summary generation via LLM (Gemini API)
- Summary status tracking (pending → completed / failed)
- Workspace-based access control
- Full test coverage for the candidates service

## Prerequisites

- Node.js 22+
- npm
- PostgreSQL running from repository root:
```bash
docker compose up -d postgres
```

## Setup
```bash
cd ts-service
npm install
cp .env.example .env
```

Then open `.env` and fill in your values:
```env
PORT=3000
DATABASE_URL=postgres://assessment_user:assessment_pass@localhost:5432/assessment_db
NODE_ENV=development
GEMINI_API_KEY=your_gemini_api_key_here
```

Get a free Gemini API key at https://aistudio.google.com/apikey

> If `GEMINI_API_KEY` is not set, the service falls back to the fake summarization provider automatically.

## Run Migrations
```bash
cd ts-service
npm run migration:run
```

## Run Service
```bash
cd ts-service
npm run start:dev
```

Service runs on http://localhost:3000

## Run Tests
```bash
cd ts-service
npm test
```

## API Endpoints

All endpoints require these headers:
- `x-user-id`: any non-empty string (e.g. `user-1`)
- `x-workspace-id`: workspace identifier (e.g. `workspace-1`)

### Candidates

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/candidates` | Create a candidate |
| POST | `/candidates/:candidateId/documents` | Upload a document |
| POST | `/candidates/:candidateId/summaries/generate` | Request summary generation |
| GET | `/candidates/:candidateId/summaries` | List all summaries |
| GET | `/candidates/:candidateId/summaries/:summaryId` | Get a single summary |

### Example: Create a candidate
```json
POST /candidates
{
  "fullName": "John Doe",
  "email": "john@example.com"
}
```

### Example: Upload a document
```json
POST /candidates/:candidateId/documents
{
  "documentType": "resume",
  "fileName": "john-doe-resume.pdf",
  "rawText": "John Doe is a senior software engineer..."
}
```

Valid document types: `resume`, `cover_letter`, `portfolio`, `other`

### Example: Request summary generation
```
POST /candidates/:candidateId/summaries/generate
```

Returns `202 Accepted` with a pending summary record. Summary is processed asynchronously.

## Layout

- `src/candidates/` — main feature module (controller, service, DTOs)
- `src/entities/` — TypeORM entities
- `src/migrations/` — database migrations
- `src/llm/` — summarization provider interface, Gemini provider, fake provider
- `src/queue/` — in-memory queue abstraction
- `src/auth/` — fake auth guard and user decorator
- `src/sample/` — starter example module (reference only)

## NOTES

### Design Decisions

- **Reused `sample_workspaces` table** for workspace isolation instead of creating a new table — avoids duplication and keeps the schema clean.
- **Provider abstraction** — `SummarizationProvider` interface allows swapping LLM providers without touching business logic. Gemini is used in production, fake provider is used in tests.
- **Async processing** — summary generation is fire-and-forget using `processSummary().catch(() => {})`. The queue records the job and the worker updates the summary status independently.
- **Auto workspace creation** — workspaces are created on first use via `ensureWorkspace()`, keeping the API simple without a separate workspace registration step.
- **Header-based auth** — `FakeAuthGuard` reads `x-user-id` and `x-workspace-id` headers. Duplicate headers are handled gracefully by taking the first value.

### Schema Decisions

- `candidates` table references `sample_workspaces` via foreign key for workspace scoping
- `candidate_documents` stores raw text content directly — no file storage needed per assessment instructions
- `candidate_summaries` tracks full status lifecycle with `errorMessage` for debugging failed generations
- All tables use UUID primary keys and `timestamptz` for timestamps

### LLM Provider

- **Provider used**: Google Gemini (`gemini-2.0-flash`)
- **Configuration**: Set `GEMINI_API_KEY` in `.env`
- **Structured output**: Response is requested as JSON and validated before saving
- **Fallback**: If API key is not set, fake provider is used automatically
- **Limitations**: Free tier has low rate limits (15 RPM, 1500 RPD). If quota is exceeded, summary status will be set to `failed` with the error message stored.

### What I Would Improve With More Time

- Add pagination to `GET /candidates/:candidateId/summaries`
- Add retry logic for failed Gemini API calls
- Add e2e tests using a test database
- Add a `GET /candidates` endpoint to list all candidates in a workspace
- Move workspace creation to a dedicated endpoint instead of auto-creating on first use