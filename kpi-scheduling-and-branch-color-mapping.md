# KPI, Scheduling, dan Color Branch Mapping (Penjelasan)

Dokumen ini menjelaskan konsep **KPI (Key Performance Indicator)**, **scheduling (penjadwalan)**, serta **color branch mapping (pemetaan warna cabang)** dalam konteks operasional aplikasi/manajemen sekolah (kelas, trainer, member, ruang, dan kehadiran). Fokusnya adalah: apa yang diukur, kenapa penting, bagaimana menghitungnya, bagaimana menjadikan scheduling sebagai fitur yang operasional, dan bagaimana warna cabang dipakai agar tampilan konsisten.

---

## 1) Pengertian KPI

**KPI** adalah metrik terukur yang dipakai untuk menilai apakah target operasional/strategis tercapai. KPI yang baik:

- **Spesifik** (jelas objeknya)
- **Terukur** (punya satuan & cara hitung)
- **Relevan** (terkait tujuan)
- **Time-bound** (punya periode: harian/mingguan/bulanan)
- **Actionable** (jika turun/naik, ada tindakan yang bisa dilakukan)

### KPI vs Metric biasa
- **Metric**: angka pengamatan (contoh: jumlah kelas hari ini).
- **KPI**: metric yang *mengukur keberhasilan terhadap tujuan* (contoh: tingkat keterisian kelas minimal 85%).

---

## 2) Pengertian Scheduling (Penjadwalan)

**Scheduling** adalah proses menyusun jadwal kegiatan (kelas/sesi), alokasi sumber daya (trainer, ruang, waktu), dan aturan (kapasitas, konflik, preferensi) agar operasional berjalan efisien.

Penjadwalan yang baik biasanya mempertimbangkan:

- **Ketersediaan trainer** (availability)
- **Kapasitas ruang** (capacity)
- **Kapasitas kelas** (max students)
- **Konflik waktu** (trainer/ruang/member tidak bisa di dua tempat sekaligus)
- **Jam operasional cabang/sekolah**
- **Preferensi** (mis. trainer A tidak bisa Selasa pagi)
- **Kebijakan** (mis. minimal jeda antar sesi 10 menit)

---

## 3) Hubungan KPI dan Scheduling

Scheduling bukan hanya “menentukan jam”, tetapi juga **mengendalikan hasil**. Jadwal yang buruk akan menurunkan KPI (contoh: banyak bentrok → banyak pembatalan → occupancy turun). Jadwal yang baik membantu:

- meningkatkan **utilisasi ruang** dan **utilisasi trainer**,
- menurunkan **cancel/no-show**,
- meningkatkan **ketepatan waktu** dan **kepuasan**.

Cara praktis menghubungkannya:

1. Tetapkan KPI target (mis. occupancy ≥ 85%).
2. Identifikasi variabel scheduling yang memengaruhi KPI (kapasitas, slot, distribusi jam, aturan konflik).
3. Buat aturan penjadwalan dan monitoring.
4. Lakukan iterasi (perbaiki jadwal berdasarkan data).

---

## 4) Contoh KPI yang Relevan

Di bawah ini contoh KPI yang umum dipakai untuk operasional sekolah/kelas. Sesuaikan dengan kebutuhan.

### A. KPI Kehadiran & Partisipasi

1) **Attendance Rate (Tingkat Kehadiran)**

- Definisi: persentase member hadir dari total registrasi.
- Rumus:
  - Attendance Rate = (Hadir / Terdaftar) × 100%
- Insight: turun → cek jam kelas, kualitas pengingat, bentrok jadwal.

2) **No-Show Rate**

- Definisi: persentase member tidak hadir tanpa pembatalan.
- Rumus:
  - No-Show Rate = (No-show / Terdaftar) × 100%
- Tindakan: perbaiki reminder, kebijakan cancel, dan jam kelas.

3) **Late Rate (Keterlambatan)**

- Definisi: persentase kedatangan terlambat.
- Rumus:
  - Late Rate = (Terlambat / Hadir) × 100%
