# BeMore Web – Fitur, Alur Penggunaan, dan Data per Role

Dokumen ini merangkum fitur di web, alur penggunaan utama, serta data yang terlibat per role.

## Alur Penggunaan End-to-End (Page → Page)
Bagian ini menjelaskan alur dari awal penggunaan sampai data mengalir antar halaman.

### A) Onboarding Customer Baru (Trial → Member)
1. **Trial Reservations**
	- Input calon member (nama, WhatsApp, jadwal, branch, trainer).
	- Sistem membuat/menautkan **Customer**.
2. **Scheduling (Grid/Branch View)**
	- Jadwalkan sesi trial pada kalender.
	- Update status trial (done/noShow/canceled).
3. **Customers (Detail)**
	- Lihat profil calon member & status trial.
4. **Sales**
	- Konversi ke member dengan membuat sale.
	- Sistem membuat **CustomerPass** dan update **globalStatus**.

**Alur data:** TrialReservation → Customer → (Sales) → CustomerPass → globalStatus

### B) Member Booking → Sesi → Pengurangan Pass
1. **Member Reservations**
	- Buat reservasi member (tanggal/jam, trainer, branch).
2. **Scheduling (Grid/Branch View)**
	- Lihat daftar reservasi member & jadwalkan sesi.
	- Update status reservation ke **done** saat sesi selesai.
3. **Customers (Detail)**
	- Pass berkurang otomatis.
	- globalStatus direcompute (aktif/inaktif).

**Alur data:** MemberReservation → Scheduling → CustomerPass (remainingSessions) → globalStatus

### C) Penjualan Paket Langsung (Tanpa Trial)
1. **Sales**
	- Pilih customer atau buat customer baru.
	- Pilih package → buat invoice → buat pass.
2. **Customers (Detail)**
	- Customer langsung berstatus **memberActive** bila pass aktif.

**Alur data:** Sales → Invoice → CustomerPass → globalStatus

### D) Monitoring & KPI
1. **Scheduling + SessionBooking**
	- Data booking & attendance mengalir ke KPI.
2. **Dashboard/KPI**
	- KPI dihitung dari sales, sessions, trials, attendance.
3. **Reports**
	- Analitik operasional dan demografi.

**Alur data:** SessionBooking/ClassSession + Sales + Trial → KPI/Reports

---

## 11) Business Report (Biz Report)
**Tujuan:** Laporan bulanan komprehensif untuk manajemen.
**Data utama:** `Sale`, `TrialReservation`, `MemberReservation`, `CustomerPass`, `Membership`, `Employee`, `Branch`, `Package`.

**Alur:**
1. Pilih Fiscal Year (filter tahun kalender Jan-Des).
2. Lihat 5 summary cards (Revenue, New Tickets, Renewals, Trial Done, Sessions).
3. Lihat 16 tabel metrik dengan breakdown per branch per bulan.
4. Export ke Excel jika diperlukan.

**Tabel Metrik:**
| # | Metric | Sumber Data |
|---|--------|-------------|
| 1 | Monthly Revenue | `SUM(Sale.finalPrice)` |
| 2 | New Ticket Sales | `Sale WHERE saleType='new'` |
| 3 | Renewal Ticket Sales | `Sale WHERE saleType='renewal'` |
| 4 | New Ticket Sales % | Calculated: new/(new+renewal)×100 |
| 5 | Customer Unit Price | Revenue / Unique Buyers |
| 6 | Monthly Inquiry | `TrialReservation` count (all status) |
| 7 | Trial Booking Done | `TrialReservation WHERE status='done'` |
| 8 | Ticket Buyer | `DISTINCT(Sale.customerId)` |
| 9 | Ticket Buy CVR | Buyers / Trial Done × 100 |
| 10 | Monthly Renewal | `CustomerPass` dengan renewal sale |
| 11 | Monthly Non-Renewal | `CustomerPass` tanpa renewal |
| 12 | Renewal % | Renewal / (Renewal+Non-Renewal) × 100 |
| 13 | Membership Person | `Membership` aktif di akhir bulan |
| 14 | Total Session | `MemberReservation WHERE status='done'` |
| 15 | Personal Session Time | Durasi per trainer dari `MemberReservation` |
| 16 | Ticket Details | `Sale` grouped by `Package` per branch |

**Catatan Trainer:**
- Trainer ditampilkan dengan format "Nama (Kode Cabang)" untuk membedakan trainer dengan nama sama di cabang berbeda.
- Data dari `Employee WHERE roleLabel LIKE '%trainer%'`.
- Durasi dihitung dari `endTime - startTime` (default 1 jam jika tidak valid).

**Role:**
- admin/management: view + export
- cs/trainer/marketing: view-only (jika diizinkan)

---

## Daftar Role
- **admin**: akses penuh (create/edit/delete) semua fitur
- **cs**: operasional frontdesk (reservasi, scheduling, sales) pada branch sendiri
- **trainer**: melihat jadwal & member; update status tertentu sesuai halaman
- **marketing**: umumnya read-only data pemasaran/insight
- **management**: read-only untuk semua fitur **kecuali** tambah KPI target

---

## 1) Dashboard
**Tujuan:** Ringkasan performa operasional dan bisnis.
**Data utama:** `KpiSnapshot`, `BusinessKpiSnapshot`, `ClassSession`, `SessionBooking`, `Sale`, `Customer`, `TrialReservation`.

