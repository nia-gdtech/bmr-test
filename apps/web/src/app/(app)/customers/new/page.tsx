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
  const scopedBranchId = role === "cs" || role === "trainer" ? await getBranchId() : null;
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
        className="rounded-lg border border-zinc-200 bg-white p-4"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Counseling Date</span>
            <input
              name="counselingDate"
              type="date"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <div />

          <label className="block">
            <span className="text-sm font-medium">Branch</span>
            <select
              name="branchId"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="Member name"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Date of Birth</span>
            <input
              name="dateOfBirth"
              type="date"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Gender</span>
            <select
              name="gender"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="0812..."
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">E-mail</span>
            <input
              name="email"
              type="email"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="name@example.com"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Current Address</span>
            <textarea
              name="address"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              rows={3}
            />
          </label>
        </div>

        <hr className="my-6 border-zinc-200" />

        <div className="grid gap-4 md:grid-cols-3">
          <label className="block">
            <span className="text-sm font-medium">Emergency Contact Name</span>
            <input
              name="emergencyName"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Emergency Contact Phone</span>
            <input
              name="emergencyPhone"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Relationship</span>
            <select
              name="emergencyRelationship"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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

        <hr className="my-6 border-zinc-200" />

        <div className="grid gap-4 md:grid-cols-3">
          <label className="block">
            <span className="text-sm font-medium">Height (cm)</span>
            <input
              name="heightCm"
              inputMode="numeric"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Weight (kg)</span>
            <input
              name="weightKg"
              inputMode="numeric"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Job</span>
            <input
              name="job"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Smoking Habit</span>
            <select
              name="smokingHabit"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              rows={3}
            />
          </label>

          <label className="block md:col-span-3">
            <span className="text-sm font-medium">Sports Experience</span>
            <textarea
              name="sportsExperience"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              rows={3}
            />
          </label>

          <label className="block md:col-span-3">
            <span className="text-sm font-medium">
              Personal Training Experience
            </span>
            <textarea
              name="personalTrainingExperience"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              rows={3}
            />
          </label>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Save Member
          </button>
          <Link
            href="/customers"
            className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