- Tindakan: tambah buffer antar kelas, atur transisi ruang.

### B. KPI Keterisian & Kapasitas

4) **Class Occupancy (Tingkat Keterisian Kelas)**

- Definisi: seberapa penuh kelas dibanding kapasitas.
- Rumus:
  - Occupancy = (Jumlah hadir atau terdaftar / Kapasitas kelas) × 100%
- Catatan: pilih basis yang konsisten (terdaftar vs hadir). Banyak organisasi memakai *terdaftar* untuk perencanaan dan *hadir* untuk eksekusi.

5) **Seat Utilization (Utilisasi Kursi)**

- Definisi: pemanfaatan kapasitas kursi per periode.
- Cocok untuk: evaluasi jam-jam puncak vs jam sepi.

6) **Overcapacity Incidents**

- Definisi: jumlah kejadian kelas melebihi kapasitas.
- Target: mendekati 0 (kecuali ada kebijakan “standing list”).

### C. KPI Trainer & Operasional

7) **Trainer Utilization (Utilisasi Trainer)**

- Definisi: proporsi waktu mengajar dibanding waktu tersedia.
- Rumus sederhana:
  - Utilisasi = (Total jam mengajar / Total jam tersedia) × 100%
- Risiko: terlalu tinggi → burnout; terlalu rendah → pemborosan.

8) **Schedule Conflict Rate (Tingkat Bentrok Jadwal)**

- Definisi: rasio jadwal yang terkena konflik (trainer/ruang/member) terhadap total jadwal.
- Rumus:
  - Conflict Rate = (Jumlah konflik / Total jadwal) × 100%
- Tindakan: perketat validasi konflik, perbaiki data availability.

9) **Cancellation Rate (Pembatalan)**

- Definisi: persentase sesi yang dibatalkan.
- Rumus:
  - Cancellation Rate = (Sesi dibatalkan / Total sesi) × 100%
- Segmentasi: bedakan pembatalan oleh sekolah/trainer vs oleh member.

### D. KPI Kualitas Layanan

10) **On-time Start Rate (Mulai Tepat Waktu)**

- Definisi: persentase kelas dimulai dalam toleransi (mis. ≤ 5 menit).
- Rumus:
  - On-time Start = (Kelas mulai tepat waktu / Total kelas) × 100%

11) **Reschedule Lead Time**

- Definisi: rata-rata waktu antara perubahan jadwal dan waktu kelas.
- Interpretasi: sering reschedule mendadak biasanya menurunkan kehadiran.

---

## 5) KPI untuk Scheduling (KPI “khusus jadwal”)

KPI berikut langsung menilai kualitas penjadwalan.

- **Slot Fill Rate**: berapa persen slot jadwal yang terisi.
- **Peak vs Off-peak Balance**: distribusi kelas pada jam puncak vs jam sepi.
- **Average Gap Between Classes**: rata-rata jeda antar kelas (terlalu kecil → risiko telat; terlalu besar → idle time).
- **Room Utilization**: pemanfaatan ruang per jam operasional.

---

## 6) Praktik Terbaik (Best Practices)

### A. Tetapkan definisi yang konsisten
- Tentukan apakah “attendance” dihitung dari **terdaftar** atau **kapasitas**.
- Tentukan zona waktu (timezone) dan “batas hari” untuk agregasi (mis. 00:00–23:59).

### B. Segmentasi KPI
Agar diagnosis cepat, pecah KPI berdasarkan:
- cabang/sekolah,
- program/grade,
- trainer,
- hari dan jam,
- jenis kelas (reguler, trial, remedial, dll.).

### C. Gunakan guardrail KPI
Jangan optimalkan satu KPI sambil merusak yang lain.
Contoh: menaikkan occupancy dengan memaksimalkan kapasitas bisa menurunkan kepuasan/ketepatan waktu.

### D. Automasi validasi jadwal
Minimal validasi yang sebaiknya ada:
- konflik trainer,
- konflik ruang,
- kapasitas,
- jam operasional,
- aturan jeda.

