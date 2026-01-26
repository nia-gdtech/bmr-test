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
