# Dev Log

## 2026-02-03
- Added a one-command local startup flow from repo root (DB + Prisma sync/seed + Next dev).
- Created root-level shortcut scripts in [package.json](package.json): `npm start` / `npm run dev:all`, plus `npm run db:up` and `npm run db:down`.
- Implemented orchestrator script [scripts/dev-all.ps1](scripts/dev-all.ps1) with:
  - Automatic Postgres start via `docker compose up -d db`
  - DB readiness check (`pg_isready`)
  - Prisma `db:sync` + `db:seed`
  - Auto port selection starting at 3002
  - Recovery flags: `-KillBlockingProcesses` (stop port listeners) and `-ForceUnlock` (remove stale Next dev lock)
- Clarified root cause for prior startup failures: Docker engine not reachable → Prisma DB connection refused.
- Implemented full Branch master data management (CRUD) including `color` (hex) + `status`, with DB as the single source of truth.
- Standardized branch color usage across the app (Branch pills + Scheduling “done” slots read from `Branch.color`, not hardcoded mapping).
- Added Branch CRUD success/failure popup notifications via `?success=...` / `?error=...` flash params.
- Aligned Prisma Studio/CLI with app schema mode selection (`dummy` vs `sync`) via [apps/web/prisma.config.ts](apps/web/prisma.config.ts), preventing accidental queries to `public`.
- Added dummy DB reset tooling (drop/recreate schemas + push/generate/seed) via [apps/web/scripts/reset-dummy-db.mjs](apps/web/scripts/reset-dummy-db.mjs).
- Removed UI-generated demo/fallback data from Analysis Dashboard pages so reports reflect actual DB state (empty state when no data).

### Quickstart (local dev)
- Run everything (DB + Prisma + web): `npm run dev:all`
- Open web: `http://localhost:3002` (the script auto-picks a free port starting at 3002)
- DB only:
  - Up: `npm run db:up`
  - Down: `npm run db:down`
- Reset + seed integrated dummy dataset (apps/web): `cd apps/web` then `npm run db:reset:dummy`
- Prisma Studio (same schema mode as the app):
  - In PowerShell: `$env:BEMORE_DB_MODE="dummy"; cd apps/web; npm run prisma:studio`

## 2026-02-02
- Implemented Business Report page (`/business-assessment`) with comprehensive monthly metrics.
- Shortened navbar label from "Business Assessment" to "Biz Report" in all languages.
- Redesigned page with clean, unified color theme (slate/sky/amber) - removed excessive colorful styling.
- Fixed Membership Person to display as monthly table (active members per month per branch).
- Added 16 metric tables covering all required KPIs:
  1. Monthly Revenue
  2. Monthly New Ticket Sales
  3. Monthly Renewal Ticket Sales
  4. Monthly New Ticket Sales Percentage
  5. Monthly Customer Unit Price
  6. Monthly Inquiry
  7. Monthly Trial Booking (Done)
  8. Monthly Ticket Buyer
  9. Monthly Ticket Buy CVR
  10. Monthly Renewal
  11. Monthly Non-Renewal
  12. Monthly Renewal Percentage
  13. Membership Person (monthly)
  14. Monthly Total Session
  15. Monthly Personal Session Time (per trainer)
  16. Monthly Ticket Details (per branch, per package)
- Each table shows per-branch data with Total and Monthly Average rows.
- Added Export to Excel feature (`/api/business-assessment/export`) with all metric sheets.
- Fixed duplicate React key warning for trainer rows (use trainerId instead of trainerName).
- Added trainer branch code suffix to trainer names (e.g., "Demo Ari (PIK)") to distinguish trainers with same name across branches.
- Added descriptive text under each metric table explaining data source and calculation logic.
- Verified: web typecheck pass.