---

## 6.1) Poin Penting agar KPI & Scheduling Menjadi Fitur yang Baik

Bagian ini berisi poin implementasi inti supaya KPI dan scheduling **akurat**, **konsisten**, dan **mudah dipakai** oleh tim operasional.

### A. Definisikan KPI sebagai kontrak data (wajib)

Untuk setiap KPI, tetapkan dan tulis definisinya:

- **Numerator** (yang dihitung di atas) dan **denominator** (pembagi) + satuannya.
- **Grain** (per kelas/per hari/per minggu/per bulan; per branch; per trainer).
- **Time window** + **timezone** (mis. Asia/Jakarta) dan batas hari operasional.
- **Inklusi/eksklusi** (trial/group class/reschedule/cancel). Jangan biarkan “asumsi diam-diam”.
- **Sumber data** (table/event) dan status apa yang dianggap valid.

### B. Aturan hitung KPI yang sering memicu selisih angka

Hal-hal ini paling sering membuat angka KPI “beda” antara dashboard, export, dan Excel:

- **Attendance basis**: `hadir/terdaftar` atau `hadir/kapasitas`—pilih satu, konsisten.
- **Occupancy basis**: untuk planning biasanya `registered/capacity`, untuk eksekusi `attended/capacity`.
- **Cancel vs no-show**: jangan digabung, karena tindakan operasionalnya berbeda.
- **Reschedule**: tentukan apakah sesi lama dihitung cancel dan sesi baru dihitung scheduled, atau “dipindahkan”.
- **Kelas masa depan**: jangan masuk KPI attendance/no-show; hanya masuk KPI schedule load.
- **Kapasitas berubah**: putuskan apakah KPI historis pakai capacity saat kejadian (disarankan) atau capacity terbaru.
- **Pembulatan & format**: standar pembulatan (mis. 2 desimal) + formatter (persen/IDR).

### C. Data quality: event log, audit, dan idempotency

Agar KPI bisa dipercaya dan bisa ditelusuri:

- Simpan event penting: create/update class, cancel/reschedule, attendance marked, payment posted.
- Simpan jejak minimal: `createdAt/updatedAt` + actor (siapa yang mengubah).
- Saat impor atau automation, gunakan **idempotency key** / unique constraint agar retry tidak dobel insert.
- Validasi input: tanggal valid, angka negatif ditolak, status transition jelas.

### D. Scheduling rules (constraint) yang sebaiknya ada

Minimal rule yang membuat penjadwalan aman dipakai:

- **No double-booking**: trainer dan ruang tidak boleh overlap.
- **Capacity enforcement**: roster tidak melebihi kapasitas (atau harus ada override dengan alasan).
- **Buffer/jeda antar kelas**: penting untuk KPI on-time start dan mengurangi late rate.
- **Guardrail rentang minggu**: navigasi dan label minggu konsisten (mis. tidak lintas bulan bila itu kebutuhan ops).

### E. UX untuk mengurangi kesalahan operasional

- Filter jelas: branch + tanggal/minggu.
- Status eksplisit: scheduled/confirmed/completed/canceled/no-show.
- Feedback sukses/gagal yang jelas (termasuk error message yang actionable).
- Export CSV untuk verifikasi silang oleh tim ops.

### F. Monitoring & alert

KPI jadi “fitur” ketika ada aksi yang dipicu:

- Alert jika KPI turun melewati threshold (mis. Attendance Rate turun 2 minggu).
- Alert jika konflik jadwal meningkat atau cancel/no-show melonjak.
- Pantau “freshness” data (kapan terakhir impor/rekap). Jika data stale, tampilkan warning.

### G. Pengujian minimum yang disarankan

- Unit test untuk fungsi perhitungan KPI + edge cases.
- Integration test untuk deteksi konflik scheduling (trainer/ruang).
- Contract test untuk export CSV (kolom, format, urutan).

---

