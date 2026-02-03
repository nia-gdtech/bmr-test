# BeMore Web

Internal business management web application for BeMore (Gym Management).

## What This App Covers (from System Specification)

- Platform: Web Application
- Primary users/roles: Admin, CS, Trainer, Management
- Key outputs: Database, Dashboard, PDF (Print Forms & Invoice)

## Prerequisites

- Node.js 20+ (recommended: latest LTS)
- npm 10+

## Setup

From this folder:

```bash
npm install
```

Create local environment file:

```bash
copy .env.example .env.local
```

## Database (optional but recommended)

If you want a local database, the repo provides a Docker Postgres service.

From the repository root:

```bash
docker compose up -d
```

Then ensure your `DATABASE_URL` in `.env.local` matches the connection string.

### Prisma workflow note (drift)

This repo currently does not have a complete migration history under `prisma/migrations/` for all models, so `prisma migrate dev` may report **drift** when used against an existing local database.

Recommended for local development:

```bash
npm run db:sync
npm run db:seed
```

If you specifically want to use migrations, it works best on a fresh local dev database (or after a reset).

## Development

Recommended (from repo root):

```bash
npm run dev:all
```

Open http://localhost:3002 (the script auto-picks a free port starting at 3002)

If you want to run web only (from repo root):

```bash
npm run web:dev
```

## Useful Commands

```bash
npm run lint
npm run typecheck
npm run format:check

npm run db:sync
npm run db:seed

# Reset + seed integrated dummy dataset
npm run db:reset:dummy

# Prisma Studio (ensure dummy schema in dev)
# PowerShell:
$env:BEMORE_DB_MODE="dummy"; npm run prisma:studio
```