## 2026-01-25
- Fixed Scheduling grid hydration error by removing invalid nested <tbody> structure (switched date-group rendering to fragments inside a single tbody).
- Updated Scheduling grid visuals to be more readable: clearer date header row, wider trainer column w/ branch badge, and compact slot cards with Trial/Member indicator + status.
- Applied reference branch “done” color mapping for completed slots.
- Expanded demo seed data to populate the grid reliably: added more demo trainers and increased trial/member reservations across 07:00–20:00.
- Verified: /scheduling returns HTTP 200; web typecheck + eslint lint pass.

## 2026-01-23
- Replaced the legacy Scheduling UI with a reference-style weekly schedule grid (07:00-20:00, 30-minute columns) backed by Prisma ClassSession + SessionBooking.
- Removed the deprecated /reservations route and the legacy /scheduling/[branch] route.
- Updated Scheduling server actions to revalidate the new /scheduling route and removed unused variables to keep lint clean.
- Verified: web eslint lint pass.

## 2026-01-22
- Implemented branch-scoped access controls (role + selected-branch cookies) so CS/Trainer can only mutate data within their own branch.
- Switched default landing from Dashboard to KPI and implemented monthly KPI page (12 KPI list).
- Renamed Reports to Analysis Dashboard and restricted access to Marketing/Management.
- Built DB-backed Scheduling daily grid per branch and enabled CS to create conduct schedules directly from reservations.
- Added Member Reservations module and integrated member reservations into the Scheduling reservation selector.
- Resolved Prisma drift by resetting the dev DB and syncing schema; re-seeded comprehensive dummy data.
- Fixed TypeScript errors for PDF API routes (Response body typing) and added @types/pg.

## 2026-01-19
- Upgraded Prisma to v7 (apps/web) and regenerated Prisma Client.
- Migrated datasource URL configuration to prisma.config.ts (Prisma v7 style) and removed url from schema.prisma.
- Updated Prisma Client initialization to pass datasourceUrl from DATABASE_URL.
- Updated seed/smoke scripts to load dotenv and pass datasourceUrl consistently.
- Resolved npm audit vulnerabilities by adding an npm override for hono and re-installing dependencies.
- Verified: prisma generate and eslint lint pass.

## 2026-01-12
 - Implemented Sales flow: new sale form, sales list, invoice list, and sale detail page.
- Added default Branch seeding (PIK, Kelapa Gading, Pondok Indah) via Prisma seed.
- Updated Dashboard to show live totals (customers/employees/sales) from DB (no cached placeholder).
- Implemented invoice numbering (INV-YYYYMMDD-####) via new InvoiceCounter model; Prisma Client regenerated.
- Implemented Packages master data (Settings > Package & Price) for selecting packages during Sales.
- Implemented Employees module CRUD (list/search, create form, detail page, edit page) backed by Prisma Employee model.
- Added minimal Branch master data page (list + create) to support Employee.branchId requirement.
- Tightened RBAC for Employees: /employees/new and /employees/:id/edit are Admin-only.
- Implemented Customer Counseling edit flow: added /customers/[id]/edit with prefilled form and update server action.
- Restricted edit route to Admin/CS and added conditional "Edit" link on customer detail page.
- Implemented Customer Counseling MVP: create customer + counseling payload, customer list with search, and customer detail view.
- Tightened RBAC rules for create pages (e.g., /customers/new limited to Admin/CS).
- Implemented RBAC scaffold for web app: role selection login, cookie-based session, and middleware route protection.
- Added initial app navigation and placeholder pages for Dashboard, Customers, Employees, Sales, Reports, and Settings.
- Added Prisma schema and generated Prisma Client for Postgres integration.
- Updated TECHNICAL_PLAN.md using System Specification_BeMore.xlsx (roles, navigation, modules, workflows, proposed data model).
- Confirmed baseline stack present in repo: Next.js web app (apps/web) and Postgres via docker-compose.
- Created baseline project documentation: TECHNICAL_PLAN.md, ROADMAP.md, BACKLOG.md, DEV_LOG.md.
- Prepared workspace for Git initialization.
