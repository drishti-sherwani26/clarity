# Clarity sign-in setup

Use Node 24 and `npm ci`. For local development, run `npm run api` and
`npm run dev` in separate terminals. With no frontend Google ID the app
opens in demo mode. See [.env.example](.env.example) for account settings
and [the deployment checklist](docs/DEPLOYMENT.md) for production dependencies.

## Render

| Service | Setting | Value |
| --- | --- | --- |
| Static frontend | VITE_API_URL | https://clarity-backend-udsg.onrender.com |
| Static frontend | VITE_GOOGLE_CLIENT_ID | Google Web client ID |
| Express API | GOOGLE_CLIENT_ID | Same Web client ID |
| Express API | CLIENT_URL | https://clarity-frontend-h41z.onrender.com |
| Express API | NODE_ENV | production |

Authorize the exact frontend origin in Google's Web client settings.
Vite embeds public values at build time. Keep MONGODB_URI and SESSION_SECRET
on the API only. Changing the session secret invalidates active sessions.

Each onrender.com hostname is a separate browser site. With a production
Render frontend, the API sets a host-only Secure, HttpOnly session cookie
with SameSite=None. Other frontend hosts use Lax. No cookie flag is needed
in Render. Browsers that reject third-party cookies can still block the
session. For those browsers use HTTPS hosts under one registrable domain
and update both service URLs and the Google authorized origin together.

## Verification

Run `npm run test:server`, `npm run test:auth` and
`npx tsx --test tests/render-auth.test.ts`. The last test needs Chrome
and a temporary MongoDB instance. Set MONGOMS_SYSTEM_BINARY to an installed
mongod executable to skip the test binary download. Google identities are simulated.

After deployment, a fresh browser session should receive a challenge from
GET /auth/session, a 204 from POST /auth/google, and a signed-in user from
the next GET /auth/session. A missing_session log means the challenge
session was unavailable before verification. For google_verification,
check the client IDs and verifier connectivity. Never share cookie values,
tokens, or request bodies in logs.
