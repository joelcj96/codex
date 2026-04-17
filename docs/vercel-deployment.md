# Codex Vercel Deployment

## What Goes Where

This repository is a monorepo with two deploy targets:

- `apps/web`: Next.js frontend. This is the part that should be deployed to Vercel.
- `apps/api`: Express + Socket.IO + Prisma + Redis backend. This should be deployed to a Node host such as Railway, Render, Fly.io, Azure App Service, or a VPS.

The backend is not a good fit for Vercel in its current form because it depends on:

- a long-running Express server
- Socket.IO real-time connections
- Redis-backed rate limiting and notifications
- in-process scheduled jobs

## Vercel Project Settings

When creating the Vercel project:

1. Import the GitHub repository.
2. Set the Root Directory to `apps/web`.
3. Framework Preset: `Next.js`.
4. Build Command: `npm run build`.
5. Install Command: `npm install`.
6. Output Directory: leave blank.

## Required Frontend Environment Variables

Set these in Vercel for the `apps/web` project:

- `NEXT_PUBLIC_APP_URL=https://your-vercel-domain.vercel.app`
- `NEXT_PUBLIC_API_URL=https://your-api-domain/api/v1`
- `NEXT_PUBLIC_WS_URL=https://your-api-domain`

If your backend host gives you a plain WebSocket or HTTPS endpoint, point `NEXT_PUBLIC_WS_URL` at the same backend origin used by Socket.IO.

## Backend Requirements Before Frontend Goes Live

Your backend host must provide:

- PostgreSQL database for Prisma
- Redis instance
- Node.js 20+
- persistent HTTP server support
- WebSocket support for Socket.IO

Expected backend environment variables include:

- `DATABASE_URL`
- `REDIS_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `OPENAI_API_KEY`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GITHUB_CLIENT_ID`
- `GITHUB_CLIENT_SECRET`
- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_WS_URL`
- storage, email, and payment credentials if those features are used in production

## Deployment Order

1. Deploy the backend first.
2. Run Prisma migrations on the backend deployment.
3. Confirm backend health, auth, and Socket.IO connectivity.
4. Deploy the frontend on Vercel.
5. Set Vercel frontend env vars to the deployed backend URLs.

## Production Checks

After deployment, verify:

- login and registration work
- authenticated dashboard loads
- API requests hit the deployed backend
- Socket.IO community and messaging connect successfully
- OAuth callback URLs match the production domains
