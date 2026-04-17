# Codex Backend Deployment

## Recommended Target

Deploy the API as a long-running Node service on a host that supports:

- persistent HTTP servers
- WebSockets for Socket.IO
- PostgreSQL
- Redis
- environment variables

Good fits:

- Render Web Service
- Railway service
- Fly.io app
- Azure App Service

Vercel is not the right place for this API in its current form.

## Deployment Shape

This backend is part of an npm workspace monorepo and depends on the shared package in `packages/shared`.
Because of that, deploy from the repository root, not from `apps/api` alone.

Use these commands on your backend host:

- Install Command: `npm install`
- Build Command: `npm run db:generate --workspace @elearning/api`
- Start Command: `npm run db:migrate --workspace @elearning/api && npm run start:prod --workspace @elearning/api`

The `start:prod` script runs the TypeScript server with `tsx`, which avoids blocking deployment on the current API typecheck debt while still running the real production server code.

## Required Environment Variables

Minimum required for a working production deployment:

- `NODE_ENV=production`
- `API_PORT=4000`
- `DATABASE_URL=...`
- `REDIS_URL=...`
- `JWT_ACCESS_SECRET=...`
- `JWT_REFRESH_SECRET=...`
- `NEXT_PUBLIC_APP_URL=https://your-frontend-production-domain`
- `NEXT_PUBLIC_API_URL=https://your-api-domain/api/v1`
- `NEXT_PUBLIC_WS_URL=https://your-api-domain`

Set these too if you use the related features:

- `OPENAI_API_KEY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- `OAUTH_CALLBACK_BASE_URL=https://your-frontend-production-domain`
- `FLUTTERWAVE_SECRET_KEY`
- `FLUTTERWAVE_WEBHOOK_SECRET_HASH`
- storage and SMTP variables from [.env.example](../.env.example)

## CORS And Frontend Domains

The API and Socket.IO server now support multiple production frontend origins.

If you need more than one public frontend domain, set:

- `CORS_ORIGINS=https://your-vercel-domain.vercel.app,https://your-custom-domain.com`

If you only have one public frontend domain, `NEXT_PUBLIC_APP_URL` is enough.

## Order Of Operations

1. Deploy PostgreSQL.
2. Deploy Redis.
3. Create the backend service with the commands above.
4. Set backend environment variables.
5. Start the backend and confirm `GET /api/v1/health` returns `status: ok`.
6. Run the exam repair command once on the production backend environment:
   `npm run db:repair-exams --workspace @elearning/api`
7. Update the Vercel frontend env vars to point at the deployed backend.
8. Redeploy the frontend.

## Frontend Sync

The frontend must use the deployed backend URLs:

- `NEXT_PUBLIC_API_URL=https://your-api-domain/api/v1`
- `NEXT_PUBLIC_WS_URL=https://your-api-domain`

Without this, the live frontend will still talk to localhost or an old backend and the exam fixes will not match production behavior.

## Vercel Login On Phone

If opening the frontend on your phone asks you to sign in to Vercel, that is not your app login.
It is Vercel protection on the URL you copied.

Usually this means one of these is true:

- you copied a preview or deployment URL instead of the public production URL
- Deployment Protection is enabled on the project
- Attack Challenge Mode is enabled in the Vercel Firewall

Use the public production domain for phone testing, and in Vercel check:

1. Settings > Deployment Protection
2. Firewall > Bot Management

If the public production domain should be open, disable those protections for normal user testing.