# Dev Log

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
