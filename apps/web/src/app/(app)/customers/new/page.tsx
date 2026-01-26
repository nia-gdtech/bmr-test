import { PageTitle } from "@/components/PageTitle";
import Link from "next/link";
import { createCustomerCounselingAction } from "./actions";
import { getLocale, t } from "@/lib/i18n";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";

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

      <form
        action={createCustomerCounselingAction}
        className="soft-panel"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Counseling Date</span>
            <input
              name="counselingDate"
              type="date"
              className="soft-input mt-2 w-full"
            />
          </label>

          <div />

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
                  {b.name}{b.code ? ` (${b.code})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Full Name *</span>
            <input
              name="fullName"
              required
              className="soft-input mt-2 w-full"
              placeholder="Member name"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Date of Birth</span>
            <input
              name="dateOfBirth"
              type="date"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Gender</span>
            <select
              name="gender"
              className="soft-select mt-2 w-full"
              defaultValue=""
            >
              <option value="">—</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Phone Number</span>
            <input
              name="phone"
              className="soft-input mt-2 w-full"
              placeholder="0812..."
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">E-mail</span>
            <input
              name="email"
              type="email"
              className="soft-input mt-2 w-full"
              placeholder="name@example.com"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Current Address</span>
            <textarea
              name="address"
              className="soft-input mt-2 w-full"
              rows={3}
            />
          </label>
        </div>

        <hr className="my-6 border-slate-200/60" />

        <div className="grid gap-4 md:grid-cols-3">
          <label className="block">
            <span className="text-sm font-medium">Emergency Contact Name</span>
            <input
              name="emergencyName"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Emergency Contact Phone</span>
            <input
              name="emergencyPhone"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Relationship</span>
            <select
              name="emergencyRelationship"
              className="soft-select mt-2 w-full"
              defaultValue=""
            >
              <option value="">—</option>
              <option value="parents">Parents</option>
              <option value="spouse">Husband/Wife</option>
              <option value="siblings">Brother/Sister</option>
              <option value="acquaintance">Acquaintance</option>
              <option value="other">Other</option>
            </select>
          </label>
        </div>

        <hr className="my-6 border-slate-200/60" />

        <div className="grid gap-4 md:grid-cols-3">
          <label className="block">
            <span className="text-sm font-medium">Height (cm)</span>
            <input
              name="heightCm"
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Weight (kg)</span>
            <input
              name="weightKg"
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Job</span>
            <input
              name="job"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Smoking Habit</span>
            <select
              name="smokingHabit"
              className="soft-select mt-2 w-full"
              defaultValue=""
            >
              <option value="">—</option>
              <option value="everyday">Everyday</option>
              <option value="sometimes">Sometimes</option>
              <option value="never">Never</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Alcohol Consumption</span>
            <select
              name="alcoholConsumption"
              className="soft-select mt-2 w-full"
              defaultValue=""
            >
              <option value="">—</option>
              <option value="everyday">Everyday</option>
              <option value="3_6">3–6 times/week</option>
              <option value="1_2">1–2 times/week</option>
              <option value="never">Never</option>
            </select>
          </label>

          <div />

          <label className="block md:col-span-3">
            <span className="text-sm font-medium">Daily Habit Description</span>
            <textarea
              name="dailyHabitDescription"
              className="soft-input mt-2 w-full"
              rows={3}
            />
          </label>

          <label className="block md:col-span-3">
            <span className="text-sm font-medium">Sports Experience</span>
            <textarea
              name="sportsExperience"
              className="soft-input mt-2 w-full"
              rows={3}
            />
          </label>

          <label className="block md:col-span-3">
            <span className="text-sm font-medium">
              Personal Training Experience
            </span>
            <textarea
              name="personalTrainingExperience"
              className="soft-input mt-2 w-full"
              rows={3}
            />
          </label>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button type="submit" className="btn-primary">
            Save Member
          </button>
          <Link
            href="/customers"
            className="soft-button"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
