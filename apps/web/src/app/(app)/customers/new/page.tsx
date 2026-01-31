import { PageTitle } from "@/components/PageTitle";
import Link from "next/link";
import { createCustomerCounselingAction } from "./actions";
import { getLocale, t } from "@/lib/i18n";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";

/* ───────────────────────────── checkbox option lists ───────────────────────────── */

const medicalHistoryOptions = [
  { value: "heart_disease", label: "Penyakit jantung" },
  { value: "diabetes", label: "Diabetes" },
  { value: "anemia", label: "Anemia" },
  { value: "vertigo", label: "Vertigo" },
  { value: "high_blood_pressure", label: "Tekanan darah tinggi" },
  { value: "low_blood_pressure", label: "Tekanan darah rendah" },
  { value: "asthma", label: "Asma" },
  { value: "liver_disease", label: "Penyakit liver" },
  { value: "digestive_disease", label: "Penyakit sistem pencernaan" },
  { value: "urinary_disease", label: "Penyakit sistem saluran kemih" },
];

const injuryHistoryOptions = [
  { value: "sprain", label: "Keseleo" },
  { value: "fracture", label: "Patah tulang" },
  { value: "dislocation", label: "Dislokasi" },
  { value: "lower_back_pain", label: "Nyeri punggung bawah" },
  { value: "neck_pain", label: "Nyeri leher" },
  { value: "knee_pain", label: "Nyeri lutut" },
];

const programGoalOptions = [
  { value: "fat_loss", label: "Fat loss" },
  { value: "injury_recovery", label: "Program pemulihan cidera olahraga" },
  { value: "posture_improvement", label: "Perbaikan postur tubuh" },
  { value: "body_shape_toning", label: "Body shape / toning" },
  { value: "strength_training", label: "Strength training" },
  { value: "maintenance", label: "Maintenance program" },
  { value: "health_fit", label: "Health & Fit" },
];

const infoSourceOptions = [
  { value: "social_media", label: "Sosial Media (Instagram/Facebook/TikTok)" },
  { value: "brochure", label: "Brosur Cetak" },
  { value: "google", label: "Google" },
  { value: "walk_in", label: "Datang langsung (Walk In)" },
  { value: "referral", label: "Referal (Anak/Orang Tua/Kerabat/Teman)" },
];

const attractionOptions = [
  { value: "one_on_one", label: "1 on 1 / Personal Gym" },
  { value: "personal_trainer", label: "Personal Trainer" },
  { value: "physiotherapy", label: "Physiotherapy" },
  { value: "japanese_method", label: "From Japan (Japanese Method)" },
  { value: "junior_teenager", label: "Junior/Teenager Program" },
  { value: "family_couple_group", label: "Family/Couple/Group" },
  { value: "location", label: "Location" },
  { value: "promo", label: "Promo" },
];

/* ───────────────────────────── page component ───────────────────────────── */

