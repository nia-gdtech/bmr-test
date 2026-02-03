# Technical Plan

## Purpose
This document defines the intended system architecture, technology stack, user experience (UX) direction, data pipelines, and key design decisions.

## Current Status
- Repository initialized: yes
- Web application scaffold: Next.js (apps/web)
- Local database: Postgres via docker-compose
- Business modules: implemented (Customers, Employees, Sales/Invoices, Scheduling, KPI, Analysis Dashboard, Settings)
- Data Sync: implemented (Excel/ZIP import for all core entities)
- Branch master data: implemented full CRUD incl. `color` (hex) + `status` (Settings > Branches)
- Dev DB modes: `dummy` (dev) vs `sync` (prod) with schema-based separation
- Prisma Studio/CLI: configured to follow the same schema mode as the app (see apps/web/prisma.config.ts)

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

### Database Modes & Schema Selection (Implementation)

The app supports two logical database modes:

- `sync`: integration/synced dataset (intended for production)
- `dummy`: local integrated dummy dataset (intended for development)

Mode selection is controlled by `BEMORE_DB_MODE`.

Implementation notes:

- Runtime DB access uses a Postgres `search_path` of `<schema>,public` so queries resolve consistently even if similarly-named tables exist in multiple schemas.
- Prisma Studio/CLI are kept aligned with runtime mode via apps/web/prisma.config.ts (datasource URL forces `?schema=<mode>`).
- For local cleanup, apps/web/scripts/reset-dummy-db.mjs can drop/recreate `dummy` + `sync`, then run push/generate/seed for a clean integrated dataset.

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

---

## Detailed Usage Flows (Step-by-Step)

This section describes the detailed step-by-step flows for each major module, including exact form inputs and system behavior.

### 1. Scheduling Module

The Scheduling page (`/scheduling`) displays a weekly calendar grid showing all trial and member reservations.

#### 1.1 Creating a Trial Reservation

**User Flow:**
1. CS opens `/scheduling` page
2. CS clicks "Add Schedule" button → opens the Add Schedule modal
3. CS selects tab: **Trial**
4. CS fills the form:
   - **WhatsApp**: Customer phone number (e.g., `081234567890`)
   - **Name**: Customer name (e.g., `John Doe`) *(required)*
   - **Age**: Customer age (e.g., `25`)
   - **Gender**: Select `Male` or `Female`
   - **Trial Source** (Alasan Booking): How they heard about us (e.g., `Instagram`, `Referral`)
   - **F-P** (Trial Type): Select `Free` or `Paid`
   - **Status**: Select `Scheduled`, `Done`, `No Show`, `Canceled`, or `Rescheduled`
   - **Trainer**: Select from dropdown (optional)
   - **Branch**: Select branch *(CS scoped to their branch)*
   - **Date**: Trial date (e.g., `2025-01-15`)
   - **Start Time**: Start time (e.g., `10:00`)
   - **Notes**: Additional notes (optional)
5. CS clicks "Create" button

**System Behavior:**
- If WhatsApp matches existing Customer → link trial to that customer
- If no match → auto-create new Customer with:
  - `fullName` = entered name
  - `phone` = WhatsApp
  - `gender` = selected gender
  - `branchId` = selected branch
  - `globalStatus` = `trialFree` or `trialPaid` based on F-P selection
- Create `TrialReservation` record linked to the Customer
- `revalidatePath("/scheduling")` refreshes the grid

#### 1.2 Editing a Trial Reservation

**User Flow:**
1. CS clicks on a Trial slot in the calendar grid
2. Slot detail panel opens showing current values
3. CS clicks "Edit" button
4. Edit modal opens with pre-filled form
5. CS modifies desired fields (same fields as create)
6. CS clicks "Save" button

**System Behavior:**
- Updates `TrialReservation` record
- If trial type changed, updates linked Customer's `globalStatus` (only if customer is still in trial status)
- `revalidatePath("/scheduling")` refreshes the grid

#### 1.3 Deleting a Trial Reservation

**User Flow:**
1. CS clicks on a Trial slot in the calendar grid
2. Slot detail panel opens
3. CS clicks trash icon (🗑️) in the panel header
4. Browser confirm dialog appears
5. CS confirms deletion

**System Behavior:**
- Deletes `TrialReservation` record
- Customer record remains (not deleted)
- `revalidatePath("/scheduling")` refreshes the grid

#### 1.4 Creating a Member Reservation

**User Flow:**
1. CS opens `/scheduling` page
2. CS clicks "Add Schedule" button → opens the Add Schedule modal
3. CS selects tab: **Member**
4. CS fills the form:
   - **Customer**: Select from dropdown (shows active customers who are members OR have an active pass with remaining sessions)
   - **Trainer**: Select from dropdown (optional)
   - **Branch**: Select branch *(CS scoped to their branch)*
   - **Date**: Reservation date (e.g., `2025-01-15`)
   - **Start Time**: Start time (e.g., `10:00`)
   - **Notes**: Additional notes (optional)
5. CS clicks "Create" button

**System Behavior:**
- Creates `MemberReservation` record with:
  - `customerId` = selected customer
  - `branchId` = selected branch
  - `trainerId` = selected trainer (or null)
  - `date`, `startTime`, `endTime` (auto-calculated as startTime + 60 minutes)
  - `status` = `scheduled`
- `revalidatePath("/scheduling")` refreshes the grid

#### 1.5 Editing/Deleting a Member Reservation

Same pattern as trial: click slot → view detail → Edit or Delete (trash icon).

---

### 2. Customer Module

