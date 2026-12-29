# Clarity
Less noise. More direction.

Clarity pairs the Soft Editorial React/Vite workspace with Express, Google Identity Services, MongoDB, GridFS and server-side Gemini. See [SETUP.md](SETUP.md) for detailed instructions.

## Quick start
Use Node 24 and npm. From this directory run

    npm ci
    npm run dev

Open http://localhost:5174. Without frontend account configuration the labeled browser demo opens. Its example data and IndexedDB recordings are local to the browser profile. Do not use it for confidential material.

For a private workspace configure .env from .env.example and run in separate terminals

    npm run api
    npm run dev

Start npm run worker only with the configured Redis, Gemini and transcription services. The API listens on port 5000 by default.

## Verification

    npm run check
    npm run lint
    npm run build
    npm run build:server
    npm run test:server
    npm run test:auth

Use an unconfigured demo build for npm test and node tests/offline.mjs. Browser tests require Google Chrome. The server suite uses temporary MongoDB with synthetic identity fixtures. It may download MongoDB on first use.

[Deployment](docs/DEPLOYMENT.md) · [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Design](docs/DESIGN_SYSTEM.md)
