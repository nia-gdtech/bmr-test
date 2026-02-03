# Backlog

## In Progress
- Define booking/session creation workflow inside the new Scheduling grid (replacement for legacy reservation-driven scheduling)
- Stabilize monorepo tooling: eliminate intermittent Tailwind module resolution noise in tasks (ensure commands run from `apps/web` consistently)

## Next Up (High Priority)
- Implement real authentication (replace role-cookie scaffold)
- Decide Prisma migration strategy for team workflows (migrations vs db push)
- Confirm Prisma Studio always uses the same schema mode as the app (`dummy` in dev) and document the expected run commands

## Upcoming (Medium Priority)
- Draft additional analysis queries (marketing/management)
- Automate pass/ticket consumption based on attendance (Scheduling -> Sales linkage)

## Backlog (Future Consideration)
- Automation and continuous integration (CI)
- Internationalization/localization strategy

## Done
- 2026-02-03 Implement Branch master data full CRUD (name/code/color/status) + popup notifications for save/delete
- 2026-02-03 Standardize branch color rendering from DB (`Branch.color`) across UI (Branch pills + Scheduling)
- 2026-02-03 Align Prisma Studio/CLI schema selection with app mode via apps/web/prisma.config.ts (avoid querying `public` by accident)
- 2026-02-03 Add dummy DB reset tooling (drop/recreate schemas + push/generate/seed)
- 2026-02-03 Remove UI demo/fallback data from Analysis Dashboard (reports reflect actual DB)
- 2026-01-23 Replace legacy Scheduling/Reservations pages with reference-style weekly Scheduling grid (remove /reservations and /scheduling/[branch])
- 2026-01-22 Implement Scheduling daily grid + reservation-based conduct scheduling
- 2026-01-22 Implement monthly KPI page and make KPI the default landing
- 2026-01-22 Rename Reports -> Analysis Dashboard and restrict to Marketing/Management
- 2026-01-22 Implement Member Reservations module and integrate into Scheduling
- 2026-01-22 Implement PDF generation (counseling + invoice) and fix TS/typecheck
- 2026-01-19 Upgrade Prisma to v7 config + fix npm audit (hono override)
- 2026-01-12 Implement Sales flow (new sale, sales list, invoice list) + invoice numbering
- 2026-01-12 Implement Employees CRUD (list/search/create/detail/edit)
- 2026-01-12 Implement Customers Counseling edit flow (edit page + update action)
- 2026-01-12 Implement Customers list + Counseling create flow
- 2026-01-12 Add RBAC scaffold (role cookie + middleware)
- 2026-01-12 Add core navigation structure and placeholder pages
- 2026-01-12 Add Prisma schema for Postgres (apps/web/prisma/schema.prisma)
- 2026-01-12 Define initial product requirements and user roles (from System Specification)
- 2026-01-12 Choose baseline platform/stack (Next.js web + Postgres)
- 2026-01-12 Create initial project structure (apps/web + docker-compose)
- 2026-01-12 Update TECHNICAL_PLAN from System Specification_BeMore.xlsx
- 2026-01-12 Initialize baseline documentation set