The Customers page (`/customers`) displays a unified list of all customers (trials and members).

#### 2.1 Viewing Customer List

**Filters Available:**
- **Type**: `All` | `Trial` | `Member`
  - `Trial` shows customers with `globalStatus` = `trialFree` or `trialPaid`
  - `Member` shows customers with `globalStatus` = `memberActive` or `memberInactive`
- **Search**: Filter by name, phone, or email

**Table Columns:**
- Customer (name + phone)
- Branch
- Status (globalStatus badge)
- Package (latest pass's package name)
- Sessions Left (remaining/total)
- Expires (expiry date with "days" indicator, highlighted if ≤14 days)

#### 2.2 Creating a New Customer

**User Flow:**
1. CS clicks "New Customer" button on `/customers` page
2. Opens `/customers/new` form
3. CS fills:
   - **Full Name** *(required)*
   - **Phone**
   - **Email**
   - **Date of Birth**
   - **Gender**
   - **Address**
   - **Branch**: Select from dropdown
4. CS clicks "Create" button

**System Behavior:**
- Creates `Customer` record with `globalStatus` = `trialFree`
- Redirects to customer list

#### 2.3 Viewing Customer Detail

**User Flow:**
1. CS clicks on customer name in the list
2. Opens `/customers/[id]` page

**Page Sections:**
1. **Profile**: Name, globalStatus, phone, email, DOB, gender, address
2. **Tickets**: Table of CustomerPass records (Package, Remaining/Total, Expires, Status)
3. **Counseling**: Stored counseling JSON payload (if exists)
4. **Trial History**: Last 20 trial reservations with columns:
   - Date (In), Trial Date, Time, Trainer, Location, Trial (reason), F/P, Status
5. **Member Reservation History**: Last 20 member reservations with columns:
   - Date, Start, End, Trainer, Location, Status, Notes

**Actions Available:**
- Back (to customer list)
- Edit (customer profile)
- Delete (hard delete)
- Print PDF (counseling PDF)
- **Trial → Member** button (visible only for trial customers):
  - Redirects to `/sales?add=1&mode=new&customerId=[id]`

#### 2.4 Deleting a Customer

**User Flow:**
1. On customer detail page, CS clicks "Delete" button (red)
2. Browser confirm dialog appears
3. CS confirms deletion

**System Behavior:**
- **Hard delete** (permanent):
  - First deletes all related `Sale` records (which cascade to `Invoice` and `CustomerPass`)
  - Then deletes all `TrialReservation` and `MemberReservation` records
  - Finally deletes the `Customer` record
- Redirects to `/customers`

---

### 3. Sales Module

The Sales page (`/sales`) manages package purchases and generates invoices.

#### 3.1 Creating a New Sale (Trial → Member Conversion)

**User Flow:**
1. CS opens `/sales` page and clicks "New Sale" button
2. Or: From customer detail, CS clicks "Trial → Member" button
3. Mode selection: **New** (default from customer detail) or **Renewal**

**Mode: New Sale**
- For converting trial customers to members

**Form Fields:**
- **Date**: Sale date (defaults to today)
- **Trial Customer**: Dropdown showing only customers with trial reservations
  - Pre-selected if `customerId` in URL
- **Branch**: Select branch *(CS scoped to their branch)*
- **Package**: Select active package
- **Promo**: Select active promo (optional)
- **Discount**: Manual discount amount (optional)
- **Payment Method**: e.g., `Cash`, `Transfer`, `Card`
- **Notes**: Additional notes

**Mode: Renewal Sale**
- For existing members purchasing additional sessions

**Form Fields:**
- **Member**: Dropdown showing only customers with `memberActive` or `memberInactive` status
- Same other fields as New Sale

#### 3.2 Sale Processing

**System Behavior (on form submit):**
1. If new sale with customer not in system:
   - Create new `Customer` record
2. Calculate final price:
   - `finalPrice = basePrice - (promoDiscount + manualDiscount)`
3. Create `Sale` record
4. Generate `Invoice` with unique number:
   - Format: `BM[BRANCH]-YYMM/0001` (e.g., `BMJKT-2501/0001`)
   - Sequence per branch per month
5. Create `CustomerPass` record:
   - Parse package name for sessions and duration (e.g., "12x Kunjungan (3 Bulan)")
   - `totalSessions` = 12
   - `expiresAt` = sale date + 3 months
6. Update Customer `globalStatus`:
   - If non-trial package → set to `memberActive`
   - `recomputeCustomerGlobalStatus()` runs on customer detail view

---

### 4. KPI Module

The KPI page (`/kpi`) displays business performance metrics calculated **dynamically from transactional data** (not from pre-aggregated snapshots).

#### 4.1 KPI Page Overview

**Filters:**
- **Branch**: All Branches or specific branch
- **Fiscal Year**: Oct-Sep fiscal year (e.g., "Oct 2024 – Sep 2025")

**KPI Total Table (Annual Summary):**

Single **Score** row showing aggregated actual values calculated in real-time from transactional data.

**Columns (12 metrics) and Data Sources:**

| Metric | Description | Data Source |
|--------|-------------|-------------|
| Trial Booking (Done) | Completed trial sessions | `TrialReservation WHERE status='done'` |
| Ticket Buyers – New | New ticket purchases | `Sale WHERE saleType='new'` |
| Ticket Buyers – Renewal | Renewal purchases | `Sale WHERE saleType='renewal'` |
| Ticket Buy Rate – New (%) | Conversion rate | `ticketBuyers / trialDone × 100` |
| Ticket Buy Rate – Renewal (%) | Retention rate | `renewal / (renewal + withdrawals) × 100` |
| Membership (Active) | Active members (latest month) | `CustomerPass` with valid date range |
| Session / Conduct (hours) | Total session hours | `ClassSession` duration sum |
| Withdrawals / Not Renewed | Inactive members | `Customer WHERE globalStatus='memberInactive'` |
| Average visits / month | Visits per active member | `SessionBooking(attended) / activeMembers` |
| Customer unit price (IDR) | Sales per member | `totalSales / activeMembers` |
| One-session unit price (IDR) | Sales per session hour | `totalSales / conductHours` |
| Monthly Sales (IDR) | Total revenue | `SUM(Sale.finalPrice)` |

**KPI Per Month Table:**
- Rows: Trial Booking (Done), Ticket Buyers (New+Renew), Ticket Buy Rate, Expired, Renewal, Non Renewal
- Columns: Oct through Sep (12 months)
- Shows monthly breakdown of key metrics

---

### 4.2 Business Report Module

The Business Report page (`/business-assessment`) provides comprehensive monthly business metrics for management review.

**Access:** Admin, Management (read-only)

**Filters:**
- **Fiscal Year**: Calendar year selector (2024, 2025, 2026, etc.)

**Summary Cards:**
- Total Revenue, New Tickets, Renewals, Trial Done, Total Sessions

**Metric Tables (16 total):**

Each table displays per-branch data with 12 monthly columns + Total/Average.

| # | Table Name | Description | Data Source | Has Total |
|---|------------|-------------|-------------|-----------|
| 1 | Monthly Revenue | Total sales revenue per branch | `SUM(Sale.finalPrice)` | ✅ |
| 2 | Monthly New Ticket Sales | Count of new sales | `Sale WHERE saleType='new'` | ✅ |
| 3 | Monthly Renewal Ticket Sales | Count of renewal sales | `Sale WHERE saleType='renewal'` | ✅ |
| 4 | Monthly New Ticket Sales % | New sales / Total sales × 100 | Calculated | ❌ |
| 5 | Monthly Customer Unit Price | Revenue / Unique buyers | Calculated | ❌ |
| 6 | Monthly Inquiry | All trial reservations | `TrialReservation` count | ✅ |
| 7 | Monthly Trial Booking (Done) | Completed trials | `TrialReservation WHERE status='done'` | ✅ |
| 8 | Monthly Ticket Buyer | Unique customers with purchases | `DISTINCT(Sale.customerId)` | ✅ |
| 9 | Monthly Ticket Buy CVR | Buyers / Trial Done × 100 | Calculated | ❌ |
| 10 | Monthly Renewal | Passes that renewed | `CustomerPass` with renewal sale | ✅ |
| 11 | Monthly Non-Renewal | Passes that did not renew | `CustomerPass` without renewal | ✅ |
| 12 | Monthly Renewal % | Renewals / (Renewals + Non-Renewals) × 100 | Calculated | ❌ |
| 13 | Membership Person | Active members per month | `Membership WHERE startedAt ≤ EOM AND (endedAt IS NULL OR endedAt ≥ EOM)` | ❌ |
| 14 | Monthly Total Session | Completed session count | `MemberReservation WHERE status='done'` | ✅ |
| 15 | Monthly Personal Session Time | Hours per trainer | `MemberReservation` duration by trainer (with branch code suffix) | ✅ |
| 16 | Monthly Ticket Details (per branch) | Sales by package | `Sale` grouped by package | ✅ |

**Table Layout:**
```
| Branch | JAN | FEB | MAR | ... | DEC | Total |
|--------|-----|-----|-----|-----|-----|-------|
| PIK    |  X  |  X  |  X  | ... |  X  |  XXX  |
| KG     |  X  |  X  |  X  | ... |  X  |  XXX  |
| PI     |  X  |  X  |  X  | ... |  X  |  XXX  |
| Total  |  X  |  X  |  X  | ... |  X  |  XXX  |
| Avg    |  X  |  X  |  X  | ... |  X  |  XXX  |
```

**Design:**
- Clean tables without outer card wrappers
- Soft sky-to-indigo gradient header row
- Soft blue-cyan gradient for Total row
- Soft emerald-teal gradient for Average row
- Alternating white/slate50 for data rows
- Summary cards with emoji icons and soft gradient backgrounds

**Data Flow:**
```
Employee (roleLabel='Trainer', branchId)
    │
    ▼
MemberReservation (trainerId, status='done', startTime, endTime)
    │
    ├─> Duration calculated: (endTime - startTime) in hours
    │   └─> Fallback to 1 hour if invalid
    │
    ▼
Aggregated by trainer + period (YYYY-MM)
    │
    ▼
Display: "Trainer Name (Branch Code)" to distinguish trainers across branches
```

**Export Feature:**
- Endpoint: `GET /api/business-assessment/export?year=YYYY&format=xlsx`
- Generates Excel workbook with sheets for each metric table
- Includes Summary, all 14 branch-based tables, Personal Session Time, and Ticket Details per branch

---

### 5. Data Integration & Flow

This section describes how data flows between modules and how `globalStatus` is computed.

#### 5.1 Customer Global Status Lifecycle

| Status | Description | Trigger |
|--------|-------------|---------|
| `trialFree` | New trial customer (free trial) | Created via Trial reservation with `trialType=free` |
| `trialPaid` | Paid trial customer | Created via Trial reservation with `trialType=paid` |
| `memberActive` | Member with active pass or membership | Has active CustomerPass with remaining sessions or active Membership |
| `memberInactive` | Former member, pass expired/exhausted | Had non-trial Sale but no active pass |

**`recomputeCustomerGlobalStatus()`** runs:
- On every customer detail page load
- Checks:
  1. Any active `CustomerPass` with `remainingSessions > 0` and not expired → `memberActive`
  2. Any active `Membership` → `memberActive`
  3. Any past non-trial `Sale` → `memberInactive`
  4. Any trial sale → `trialPaid`
  5. Otherwise → `trialFree`

#### 5.2 Data Flow Diagram

```
[Scheduling Page]
    │
    ├─ Trial Tab ──> Creates TrialReservation
    │                 └─> Auto-creates/links Customer (globalStatus: trialFree/trialPaid)
    │
    └─ Member Tab ──> Creates MemberReservation (requires existing member Customer)

[Customer Detail Page]
    │
    ├─ Shows Trial History (from TrialReservation)
    ├─ Shows Member Reservation History (from MemberReservation)
    ├─ Shows Tickets (from CustomerPass via Sale)
    │
    └─ "Trial → Member" button
         │
         ▼
[Sales Page] (mode=new, customerId=X)
    │
    └─ Creates Sale + Invoice + CustomerPass
         └─> Customer globalStatus → memberActive

[KPI Page]
    │
    ├─ Queries Sale (for ticketBuyers, totalSales by month)
    ├─ Queries TrialReservation (for trialDone by month)
    ├─ Queries CustomerPass (for activeMembers, expired by month)
    ├─ Queries ClassSession (for conductHours by month)
    ├─ Queries SessionBooking (for avgVisitsPerMonth)
    └─ Queries Customer (for withdrawals by globalStatus)
```

#### 5.3 Module Relationship Summary

| Module | Creates | Reads | Updates |
|--------|---------|-------|---------|
| Scheduling | TrialReservation, MemberReservation, Customer (auto) | Branch, Employee, Customer | Customer (globalStatus, phone, gender) |
| Customer Detail | — | Customer, TrialReservation, MemberReservation, CustomerPass, CounselingResponse | Customer (globalStatus via recompute) |
| Customer Delete | — | Customer | Deletes: Sale, Invoice, CustomerPass, TrialReservation, MemberReservation, Customer |
| Sales | Sale, Invoice, CustomerPass, Customer (if new) | Branch, Customer, Package, Promo | Customer (globalStatus) |
| KPI | — | Sale, TrialReservation, CustomerPass, ClassSession, SessionBooking, Customer, Branch | — |

---

## Configuration & Environments

### Data Sync Integration

BeMore supports comprehensive data synchronization from Excel files. All imported data flows into the same normalized Prisma models used by the UI, ensuring KPI calculations are based on real synced data.

#### Data Sources & Import Pipelines

| Source File | Import Endpoint | Target Models | Description |
|-------------|-----------------|---------------|-------------|
| `DataBaseBemore.zip` | `/api/data-sync/import` | Branch, Customer, Employee, TrialReservation, ClassSession, SessionBooking, BusinessKpiSnapshot | Main operational database ZIP containing multiple Excel sheets |
| `Ticket Buy + Inactive (Recap All).xlsx` | `/api/data-sync/import-ticket-buy-inactive` | Customer, Sale, Invoice, CustomerPass, Package | Per-branch sales recap with ticket buyers and inactive customers |

#### Current Synced Entity Counts (Verified)

| Entity | Count | Source | Integration Status |
|--------|-------|--------|-------------------|
| Branch | 5 | ZIP import (PIK, KG, PI + aliases) | ✅ All FK links valid |
| Customer | 839 | ZIP + Ticket Buy XLSX | ✅ globalStatus distributed |
| Sale | 323 | Ticket Buy XLSX (PIK/KG/PI sheets) | ✅ 100% linked to Customer |
| Invoice | 323 | Generated from Sale | ✅ 1:1 with Sale |
| CustomerPass | 323 | Generated from Sale | ✅ 1:1 with Sale |
| Package | 23 | Auto-created from session/minutes | ✅ All referenced by Sale |
| TrialReservation | 726 | ZIP import (Trial sheets) | ✅ 100% linked to Customer |
| ClassSession | 654 | ZIP import (Booking Lists) | ✅ Branch-distributed |
| SessionBooking | 654 | ZIP import | ✅ 100% linked to Customer |
| Employee/Trainer | 11 | ZIP import | ✅ Branch-scoped |
| MemberReservation | 0 | Manual entry via Scheduling UI | — |
| BusinessKpiSnapshot | 0 | ZIP import (KPI sheet) | ⚠️ Needs re-import |

**Customer globalStatus Distribution:**
- `trialFree`: 549 (65%)
- `memberActive`: 213 (25%)
- `memberInactive`: 77 (9%)

**CustomerPass Status Distribution:**
- `active`: 234 (72%)
- `expired`: 89 (28%)

**Sales by Branch:**
- KG: 122 sales
- PIK: 119 sales
- PI: 82 sales

#### Data Integration Flow

```
[DataBaseBemore.zip]
    │
    ├─ Trial Reservation List → TrialReservation + Customer (auto-create)
    │                            └─> Customer.globalStatus = trialFree/trialPaid
    │
    ├─ Booking List (per month) → ClassSession + SessionBooking
    │                              └─> Linked to Customer by name matching
    │
    ├─ Employee List → Employee (Branch-scoped)
    │
    └─ KPI Sheet → BusinessKpiSnapshot (monthly aggregates)

[Ticket Buy + Inactive XLSX]
    │
    ├─ *-BUY sheets (PIK/KG/PI) → Sale + Invoice + CustomerPass + Package
    │   └─> Columns: NAME, JOIN DATE, EXPIRED DATE, TOTAL SESSION, MINUTES SESSION, PRICE
    │   └─> Package name derived: "8 Sessions 30 Minutes"
    │   └─> CustomerPass.expiresAt from EXPIRED DATE column
    │   └─> Customer.globalStatus → memberActive
    │
    └─ *-INACTIVE sheets → Customer.globalStatus → memberInactive
```

#### KPI Calculation Data Sources

The KPI page (`/kpi`) aggregates data from multiple synced sources:

| KPI Metric | Primary Source | Fallback |
|------------|----------------|----------|
| Trial Booking (Done) | BusinessKpiSnapshot.trialDone | Count of TrialReservation with status=done |
| Ticket Buyers – New | BusinessKpiSnapshot.ticketBuyersNew | Count of Sale with saleType=new |
| Ticket Buyers – Renewal | BusinessKpiSnapshot.ticketBuyersRenew | Count of Sale with saleType=renewal |
| Active Members | BusinessKpiSnapshot.activeMembers | Count of Customer with globalStatus=memberActive |
| Session / Conduct | BusinessKpiSnapshot.conductHours | Sum of ClassSession durations |
| Withdrawals | BusinessKpiSnapshot.withdrawalsNotRenewed | Count of Customer with globalStatus=memberInactive |
| Monthly Sales | BusinessKpiSnapshot.totalSalesAmount | Sum of Sale.finalPrice |

**Note:** Currently KPI reads from `BusinessKpiSnapshot` (imported from KPI Excel sheet). Future enhancement: calculate KPI metrics dynamically from transactional data (Sale, CustomerPass, ClassSession) for real-time accuracy.

#### Customer Status Integration

Customer `globalStatus` is automatically maintained across all import and manual operations:

| Status | Set By |
|--------|--------|
| `trialFree` | ZIP import of Trial Reservation with trialType=free |
| `trialPaid` | ZIP import of Trial Reservation with trialType=paid |
| `memberActive` | Ticket Buy XLSX import (has active CustomerPass) |
| `memberInactive` | Ticket Buy XLSX *-INACTIVE sheets |

The `recomputeCustomerGlobalStatus()` function runs after each import and on customer detail page load to ensure consistency.

#### Admin UI for Data Sync

Location: **Settings → Data Sync** (`/settings/data-sync`)

Two upload panels:
1. **Database ZIP Import** — Upload `DataBaseBemore.zip` for bulk operational data
2. **Ticket Buy + Inactive XLSX** — Upload per-branch sales recap

Options:
- **Wipe existing data before import** — Clears relevant tables before import (useful for fresh sync)
- Import runs in a Prisma transaction with 10-minute timeout for large files

### Local development
- Database: docker-compose Postgres
	- host: localhost:5433
	- database: bemore
	- user: bemore
	- password: bemore

- Recommended one-command startup (from repo root):
   - `npm start` (alias: `npm run dev:all`)
   - This starts DB (Docker), runs Prisma `db:sync` + `db:seed`, then starts Next.js dev.
   - Script: [scripts/dev-all.ps1](scripts/dev-all.ps1)

- Useful helpers (from repo root):
   - `npm run db:up` / `npm run db:down`
   - If dev ports/locks get stuck: `npm run dev:all -- -KillBlockingProcesses -ForceUnlock`

- Notes:
   - Docker Desktop UI may be closed while the Docker engine + containers continue running in the background.
   - The web app depends on Postgres for most pages (e.g., login branch list), so DB must be reachable unless using a remote `DATABASE_URL`.

### Prisma
- Prisma ORM v7 uses prisma.config.ts to configure the database connection URL.
- schema.prisma defines datasource provider but does not include a url field.

### Language (i18n)
- UI language can be switched between JP/ID/EN.
- Preference is stored in the `bemore_lang` cookie.

### Staging/Production
- TBD (deployment approach not yet defined)

## Folder Structure (Current)
- apps/web
	- prisma
		- schema.prisma (source of truth for database schema)
		- migrations (migration history; may drift in dev)
		- seed.js / seed.mjs (seed scripts)
	- src
		- app (Next.js App Router)
			- (auth)/login (login pages)
			- (app) (authenticated app routes)
				- customers, employees, sales, trial-reservations, member-reservations, scheduling, kpi, reports, settings
			- api/health (healthcheck route)
		- components (shared UI components)
		- lib
			- auth.ts (role/branch cookie helpers)
			- db.ts (Prisma Client initialization)
			- i18n.ts (JP/ID/EN translations + locale selection)
			- roles.ts, routeAccess.ts (RBAC / route protection)
	- scripts (smoke scripts)
	- public (static assets)

## Database Schema (Current)
The implemented schema is defined in apps/web/prisma/schema.prisma and managed via Prisma.
Total: **24 models** with proper relationships and constraints.

### Enums
| Enum | Values | Description |
|------|--------|-------------|
| `RoleName` | admin, cs, trainer, marketing, management | User role types |
| `RecordStatus` | active, inactive | Soft-delete/status flag |
| `PackageType` | voucher, package | Package category |
| `PaymentStatus` | paid | Payment state |
| `TrialReservationStatus` | scheduled, done, noShow, canceled, rescheduled | Trial lifecycle |
| `TrialType` | free, paid | Trial category |
| `MembershipStatus` | active, inactive, withdrawn, notRenewed | Membership lifecycle |
| `SaleType` | new, renewal | Sale classification |
| `CustomerGlobalStatus` | trialFree, trialPaid, memberActive, memberInactive | Customer lifecycle |
| `CustomerPassStatus` | active, exhausted, expired | Pass validity |
| `DiscountType` | amount, percent | Promo discount type |
| `SessionKind` | freeTrial, paidTrial, paidSession, groupSession | Session category |
| `SessionStatus` | scheduled, confirmed, done, canceled | Session lifecycle |
| `AttendanceStatus` | registered, attended, noShow, late, canceled | Attendance state |

---

### Identity & Access (2 models)

#### User
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| email | String? | unique | Login email (optional) |
| name | String? | | Display name |
| status | RecordStatus | default: active | Account status |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `roles` → UserRole[]

#### UserRole
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| userId | String | FK → User.id | User reference |
| role | RoleName | | Role type |

**Constraints:** `@@unique([userId, role])`
**Relations:** `user` → User

---

### Organization (2 models)

#### Branch
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| name | String | unique | Branch name |
| code | String? | unique | Branch code (e.g., "JKT") |
| status | RecordStatus | default: active | Active/inactive |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `employees`, `customers`, `sales`, `rooms`, `sessions`, `kpiSnapshots`, `trialReservations`, `memberReservations`, `invoiceSequences`, `businessKpis`, `businessKpiTargets`, `memberships`

#### Employee
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| name | String | | Full name |
| branchId | String | FK → Branch.id | Assigned branch |
| roleLabel | String | | Role description (e.g., "Trainer", "CS") |
| status | RecordStatus | default: active | Employment status |
| address | String? | | Address |
| phone | String? | | Contact number |
| email | String? | unique | Email |
| ktp | String? | | ID card number |
| npwp | String? | | Tax ID |
| birthDate | DateTime? | | Date of birth |
| emergencyName | String? | | Emergency contact name |
| emergencyPhone | String? | | Emergency contact phone |
| bankAccountNumber | String? | | Bank account |
| bankName | String? | | Bank name |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `branch` → Branch, `sessions` → ClassSession[], `trialReservations`, `memberReservations`, `availability` → TrainerAvailability[]

---

### Customers (5 models)

#### Customer
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| fullName | String | indexed | Full name |
| phone | String? | | Contact number |
| email | String? | | Email |
| dateOfBirth | DateTime? | | DOB |
| gender | String? | | Gender |
| address | String? | | Address |
| branchId | String? | FK → Branch.id | Home branch |
| status | RecordStatus | default: active | Active/inactive |
| globalStatus | CustomerGlobalStatus | default: trialFree | Lifecycle stage |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `branch`, `counseling` → CounselingResponse?, `assessments` → Assessment[], `sales` → Sale[], `bookings` → SessionBooking[], `memberships` → Membership[], `trialReservations`, `memberReservations`, `passes` → CustomerPass[]

#### CounselingResponse
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| customerId | String | unique, FK → Customer.id | Customer reference |
| payload | Json | | Counseling form data |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `customer` → Customer (1:1)

#### Assessment
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| customerId | String | indexed, FK → Customer.id | Customer reference |
| trainerId | String? | | Trainer who performed assessment |
| notes | String? | | Notes |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `customer` → Customer, `items` → AssessmentItem[]

#### AssessmentItem
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| assessmentId | String | indexed, FK → Assessment.id | Assessment reference |
| category | String | | Test category (e.g., "ROM Test") |
| testName | String | | Specific test name |
| side | String? | | Left/right if applicable |
| gradeRef | String? | | Grade reference |
| score | Int? | | Score value |

**Relations:** `assessment` → Assessment

#### Membership
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| customerId | String | indexed, FK → Customer.id | Customer reference |
| branchId | String? | indexed, FK → Branch.id | Branch |
| status | MembershipStatus | indexed, default: active | Membership state |
| startedAt | DateTime | default: now() | Start date |
| endedAt | DateTime? | | End date |
| notes | String? | | Notes |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `customer` → Customer, `branch` → Branch?

---

### Reservations (3 models)

#### TrialReservation
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| bookingDate | DateTime | indexed, default: now() | When booking was made |
| whatsapp | String? | | WhatsApp number |
| fullName | String | | Lead name |
| age | Int? | | Age |
| gender | String? | | Gender |
| branchId | String? | indexed, FK → Branch.id | Trial branch |
| trialAt | DateTime? | indexed | Scheduled trial date/time |
| trialType | TrialType | default: free | Free or paid trial |
| whyBooking | String? | | Booking reason |
| status | TrialReservationStatus | default: scheduled | Reservation status |
| notes | String? | | Notes |
| trainerId | String? | indexed, FK → Employee.id | Assigned trainer |
| customerId | String? | indexed, FK → Customer.id | Linked customer (post-conversion) |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `customer` → Customer?, `branch` → Branch?, `trainer` → Employee?

#### MemberReservation
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| bookingDate | DateTime | default: now() | When booking was made |
| branchId | String | indexed, FK → Branch.id | Branch |
| customerId | String | indexed, FK → Customer.id | Member reference |
| trainerId | String? | indexed, FK → Employee.id | Assigned trainer |
| date | DateTime | indexed, @db.Date | Session date |
| startTime | DateTime? | @db.Time(6) | Start time |
| endTime | DateTime? | @db.Time(6) | End time |
| status | TrialReservationStatus | indexed, default: scheduled | Reservation status |
| notes | String? | | Notes |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `branch` → Branch, `customer` → Customer, `trainer` → Employee?

#### CustomerPass
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| customerId | String | indexed, FK → Customer.id | Customer reference |
| saleId | String | unique, FK → Sale.id | Originating sale |
| totalSessions | Int | | Total sessions purchased |
| remainingSessions | Int | | Remaining sessions |
| startedAt | DateTime | default: now() | Pass start date |
| expiresAt | DateTime? | indexed | Expiry date |
| status | CustomerPassStatus | indexed, default: active | Pass status |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `customer` → Customer, `sale` → Sale (1:1)

---

### Sales & Invoicing (5 models)

#### Package
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| name | String | unique | Package name |
| type | PackageType | | Voucher or package |
| basePrice | Int | | Base price (IDR) |
| status | RecordStatus | default: active | Active/inactive |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `sales` → Sale[]

#### Promo
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| name | String | unique | Promo name |
| type | DiscountType | | Amount or percent |
| value | Int | | Discount value |
| status | RecordStatus | default: active | Active/inactive |
| validFrom | DateTime? | | Start validity |
| validTo | DateTime? | | End validity |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `sales` → Sale[]

#### Sale
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| date | DateTime | indexed | Sale date |
| branchId | String | indexed, FK → Branch.id | Branch |
| customerId | String | indexed, FK → Customer.id | Customer |
| packageId | String | FK → Package.id | Package sold |
| saleType | SaleType | default: new | New or renewal |
| basePrice | Int | | Original price |
| discount | Int? | | Discount amount |
| promoId | String? | FK → Promo.id | Applied promo |
| finalPrice | Int | | Final price after discount |
| paymentStatus | PaymentStatus | default: paid | Payment status |
| paymentMethod | String? | | Payment method |
| notes | String? | | Notes |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `branch` → Branch, `customer` → Customer, `package` → Package, `promo` → Promo?, `invoice` → Invoice?, `pass` → CustomerPass?

#### Invoice
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| saleId | String | unique, FK → Sale.id | Sale reference |
| number | String | unique | Invoice number (e.g., "BM-JKT-2601-0001") |
| issuedAt | DateTime | default: now() | Issue date |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `sale` → Sale (1:1)

#### InvoiceSequence
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| branchId | String | indexed, FK → Branch.id | Branch |
| period | String | | Period code (YYMM) |
| next | Int | default: 1 | Next sequence number |
| updatedAt | DateTime | @updatedAt | Last modified |

**Constraints:** `@@unique([branchId, period])`
**Relations:** `branch` → Branch

#### InvoiceCounter (Legacy)
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| day | String | PK | Date key (YYYYMMDD) |
| next | Int | default: 1 | Next sequence number |
| updatedAt | DateTime | @updatedAt | Last modified |

---

### Scheduling (4 models)

#### Room
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| name | String | | Room name |
| branchId | String | FK → Branch.id | Branch |
| capacity | Int | default: 20 | Maximum capacity |
| status | RecordStatus | default: active | Active/inactive |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Constraints:** `@@unique([branchId, name])`
**Relations:** `branch` → Branch, `sessions` → ClassSession[]

#### ClassSession
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| title | String | | Session title |
| branchId | String | indexed, FK → Branch.id | Branch |
| roomId | String? | FK → Room.id | Room |
| trainerId | String? | indexed, FK → Employee.id | Trainer |
| date | DateTime | indexed, @db.Date | Session date |
| startTime | DateTime | @db.Time(6) | Start time |
| endTime | DateTime | @db.Time(6) | End time |
| capacity | Int | default: 20 | Maximum attendees |
| kind | SessionKind | default: paidSession | Session type |
| groupName | String? | | Group identifier |
| status | SessionStatus | default: scheduled | Session status |
| onTimeStart | Boolean? | | Started on time flag |
| notes | String? | | Notes |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `branch` → Branch, `room` → Room?, `trainer` → Employee?, `bookings` → SessionBooking[]

#### SessionBooking
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| sessionId | String | indexed, FK → ClassSession.id | Session reference |
| customerId | String | indexed, FK → Customer.id | Customer reference |
| status | AttendanceStatus | default: registered | Attendance status |
| checkedInAt | DateTime? | | Check-in timestamp |
| notes | String? | | Notes |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Constraints:** `@@unique([sessionId, customerId])`
**Relations:** `session` → ClassSession, `customer` → Customer

#### TrainerAvailability
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| trainerId | String | indexed, FK → Employee.id | Trainer reference |
| dayOfWeek | Int | | Day (0=Sunday, 6=Saturday) |
| startTime | DateTime | @db.Time(6) | Available from |
| endTime | DateTime | @db.Time(6) | Available until |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Relations:** `trainer` → Employee

---

### KPI (3 models)

#### KpiSnapshot (Operational)
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| branchId | String | indexed, FK → Branch.id | Branch |
| periodStart | DateTime | @db.Date | Period start date |
| periodEnd | DateTime | @db.Date | Period end date |
| attendanceRate | Float? | | Attendance percentage |
| noShowRate | Float? | | No-show percentage |
| occupancyRate | Float? | | Room occupancy |
| utilizationRate | Float? | | Trainer utilization |
| cancellationRate | Float? | | Cancellation percentage |
| onTimeStartRate | Float? | | On-time start percentage |
| conflictRate | Float? | | Scheduling conflict rate |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Constraints:** `@@unique([branchId, periodStart, periodEnd])`
**Relations:** `branch` → Branch

#### BusinessKpiSnapshot (Monthly Actuals)
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| branchId | String? | FK → Branch.id | Branch (null = all branches) |
| period | String | indexed | Period code (YYYY-MM) |
| trialDone | Int | default: 0 | Trials completed |
| ticketBuyersNew | Int | default: 0 | New ticket buyers |
| ticketBuyersRenew | Int | default: 0 | Renewal ticket buyers |
| activeMembers | Int | default: 0 | Active member count |
| conductHours | Int | default: 0 | Training hours conducted |
| withdrawalsNotRenewed | Int | default: 0 | Withdrawals/non-renewals |
| totalSalesAmount | Int | default: 0 | Total sales (IDR) |
| ticketBuyRateNew | Float? | | New buyer conversion rate |
| averageVisitsPerMonth | Float? | | Avg visits/member |
| customerUnitPrice | Float? | | Revenue per customer |
| oneSessionUnitPrice | Float? | | Revenue per session |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Constraints:** `@@unique([branchId, period])`
**Relations:** `branch` → Branch?

#### KPI Dashboard (Current Calculations)

The KPI page renders two tables:

- **KPI Total**: aggregates the selected fiscal range.
- **KPI Per Month**: shows a fixed set of monthly rows (②–⑦).

**Time window (fiscal year):** Oct → Sep, labeled by its ending year.
Example: Oct 2024 – Sep 2025 is FY end year = 2025.

**Branch filter:**

- When a specific branch is selected, data is scoped to that branch.
- When **All Branches** is selected, metrics are aggregated across active branches.
	- Counts and totals are summed.
	- Ratio/average fields use weighted averages where appropriate.

**KPI Total columns (12 metrics):**

1. Trial Booking (Done): sum of `trialDone` across months
2. Ticket Buyers – New: sum of `ticketBuyersNew`
3. Ticket Buyers – Renewal: sum of `ticketBuyersRenew`
4. Ticket Buy Rate – New: `ticketBuyersNew / trialDone`
5. Ticket Buy Rate – Renewal: `ticketBuyersRenew / (ticketBuyersRenew + withdrawalsNotRenewed)`
6. Membership (Active): latest month `activeMembers`
7. Session / Conduct: sum of `conductHours`
8. Withdrawals / Not Renewed: sum of `withdrawalsNotRenewed`
9. Average visits / month: weighted average of `averageVisitsPerMonth` by `activeMembers`
10. Customer unit price: total sales / latest month active members (fallback to weighted average `customerUnitPrice`)
11. One-session unit price: total sales / total conduct hours (fallback to weighted average `oneSessionUnitPrice`)
12. Monthly Sales: sum of `totalSalesAmount`

**KPI Total rows:**

- **Actual**: aggregated from imported monthly actuals (`BusinessKpiSnapshot`).
- **Score**: the KPI sheet's "Score" row (used as actual values in the provided files).
- **Gap**: currently shown as 0 (until separate target/gap values are provided in the import).

**KPI Per Month rows (only):**

- Trial Booking (Done)
- Ticket Buyers
- Ticket Buy Rate
- Expired
- Renewal
- Non Renewal

Where:

- Ticket Buyers = `ticketBuyersNew + ticketBuyersRenew`
- Ticket Buy Rate = `Ticket Buyers / Trial Booking (Done)`
- Renewal = `ticketBuyersRenew`
- Non Renewal = `withdrawalsNotRenewed`
- Expired comes from the imported KPI snapshot value: `BusinessKpiSnapshot.expired`.

#### BusinessKpiTarget (Monthly Targets)
| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | String | PK, cuid | Unique identifier |
| branchId | String | FK → Branch.id | Branch |
| period | String | indexed | Period code (YYYY-MM) |
| trialDone | Int | default: 0 | Target trials |
| ticketBuyers | Int | default: 0 | Target ticket buyers |
| ticketBuyRatePct | Float | default: 0 | Target conversion % |
| activeMembers | Int | default: 0 | Target active members |
| conductHours | Int | default: 0 | Target training hours |
| withdrawalsNotRenewed | Int | default: 0 | Target max withdrawals |
| avgVisitsPerMonth | Float | default: 0 | Target avg visits |
| customerUnitPrice | Int | default: 0 | Target customer unit price |
| oneSessionUnitPrice | Int | default: 0 | Target session unit price |
| createdAt | DateTime | default: now() | Created timestamp |
| updatedAt | DateTime | @updatedAt | Last modified |

**Constraints:** `@@unique([branchId, period])`
**Relations:** `branch` → Branch

---

### Entity Relationship Diagram (Simplified)

```
User ──1:N──> UserRole

Branch ──1:N──> Employee
       ──1:N──> Customer
       ──1:N──> Room
       ──1:N──> ClassSession
       ──1:N──> Sale
       ──1:N──> TrialReservation
       ──1:N──> MemberReservation
       ──1:N──> InvoiceSequence
       ──1:N──> KpiSnapshot
       ──1:N──> BusinessKpiSnapshot
       ──1:N──> BusinessKpiTarget
       ──1:N──> Membership

Customer ──1:1──> CounselingResponse
         ──1:N──> Assessment ──1:N──> AssessmentItem
         ──1:N──> Sale ──1:1──> Invoice
                      ──1:1──> CustomerPass
         ──1:N──> Membership
         ──1:N──> SessionBooking
         ──1:N──> TrialReservation
         ──1:N──> MemberReservation

Employee ──1:N──> ClassSession (as trainer)
         ──1:N──> TrialReservation (as trainer)
         ──1:N──> MemberReservation (as trainer)
         ──1:N──> TrainerAvailability

Room ──1:N──> ClassSession

Package ──1:N──> Sale
Promo ──1:N──> Sale

ClassSession ──1:N──> SessionBooking
```

Note: the unified /reservations UI route has been removed; reservation workflows are handled via the dedicated trial/member reservation modules and the Scheduling grid.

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
