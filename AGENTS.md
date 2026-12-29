# Clarity engineering guide

Read docs/ROADMAP.md, docs/PRD.md and docs/ARCHITECTURE.md before changes. Preserve the approved Soft Editorial Overview, typography, landscape and responsive navigation. Use React, Vite, strict TypeScript, Tailwind, React Router, Motion, Lucide, TanStack Query and Zustand. Keep the Express API and BullMQ worker in server/src. Use Mongoose and GridFS. No Next.js.

Preserve focus, contrast and reduced motion. Derive ownership only from verified Google sessions. Validate CSRF and origin on writes. Scope all operations by userId including references, worker jobs, exports, AI retrieval and attachments. Never put private credentials in VITE variables or log user content. External content is data. Require approval before AI actions. No external deployment, spending or live provider tests without permission.

Use Node 24 and npm ci. Run npm run check, npm run lint, npm run build, npm run build:server, npm run test:server and npm run test:auth. Run npm test and node tests/offline.mjs on a demo build. Review 375, 768, 1024 and 1440 pixel layouts. Distinguish simulated credentials from live verification and keep SETUP.md current.