**Alur:**
1. Pilih periode/branch (jika ada filter).
2. Lihat KPI performa & statistik (attendance, occupancy, sales, trials, dsb).

**Role:**
- admin/cs/management/marketing: lihat
- trainer: lihat terbatas jika diizinkan lewat route access

---

## 2) Customers
**Tujuan:** Profil pelanggan dan histori transaksi/sesi.
**Data utama:** `Customer`, `Branch`, `Sale`, `CustomerPass`, `Membership`, `TrialReservation`, `MemberReservation`, `SessionBooking`, `CounselingResponse`, `Assessment`.

**Alur:**
1. Buka daftar customer (filter/search).
2. Klik detail customer.
3. Lihat profil, status, riwayat sales, pass, membership, reservasi.
4. (Admin/CS) bisa edit data customer.

**Role:**
- admin/cs: create/edit/delete
- trainer/marketing/management: view-only

---

## 3) Trial Reservations
**Tujuan:** Mengelola calon member untuk trial.
**Data utama:** `TrialReservation`, `Customer`, `Branch`, `Employee`.

**Alur:**
1. Tambah trial (nama, whatsapp, jadwal, branch, trainer).
2. Trial otomatis membuat/menautkan `Customer`.
3. Update status (scheduled/done/noShow/canceled/rescheduled).
4. Konversi trial ke member (buat customer jika belum ada).

**Role:**
- admin/cs/trainer/marketing: create/edit sesuai kebutuhan operasional
- management: view-only

---

## 4) Member Reservations
**Tujuan:** Menjadwalkan sesi member.
**Data utama:** `MemberReservation`, `Customer`, `Branch`, `Employee`.

**Alur:**
1. Pilih customer dan branch.
2. Tentukan tanggal/jam.
3. Update status (scheduled/done/noShow/canceled).
4. Status “done” mengurangi sesi aktif pada `CustomerPass`.

**Role:**
- admin/cs/trainer: create/edit
- marketing/management: view-only

---

## 5) Scheduling (Grid + Branch View)
**Tujuan:** Mengelola jadwal sesi harian & mingguan.
**Data utama:** `ClassSession`, `SessionBooking`, `TrialReservation`, `MemberReservation`, `Employee`, `Branch`.

**Alur:**
1. Pilih branch & tanggal.
2. Buat sesi (ClassSession) dan opsional booking customer.
3. Link ke trial/member reservation.
4. Update status reservation (done/canceled) dari grid.

**Role:**
- admin/cs: create/edit
- trainer: update status sesuai akses
- management/marketing: view-only

---

## 6) Sales
**Tujuan:** Transaksi pembelian paket dan pembuatan pass.
**Data utama:** `Sale`, `Customer`, `Package`, `Promo`, `Invoice`, `CustomerPass`.

**Alur:**
1. Pilih/isi customer.
2. Pilih package (sessions & validityMonths dipakai untuk pass).
3. Hitung diskon/promo → finalPrice.
4. Buat sale → invoice → `CustomerPass`.
5. Status customer diperbarui (`globalStatus`).

**Role:**
- admin/cs: create/edit
- trainer/marketing/management: view-only

---

## 7) Memberships
**Tujuan:** Mencatat status membership (aktif/inaktif/withdrawn/notRenewed).
**Data utama:** `Membership`, `Customer`, `Branch`.

**Alur:**
1. Tambah membership untuk customer.
2. Update status & endedAt jika berhenti.
3. Status customer direcompute otomatis.

**Role:**
- admin/cs: create/edit
- trainer/marketing/management: view-only

---

## 8) KPI & Business KPI
**Tujuan:** Monitoring target & capaian performa.
**Data utama:** `KpiSnapshot`, `BusinessKpiSnapshot`, `BusinessKpiTarget`.

**Alur:**
1. KPI snapshot dihitung dari data nyata (sales, sessions, trials, dsb).
2. Target KPI dapat ditambah.

**Role:**
- admin: create/edit targets
- management: **boleh add KPI target**
- cs/trainer/marketing: view-only

---

## 9) Employees
**Tujuan:** Data staff & trainer.
**Data utama:** `Employee`, `Branch`, `TrainerAvailability`, `AssessmentImage`.

**Alur:**
1. Create/update staff.
2. Assign ke branch.
3. Akses jadwal trainer.

**Role:**
- admin: create/edit
- cs/trainer/marketing/management: view-only

---

## 10) Settings (Branches, Packages, Promos)
**Tujuan:** Konfigurasi data master.
**Data utama:** `Branch`, `Package`, `Promo`.

**Alur:**
1. Tambah/update data master.
2. Dipakai di Sales, Scheduling, dan Dashboard.

**Role:**
- admin: create/edit
- lainnya: view-only

---

## Ringkasan Data Konsistensi
- **Customer globalStatus** mengikuti `CustomerPass` & `Membership` aktif.
- **MemberReservation status = done** otomatis mengurangi session pass.
- **Trial creation** selalu menautkan/menambah customer.
- **Package sessions & validity** dipakai langsung dari field `Package`.

---

## Catatan Teknis
- Data utama tersimpan di PostgreSQL via Prisma.
- Akses dibatasi oleh role melalui server actions & page gating.
- Semua status label diseragamkan di `src/lib/customerLabels.ts`.