export default async function NewCustomerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const scopedBranchId = role === "cs" ? await getBranchId() : null;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 200,
  });

  const employees = await prisma.employee.findMany({
    where: { status: "active", roleLabel: "trainer" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: 200,
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.memberNew.title")}
        description={t(locale, "page.memberNew.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <form action={createCustomerCounselingAction} className="soft-panel space-y-8">
        {/* ═══════════════════════ HEADER / SESSION INFO ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            Identitas Sesi
          </h2>
          <div className="grid gap-4 md:grid-cols-4">
            <label className="block">
              <span className="text-sm font-medium">Tanggal Pelaksanaan</span>
              <input
                name="counselingDate"
                type="date"
                className="soft-input mt-2 w-full"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Branch</span>
              <select
                name="branchId"
                className="soft-select mt-2 w-full"
                defaultValue={scopedBranchId ?? branches[0]?.id ?? ""}
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.code ? ` (${b.code})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Personal Trainer</span>
              <select
                name="trainerId"
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Member / Trial</span>
              <select
                name="customerType"
                className="soft-select mt-2 w-full"
                defaultValue="trial"
              >
                <option value="member">Member</option>
                <option value="trial">Trial</option>
              </select>
            </label>
          </div>
        </section>

        {/* ═══════════════════════ DATA PRIBADI ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            Data Pribadi
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium">Nama Lengkap *</span>
              <input
                name="fullName"
                required
                className="soft-input mt-2 w-full"
                placeholder="Nama lengkap"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Tanggal Lahir</span>
              <input
                name="dateOfBirth"
                type="date"
                className="soft-input mt-2 w-full"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Jenis Kelamin</span>
              <select
                name="gender"
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                <option value="male">Pria</option>
                <option value="female">Wanita</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Nomor Telepon</span>
              <input
                name="phone"
                className="soft-input mt-2 w-full"
                placeholder="0812..."
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Email</span>
              <input
                name="email"
                type="email"
                className="soft-input mt-2 w-full"
                placeholder="nama@email.com"
              />
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Alamat Saat Ini</span>
              <textarea
                name="address"
                className="soft-input mt-2 w-full"
                rows={2}
              />
            </label>
          </div>
        </section>

        {/* ═══════════════════════ KONTAK DARURAT ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            Kontak Darurat
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block">
              <span className="text-sm font-medium">Nama Lengkap</span>
              <input name="emergencyName" className="soft-input mt-2 w-full" />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Hubungan</span>
              <select
                name="emergencyRelationship"
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                <option value="parents">Orang Tua</option>
                <option value="spouse">Suami/Istri</option>
                <option value="siblings">Saudara</option>
                <option value="acquaintance">Kenalan</option>
                <option value="other">Lainnya</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Nomor Telepon</span>
              <input name="emergencyPhone" className="soft-input mt-2 w-full" />
            </label>
          </div>
        </section>

        {/* ═══════════════════════ BAGIAN 1: KEHIDUPAN SEHARI-HARI ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            1. Kehidupan Sehari-hari
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="block">
              <span className="text-sm font-medium">Tinggi Badan (cm)</span>
              <input
                name="heightCm"
                inputMode="numeric"
                className="soft-input mt-2 w-full"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Berat Badan (kg)</span>
              <input
                name="weightKg"
                inputMode="numeric"
                className="soft-input mt-2 w-full"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Riwayat Pekerjaan</span>
              <input name="job" className="soft-input mt-2 w-full" />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Rokok</span>
              <select
                name="smokingHabit"
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                <option value="everyday">Setiap hari</option>
                <option value="sometimes">Kadang-kadang</option>
                <option value="never">Tidak ada</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Alkohol</span>
              <select
                name="alcoholConsumption"
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                <option value="everyday">Setiap hari</option>
                <option value="3_6">3-6 kali seminggu</option>
                <option value="1_2">1-2 kali seminggu</option>
                <option value="never">Tidak ada</option>
              </select>
            </label>

            <div />

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Pengalaman Olahraga</span>
              <input
                name="sportsExperience"
                className="soft-input mt-2 w-full"
                placeholder="Jenis olahraga dan berapa lama"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Tahun (opsional)</span>
              <input
                name="sportsExperienceYears"
                inputMode="numeric"
                className="soft-input mt-2 w-full"
                placeholder="Tahun"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Pelatihan Pribadi Sebelumnya</span>
              <select
                name="hadPersonalTraining"
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                <option value="yes">Ya</option>
                <option value="no">Tidak</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Tahun PT (opsional)</span>
              <input
                name="personalTrainingYears"
                inputMode="numeric"
                className="soft-input mt-2 w-full"
                placeholder="Tahun"
              />
            </label>
          </div>
        </section>

        {/* ═══════════════════════ BAGIAN 2: RIWAYAT PENYAKIT ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            2. Riwayat Penyakit
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            Jika Anda mempunyai penyakit berikut ini, silahkan ceklis kotak yang sesuai.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {medicalHistoryOptions.map((opt) => (
              <label key={opt.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="medicalHistory"
                  value={opt.value}
                  className="h-4 w-4 rounded border-slate-300"
                />
                {opt.label}
              </label>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="medicalHistory"
              value="other"
              className="h-4 w-4 rounded border-slate-300"
            />
            Lainnya:
            <input
              name="medicalHistoryOther"
              className="soft-input flex-1"
              placeholder="Sebutkan penyakit lain"
            />
          </label>
        </section>

        {/* ═══════════════════════ BAGIAN 3: RIWAYAT CEDERA ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            3. Riwayat Cedera
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            Jika Anda mempunyai salah satu riwayat berikut ini, silahkan ceklis kotak yang sesuai.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {injuryHistoryOptions.map((opt) => (
              <label key={opt.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="injuryHistory"
                  value={opt.value}
                  className="h-4 w-4 rounded border-slate-300"
                />
                {opt.label}
              </label>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="injuryHistory"
              value="other"
              className="h-4 w-4 rounded border-slate-300"
            />
            Lainnya:
            <input
              name="injuryHistoryOther"
              className="soft-input flex-1"
              placeholder="Sebutkan cedera lain"
            />
          </label>
        </section>

        {/* ═══════════════════════ BAGIAN 4: TUJUAN PROGRAM ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            4. Tujuan Program
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            Silahkan ceklis tujuan Anda mengikuti program di Be more Indonesia.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {programGoalOptions.map((opt) => (
              <label key={opt.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="programGoals"
                  value={opt.value}
                  className="h-4 w-4 rounded border-slate-300"
                />
                {opt.label}
              </label>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="programGoals"
              value="other"
              className="h-4 w-4 rounded border-slate-300"
            />
            Lainnya:
            <input
              name="programGoalsOther"
              className="soft-input flex-1"
              placeholder="Sebutkan tujuan lain"
            />
          </label>
        </section>

        {/* ═══════════════════════ BAGIAN 5: SUMBER INFORMASI ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            5. Sumber Informasi
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            Darimana Anda mengetahui tentang Be more Indonesia?
          </p>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
            {infoSourceOptions.map((opt) => (
              <label key={opt.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="infoSource"
                  value={opt.value}
                  className="h-4 w-4 rounded border-slate-300"
                />
                {opt.label}
              </label>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="infoSource"
              value="other"
              className="h-4 w-4 rounded border-slate-300"
            />
            Lainnya:
            <input
              name="infoSourceOther"
              className="soft-input flex-1"
              placeholder="Sebutkan sumber lain"
            />
          </label>
        </section>

        {/* ═══════════════════════ BAGIAN 6: HAL MENARIK ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            6. Hal Menarik dari Be more Gym
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            Hal apa saja yang menurut Anda menarik dari Be more Gym?
          </p>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {attractionOptions.map((opt) => (
              <label key={opt.value} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="attractions"
                  value={opt.value}
                  className="h-4 w-4 rounded border-slate-300"
                />
                {opt.label}
              </label>
            ))}
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="attractions"
              value="other"
              className="h-4 w-4 rounded border-slate-300"
            />
            Lainnya:
            <input
              name="attractionsOther"
              className="soft-input flex-1"
              placeholder="Sebutkan alasan lain"
            />
          </label>
        </section>

        {/* ═══════════════════════ BAGIAN 7: PERSETUJUAN DOKUMENTASI ═══════════════════════ */}
        <section>
          <h2 className="mb-4 border-b border-slate-200 pb-2 text-base font-semibold text-slate-800">
            7. Persetujuan Dokumentasi
          </h2>
          <p className="mb-3 text-sm text-slate-600">
            Apakah Anda bersedia dilakukan dokumentasi (foto/video) selama sesi latihan dan
            diunggah ke sosial media Be more Indonesia?
          </p>
          <div className="flex gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="documentationConsent"
                value="yes"
                className="h-4 w-4 border-slate-300"
              />
              Ya
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="documentationConsent"
                value="no"
                className="h-4 w-4 border-slate-300"
              />
              Tidak
            </label>
          </div>
        </section>

        {/* ═══════════════════════ SUBMIT ═══════════════════════ */}
        <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-6">
          <button type="submit" className="btn-primary">
            Simpan Counseling Sheet
          </button>
          <Link href="/customers" className="soft-button">
            Batal
          </Link>
        </div>
      </form>
    </div>
  );
}
