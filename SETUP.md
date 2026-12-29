# Clarity setup

Use Node.js 24, npm and a recent browser. Run commands from the directory containing package.json. Do not put server credentials in a VITE variable, the React source, a screenshot or a checked-in file.

## 1. Start the local demo

    npm ci
    npm run dev

Visit http://localhost:5174. With VITE_GOOGLE_CLIENT_ID unset the existing demo opens and is labeled Demo. With it set the account gate opens first and offers Explore local demo. Local records and audio belong to the browser profile and are visible to anyone using it. Do not store confidential material in this mode. The API can start in unconfigured development mode with only /health available.

## 2. Create a private configuration

Copy .env.example to .env without overwriting an existing .env. In PowerShell use the following from the root.

    if (!(Test-Path .env)) { Copy-Item .env.example .env }

Keep PORT=5000, CLIENT_URL=http://localhost:5174 and VITE_API_URL=http://localhost:5000 during local development. Use localhost for both origins. Mixing localhost and 127.0.0.1 can prevent cookies from working. Restart both processes after changes. Vite substitutes public variables at build time.

Generate a session secret privately and copy only the resulting value into SESSION_SECRET. Do not share the printed output. All API replicas must share the same secret.

    node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"

## 3. MongoDB Atlas

1. In an authorized Atlas project select a cluster. Check plan limits and costs before provisioning anything. See [Atlas connections](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/).
2. Under Database Access create a database user separate from your Atlas dashboard login. Give it readWrite on the clarity database only, with permission to create the required collections and indexes.
3. Under Network Access add only the developer IP or trusted backend and worker egress addresses. Avoid unrestricted public access. Keep TLS enabled.
4. Select Connect, Drivers, Node.js. Copy the SRV connection string to MONGODB_URI. URL-encode the username and password components. Include /clarity before the query parameters. The intended form is mongodb+srv://USER:PASSWORD@CLUSTER/clarity?retryWrites=true&w=majority with placeholders replaced.
5. Mongoose creates owner indexes on startup. The session store uses sessions. GridFS creates private.files and private.chunks when used. No SQL migrations are required. Use a new database. Existing remote data is not copied.
6. For a local MongoDB server, MONGODB_URI=mongodb://127.0.0.1:27017/clarity is also supported. Use a distinct disposable database for manual tests.

### Verify the Clarity cluster

The API reads the root `.env` alongside package.json using Node 24's native environment loader before evaluating imports. No dotenv package is needed. Existing shell variables override the file. Keep the file private, including any synced copies. Never use a VITE prefix for the database URI.

For this project use `mongodb+srv://YOUR_USERNAME:YOUR_NEW_PASSWORD@clarity.ytsavex.mongodb.net/clarity?retryWrites=true&w=majority`. With that template or the existing Clarity URI in place, run the following locally to replace its credentials. Enter the raw, newly rotated password at the masked prompt. The helper encodes both components.

    powershell.exe -NoProfile -File .\server\set-atlas.ps1
    npm run verify:atlas
    npm run api

The verification command checks the target, pings Atlas, initializes indexes, inspects the authenticated roles and tests one randomly identified workspace document. It deletes only that test document and confirms removal. Review role warnings even if connectivity succeeds. Use a dedicated database user with only readWrite on clarity. Restart the API after credential changes.

When Node cannot resolve Atlas SRV or TXT on Windows, the backend uses Windows DNS for the named cluster, validates the returned shard suffix and replica set and connects using TLS. No system resolver settings are changed. Check `http://localhost:5000/health` for the database flag. Without Google and session settings the development server exposes only health, even when MongoDB is connected.

## 4. Google Identity Services

