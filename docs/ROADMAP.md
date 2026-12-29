# Clarity delivery status
The approved Soft Editorial Vite dashboard, typography, landscape banner, and responsive navigation are preserved. A checked item describes code or local evidence, not a live production release.

## Implemented
- [x] Separate labeled local demo mode and Google Identity Services account mode, authentication gate, session restoration, onboarding, preferences, logout, account switching (`disableAutoSelect`), and per-user TanStack Query keys.
- [x] Express REST API (`server/src`), server-side Google ID token verification (signature, issuer, audience, expiration, atomic nonce consumption, session rotation), HTTP-only `SameSite=Lax` cookies (`__Host-clarity` + `Secure` in production), CSRF header and Origin checks, Helmet, restricted CORS, rate limiting (`trust proxy` configured before limiter in production), input validation (Zod), account export and confirmed account deletion.
- [x] MongoDB Atlas / Mongoose schemas (`User`, `Workspace`, `Entry` discriminators for `InboxItem`, `Task`, `CalendarEvent`, `LearningItem`, `Opportunity`, `Hackathon`, `Project`, `PersonalGoal`, `Habit`, `JournalEntry`, `Note`, `Recording`, `AIConversation`, `Notification`, `UserPreference`, plus `Attachment`, `ProcessingJob`, `TranscriptSegment`, `AISuggestion`, `Usage`), compound owner indexes, text search index, and GridFS private binary storage behind authenticated Express endpoints. Obsolete `supabase/` directory removed.
- [x] Strict user data isolation: every authenticated read, write, reference lookup, delete, search, export, attachment download, AI retrieval, and background worker job derives and enforces `userId` from the verified server session.
- [x] Task board, list, calendar, timeline, drag moves with undo, editing, archive, calendar periods, event time fields, and basic recurrence.
- [x] Smart Inbox conversion, attachments, Learning progress cards/milestones/expiration/resource links/detail pages, application stages, hackathon team fields, project details, personal entries, and habit check-ins.
- [x] Knowledge Vault collections, favorites, tags, checklists, Markdown formatting editor with autosave, search, related links, Markdown export, and print-to-PDF.
- [x] Recording Studio with MediaRecorder controls, live waveform, timer, bookmarks, IndexedDB chunked recording recovery, local playback, and authenticated GridFS upload with progress.
- [x] Gemini (`@google/genai`) server-side structured assistant with configurable `GEMINI_MODEL`, optional `GEMINI_EMBEDDING_MODEL`, deduplicated owner-scoped context retrieval, NDJSON streaming responses, conversation history, suggested prompts, per-user hourly/daily budgets, and explicit user confirmation before creating tasks.
- [x] BullMQ + Redis processing worker (`server/src/worker.ts`) with configurable OpenAI `whisper-1` transcription adapter, optional FFmpeg chunked decoding for long audio, per-part transcript caching for retries, full multi-chunk note field merging across all 12 structured sections, cancellation, and owner-scoped cleanup on deletion.
- [x] Static PWA shell, offline notice, per-owner task recovery draft, JSON export, optional reviewed local demo import, and deployment configuration.

## Local verification
- [x] TypeScript (`npm run check`), ESLint (`npm run lint`), production Vite build (`npm run build`), and server bundle (`npm run build:server`).
- [x] `npm run test:server`: MongoDB Memory Server integration tests with two synthetic Google identities covering all modules, ownership enforcement, reference validation, cross-device reads, GridFS private playback, job isolation/retry/deletion, AI context isolation and budget enforcement, export, and confirmed account deletion.
- [x] `npm run test:auth`: Browser verification with mocked GIS and API covering signup, onboarding, streamed AI action review/approval, task persistence across reload, logout, account switching, and isolation.
- [x] `npm test` and `node tests/offline.mjs` against a demo build (check latest run output).

## Still open
- [ ] Run live end-to-end verification with real MongoDB Atlas, Google OAuth Web Client ID, Gemini API key/model, OpenAI transcription key, Redis, and FFmpeg from `docs/DEPLOYMENT.md`.
- [ ] Normalize embedded module details further if needed (e.g., enforced dependency graphs, rich project boards, reminder delivery, time-block resizing).
- [ ] Expand file analysis beyond text/PDF/PNG/JPEG (e.g., binary Office document extraction) and add multi-turn thread grouping in AI Assistant history.
- [ ] Improve multi-device conflict handling, attachment replacement, orphan reconciliation, and resumable chunked uploads beyond 50 MiB.
- [ ] Verify speaker diarization (not supported by the current adapter), real-device mobile recording suspension/recovery, offline installation, provider safety, accessibility, and multi-replica rate-limit store before public launch.