## 6.2) Color Branch Mapping (Pemetaan Warna Cabang)

**Color branch mapping** adalah aturan pemetaan **branch/cabang → warna** agar tampilan jadwal konsisten dan cepat dibaca.

### A. Kenapa dibutuhkan

- Membantu operator membedakan cabang secara visual di jadwal/roster.
- Mengurangi salah baca ketika ada data multi-branch.
- Mengikuti standar warna dari workbook operasional (referensi: *Color Branch Mapping.xlsx*).

### B. Dipakai di UI apa

Saat ini mapping warna cabang dipakai terutama untuk mewarnai item berstatus **Done**:

- Roster (kelas) di Management.
- Slot booking di Schedule Manager.

### C. Mapping warna yang digunakan

Warna cabang (hex) yang dipakai saat status **Done**:

- `PIK`: `#EA9999` (pastel red)
- `KG`: `#FFD966` (pastel yellow)
- `PI`: `#9FC5E8` (pastel blue)
- `DM`: `#B6D7A8` (pastel green)

Catatan:
- Jika branch tidak dikenali, implementasi saat ini biasanya fallback ke warna `PIK`.

### D. Hubungan dengan import Excel (Data Sync)

Selain dipakai untuk styling UI, mapping juga dipakai saat **data-sync** membaca Excel booking list.
Backend menebak branch dari warna cell Excel (format ARGB):

- `FFEA9999` → `PIK`
- `FFFFD966` → `KG`
- `FF9FC5E8` → `PI`
- `FFB6D7A8` → `DM`

Artinya: **warna di Excel harus konsisten** (jangan beda shade), atau branch bisa gagal terdeteksi.

### E. Jika menambah cabang baru

Agar cabang baru tampil benar di UI dan terbaca benar saat impor Excel:

1. Tentukan **kode cabang** (mis. `BSD`, `BEKASI`, `HQ`, dsb.) dan **warna standar**.
2. Tambahkan mapping warna cabang di frontend (untuk pewarnaan UI).
3. Tambahkan mapping warna ARGB di backend (untuk deteksi cabang saat import Excel).
4. Pastikan ada fallback yang aman (mis. warna netral atau label warning) bila branch belum termapping.

---

## 7) Rekomendasi Dashboard (Ringkas)

Jika membuat dashboard operasional, setidaknya tampilkan:

- Attendance Rate & No-Show Rate (harian/mingguan)
- Occupancy per kelas & agregasi per jam
- Trainer Utilization per trainer
- Cancellation Rate + alasan
- Schedule Conflict Rate + jenis konflik
- On-time Start Rate

Tambahkan filter: tanggal, cabang, program, trainer.

---

## 8) Contoh Target Awal (Opsional)

Target ini hanya contoh awal; sesuaikan dengan realita operasional:

- Attendance Rate: ≥ 85%
- No-Show Rate: ≤ 10%
- Occupancy (registered/capacity): 70–90% (hindari terlalu tinggi jika kualitas turun)
- Conflict Rate: 0–1%
- Cancellation Rate: ≤ 3–5%
- On-time Start Rate: ≥ 90%

---

## 9) Checklist Implementasi (Jika Akan Diintegrasikan)

- [ ] Definisikan entitas: sesi/kelas, trainer, ruang, member, registrasi
- [ ] Tentukan “source of truth” untuk kapasitas dan availability
- [ ] Buat rule engine sederhana untuk konflik
- [ ] Logging event: create/update/cancel/reschedule + alasan
- [ ] Agregasi KPI per hari/minggu/bulan
- [ ] Dashboard + alert (mis. jika Attendance Rate turun 2 minggu berturut-turut)

---

## 10) Istilah Ringkas

- **Occupancy**: keterisian relatif terhadap kapasitas.
- **Utilization**: pemanfaatan relatif terhadap waktu/kapasitas tersedia.
- **No-show**: tidak hadir tanpa pembatalan.
- **Conflict**: bentrok alokasi resource (trainer/ruang/waktu).
