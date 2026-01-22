# Technical Plan

## Purpose
This document defines the intended system architecture, technology stack, user experience (UX) direction, data pipelines, and key design decisions.

## Current Status
- Repository initialized: yes
- Web application scaffold: Next.js (apps/web)
- Local database: Postgres via docker-compose
- Business modules: implemented (Customers, Employees, Sales/Invoices, Scheduling, KPI, Analysis Dashboard, Settings)

## Scope
- Project name: BeMore
- Type: Internal Business Management Web App (gym management)
- Primary goal: Integrated gym management system for monitoring customer, trainer performance, scheduling, and KPI

## Product Overview (from System Specification)
- Primary users: Admin, Customer Service (CS), Trainer, Management
- Platform: Web application
- Key outputs: Database, dashboard, PDF (print forms and invoice)

## Roles & Access Control (RBAC)
- Admin: Full access all modules
- CS: Customers, Reservations, Sales/Invoices, Scheduling (branch-scoped edits)
- Trainer: Scheduling (branch-scoped), Assessments (where applicable)
- Marketing: Analysis Dashboard (read)
- Management: KPI + Analysis Dashboard + Scheduling (read)

RBAC is mandatory and enforced both in the UI and on the server.

## Architecture (Planned)
- Client: Next.js 16 App Router (React 19, TypeScript)
- Backend/API: Next.js server-side (Route Handlers under app/api and/or Server Actions)
- Data storage: Postgres 16 (docker-compose service bemore-db)
- ORM/data access: Prisma (schema at apps/web/prisma/schema.prisma)
- Authentication: TBD (internal login recommended); must support role-based authorization
- Document generation: PDF generation for counseling/assessment forms and invoices (implementation TBD)

### Authorization notes (Implementation)
- Current implementation uses cookie-based role selection plus a selected-branch cookie.
- Server Actions enforce branch scope for CS/Trainer mutations.

### High-level Components
- Web UI: role-aware navigation and forms
- API/service layer: business rules, validation, authorization
- Persistence layer: relational schema for master data and transactions
- Reporting layer: derived queries for dashboards/reports
- PDF renderer: produces printable documents with stable numbering

## Data & Pipelines
- Data sources
	- Manual entry by CS/Admin from paper forms (customer counseling)
	- Trainer-entered assessment results
	- Sales transactions recorded by CS
	- Master data maintained by Admin (branches, packages/pricing, users/roles)

- Ingestion
	- Form-first workflows create normalized records
	- PDF generation uses persisted records as the single source of truth

- Analytics/Reporting
	- Dashboard summary cards (e.g., total customers, employees, sales)
	- Charts (e.g., new customers over time)
	- Reports: member report and sales report (read-only for Management)

## UX Direction
- Target platform: Web application

### Navigation Structure (planned)
- KPI (default landing)

- Members
	- Member List
	- New Member
	- Assessment History

- Staff
	- Staff List
	- Add Staff
- Sales
	- New Sale
	- Sales List
	- Invoice List
- Reports

- Analysis Dashboard (Marketing/Management)
	- Customer Analysis
	- Sales Analysis
- KPI (Management focus)
- Scheduling (Management focus)
- Settings
	- Branch (master data)
	- Package & Price (master data)
	- User & Role (access control)

### Key User Journeys (from System Specification)
- Customer first visit
	- Customer fills paper counseling form
	- CS inputs counseling data into the system
	- Trainer performs assessment; CS inputs assessment into the system (or trainer enters directly where applicable)
	- User prints counseling/assessment PDF from saved data

- Selling & invoice
	- CS creates new sale: select member, branch, package, apply discount
	- System calculates final price, saves sale, generates invoice number and invoice PDF

- Employee management
	- Admin adds staff (identity, contact, legal, emergency, finance)
	- Dashboard includes staff summary for management

## Configuration & Environments
### Local development
- Database: docker-compose Postgres
	- host: localhost:5433
	- database: bemore
	- user: bemore
	- password: bemore

### Prisma
- Prisma ORM v7 uses prisma.config.ts to configure the database connection URL.
- schema.prisma defines datasource provider but does not include a url field.

### Language (i18n)
- UI language can be switched between JP/ID/EN.
- Preference is stored in the `bemore_lang` cookie.

### Staging/Production
- TBD (deployment approach not yet defined)

## Data Model (Proposed)
This is a proposed relational model aligned to the system specification; exact schema will be finalized during implementation.

### Master Data
- Branch
- Role
- User (login identity) and UserRole assignment
- Employee
	- Fields include: name, branch, role (trainer/cs/marketing/management), status (active/inactive), address, phone, email (unique), KTP, NPWP, birth date, emergency contacts, bank info
- Package
	- Supports types: Voucher / Package
	- Pricing: base price; discount rules TBD

### Customer & Counseling
- Customer
	- Personal info from counseling sheet (name, contact, demographics)
	- Link to branch (if needed) and created_by (CS)
- CounselingResponse
	- Stores counseling form answers (recommended: structured JSON payload + extracted key fields)
	- Supports PDF generation

### Assessment
- Assessment
	- Linked to Customer and (optionally) Trainer
- AssessmentItem
	- Supports test categories (ROM Test, FMS Test, Strength Test, Balance Test)
	- Fields: test name, side (if applicable), grade reference, score option (typically 3/2/1), selected score

### Sales & Invoice
- Sale
	- Fields include: date, branch, customer, package, base price, discount, final price, payment status (paid), payment method, notes
- Invoice
	- Auto-generated invoice number
	- PDF render from persisted sale/invoice data

#### Invoice Numbering (Implementation)
- Format: INV-YYYYMMDD-#### (1-based sequence per day)
- Allocation: transactionally increments an `InvoiceCounter` row keyed by YYYYMMDD; allocated sequence = `next - 1`
- Goal: stable, unique numbers suitable for printable PDFs (PDF rendering itself is still TBD)

## Non-Functional Requirements (Baseline)
- Data integrity: enforce referential integrity (customer -> assessment, sale -> invoice)
- Auditability: track created_at/updated_at and created_by for key records
- Security: protect personal data; restrict access via RBAC
- Reliability: stable invoice numbering and reproducible PDFs

## Out of Scope / TBD
- Exact authentication method (email/password vs SSO)
- KPI definition source of truth and governance (which KPI are official, and change-control)

## Implementation Notes
- Current web app includes a temporary role-cookie login scaffold to enable RBAC and route protection during early development.

## Open Questions
- Confirm authentication approach and password policy
- Confirm invoice numbering format and branch-specific numbering rules (if any)
- Confirm whether assessment entry is done by Trainer directly or always via CS
- Confirm PDF templates and branding requirements
- Clarify scheduling and KPI requirements currently marked as NDA