1. Choose a project in Google Cloud Console. Configure the Google Auth Platform branding, support email and audience. Add test users when the app is in testing.
2. Create an OAuth client of type Web application. Add http://localhost:5174 under Authorized JavaScript origins and the exact HTTPS frontend origin for production. Origins contain no route or trailing slash. The GIS JavaScript callback is used, so there is no Clarity OAuth redirect endpoint to configure.
3. Copy the same public web client ID into GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID. A Google client secret is not used. Keep Calendar access separate. The optional one-event export uses VITE_GOOGLE_CALENDAR_CLIENT_ID, an enabled Calendar API and explicit user consent.
4. Follow [Google's web client setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) and [ID token verification guide](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).
5. Start the API and frontend. Continue with Google, personalize the empty account, save a task, reload and sign out. Test a different Google identity in a separate browser profile. Switch Google account ends the current session and returns to the GIS chooser. Browser popup or third-party sign-in restrictions can affect the chooser.
6. To copy example records, open Settings, Review local demo import, select specific entries and confirm. Only selected text records are copied. Attachments, recorded audio and cross-record relationships stay local. Repeating the import skips previously copied identifiers.

## 5. Gemini

1. Obtain an authorized server API key from [Google AI Studio](https://aistudio.google.com/apikey). Restrict it appropriately and set GEMINI_API_KEY only for the API and worker.
2. Choose an available model ID from [Gemini models](https://ai.google.dev/gemini-api/docs/models) with structured JSON output, streaming and support for the document types you plan to send. Put the model ID in GEMINI_MODEL. No model ID is assumed. See [structured output](https://ai.google.dev/gemini-api/docs/structured-output).
3. Optionally select a supported embedding model and set GEMINI_EMBEDDING_MODEL. Index individual records from their detail pages. Similarity is computed over the owner's indexed vectors. Re-index after changing embedding models.
4. AI_HOURLY_LIMIT limits requests per user per API process. AI_DAILY_LIMIT is a MongoDB-backed per-user count of provider calls per UTC day including processing chunks, failed attempts and embeddings. These controls do not set a currency limit. Set provider-side quotas and budget alerts separately.
5. Use Ask AI from an entry to include its saved contents. A selected PDF, PNG or JPEG on a supported entry up to 10 MB may be sent to Gemini. Review actions before approval. Do not send confidential third-party material without permission. A configured flag means settings are present, not that credentials or model access have been verified.

## 6. Audio and background processing

- Recording, local recovery and playback work without AI. A browser needs localhost or HTTPS for microphone access. Get consent before recording people. Mobile suspension can interrupt recording. Keep the page visible. Files are limited to 50 MiB.

### Recording Studio on Windows

Use Node 24. In PowerShell, run npm.cmd ci once on a clean checkout. Keep the existing account configuration (MONGODB_URI, SESSION_SECRET, GOOGLE_CLIENT_ID, VITE_GOOGLE_CLIENT_ID). Set GEMINI_API_KEY and GEMINI_MODEL to a Gemini model with audio input and structured JSON output. Leave TRANSCRIPTION_PROVIDER, TRANSCRIPTION_API_KEY and REDIS_URL empty for Gemini and the built-in MongoDB queue.

Before activating a worker, confirm consent to process pending recordings. Starting a worker can resume outstanding jobs and send audio and transcripts to the configured providers. Calls may consume quota or incur costs. Restart the API after .env changes. Run npm.cmd run api and npm.cmd run dev in separate terminals. The API automatically starts the MongoDB worker. No Redis installation or separate worker command is needed. Check Invoke-RestMethod http://localhost:5000/health for processingQueue, speechProvider and processing. These flags describe configuration only.

Pressing Stop with processing enabled saves the private recording and queues transcription, then analysis. Imported or recovered audio requires Save and process. Previously saved sessions can be submitted from their detail pages. Gemini receives audio first and the transcript separately. The review screen requires explicit approval. The original recording remains in GridFS and completed transcripts remain available if analysis fails. Transient failures retry up to three worker attempts. Cancel stops future job updates and cannot recall data already sent.

Optional alternatives:
- For Whisper, set TRANSCRIPTION_PROVIDER=openai and an authorized TRANSCRIPTION_API_KEY. Gemini still handles analysis.
- For BullMQ instead of the integrated queue, set REDIS_URL to a private Redis instance with persistence and noeviction. On Windows with Docker Desktop running, use docker run -d --name clarity-redis -p 127.0.0.1:6379:6379 -v clarity-redis-data:/data redis:7-alpine redis-server --appendonly yes --maxmemory-policy noeviction and set REDIS_URL=redis://127.0.0.1:6379. Start an existing container with docker start clarity-redis. Run npm.cmd run worker separately with the same .env. Finish pending jobs before switching queue modes.
- Uploads are limited to 50 MiB. For recordings above 14 MB (Gemini) or 24 MB (Whisper), install FFmpeg with winget install --id Gyan.FFmpeg -e and set FFMPEG_PATH to the executable path from (Get-Command ffmpeg).Source. The worker converts audio to five-minute WAV chunks. Use short clips for initial verification.
- The worker anchors relative dates to the captured recording time and profile timezone (UTC fallback). Imports without capture metadata use the save time. Confirm ambiguous dates, priorities and relationships in AI review. Events require a date. Approve related parent records before their tasks for direct links. Approve all handles parents first and saves one decision at a time. A failed bulk operation keeps completed decisions. Edits and rejections update the review only.
- To verify locally with authorized provider access, run npm run api and npm run dev (also npm run worker for BullMQ) in separate terminals. Record a short nonsensitive example with a project, a related task and a meeting. Check the transcript and destinations, change a title, reject one item and approve the rest. Reload and reprocess to check duplicate protection. Sign in separately to confirm privacy. Never share real provider keys or private audio in test fixtures.
- No provider needs to be enabled to run the local tests. Live processing can incur usage charges.

## 7. Commands and deployment

Run each development process in its own terminal.

    npm run api
    npm run dev
    npm run worker

The third command is only needed with configured providers and Redis. Open http://localhost:5000/health to inspect service flags. If login fails, verify the allowed origin, matching client IDs, cookies, machine clock and Atlas network settings. Do not paste credentials into logs.

    npm run check
    npm run lint
    npm run build
    npm run build:server
    npm run test:server
    npm run test:auth

Run npm test and node tests/offline.mjs against a demo build with VITE_GOOGLE_CLIENT_ID unset. The server suite starts a temporary local MongoDB and may download the test executable. The browser tests require installed Chrome and use test doubles for external identity, provider responses and microphone input.

See [Deployment](docs/DEPLOYMENT.md) and [remaining verification](docs/ROADMAP.md).

## Verifying accounts and Gemini locally

Run `node server/check-env.mjs` to check the saved root .env without printing secrets. Keep it out of shared folders and source control. Configure Google Identity Services consent and a Web application OAuth client with http://localhost:5174 as an authorized JavaScript origin. Add test accounts when required. Set GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID to the same public client ID. Only the public ID belongs in the browser. Keep MONGODB_URI, SESSION_SECRET (at least 32 random characters), GEMINI_API_KEY, GEMINI_MODEL and optional GEMINI_EMBEDDING_MODEL server-side. Restart both npm run api and npm run dev after edits. Rebuild deployed assets when the public ID changes.

The health endpoint reports configuration only. On first use the SDK looks up the selected generation model and caches successful validation for five minutes. A completed structured reply verifies generation access. A prompt can send selected material, relevant records and up to five prior exchanges to Gemini. Personal entries require explicit selection. Only approve suggested actions after review. Gemini transcription uses the API's integrated MongoDB worker unless you explicitly configure Whisper or Redis.

With permission to use the live providers, sign in with two test accounts in sequence. Leave demo import off. Create a harmless task with the first, refresh and ask for a plan. Reopen history after refresh. Switch to the second account and verify that its dashboard, search and history are empty. Switch back and confirm the original task and reply remain. Automated tests use simulated identities and Gemini plus a disposable MongoDB instance.

## Diagnosing a session 503

If GET /health shows database true and auth false, the running API started without required account settings. Run node server/check-env.mjs and restart the existing API from the project root with npm run api. Environment changes require a restart. Check the startup log for missing variable names or an occupied port. A signed-out GET /auth/session returns HTTP 200 with user null and a private sign-in challenge. Do not share the cookie or challenge. Protected resources still require authentication.

### Gemini recording diagnosis

The configured account accepted gemini-3.5-flash-lite for both WebM transcription and structured recording analysis. A successful model lookup alone does not establish generation access. After changing GEMINI_MODEL, restart the API and any separate worker. Check the backend log for the Gemini stage, HTTP status and sanitized reason. Keep size and count constraints in local Zod validation instead of sending large nested limits to Gemini. Retry uses saved transcript parts. A recording can have a summary and no actionable suggestions.

## Academic planner

Open Academics in the sidebar or go to /academics. Learning stays separate. Restart the API and client after updating. Existing planners load automatically. Demo planning uses browser storage and has no AI or uploads.

1. Enter current score, target score and daily hours. Advanced settings include periods, grading scales and optional cumulative credit weighting. Only enable weighting when your institution uses that formula and both credit totals are known.
2. Paste your syllabus including subjects, units, topics and exam dates (up to 120,000 characters) and/or choose a PDF, PNG or JPEG up to 14 MiB. Generate Study Plan sends the input to the configured Gemini model. Use a model with image and document support. Expand subjects and units, edit names and select topic statuses. Approve & Save stores the reviewed syllabus and uploads an optional source file to private GridFS. Pasted text is processed transiently.
3. After saving, all subjects and units are visible. Mixed topic statuses appear as In Progress. Selecting a unit status updates its underlying rows. In My study plan, choose a subject and unit, enter a date and hours, then use Add session and Save changes. Existing generated sessions stay stored outside this view. Syllabus & goals opens the input and assistant.
4. The academic assistant sends your saved academic data and question to Gemini. AI requests share existing limits. A long syllabus may use multiple requests for subject sections and retries. If a section cannot be validated, capture returns an error without saving a partial plan. Review coverage against the source before approval. Provider errors are sanitized. Check the API console for classified errors without sharing credentials or private documents. If another device saves first, reload before editing.
5. Run node tests/academic.mjs after a demo build. The Chrome test checks four viewport widths. npm run test:auth simulates document review and planning. npm run test:server uses a temporary MongoDB database and simulated identities and providers. Live provider checks require separate approval.
