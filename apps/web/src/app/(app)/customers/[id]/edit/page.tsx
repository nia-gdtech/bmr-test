import { PageTitle } from "@/components/PageTitle";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { updateCustomerCounselingAction } from "@/app/(app)/customers/new/actions";
import {
  coerceCounselingPayload,
  isoDateToInput,
} from "@/app/(app)/customers/_shared/counseling";
import { getLocale, t } from "@/lib/i18n";
import { getBranchId, getRole } from "@/lib/auth";

export default async function EditCustomerCounselingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const scopedBranchId = role === "cs" || role === "trainer" ? await getBranchId() : null;
  const { id } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const customer = await prisma.customer.findUnique({
    where: { id },
    include: { counseling: true },
  });

  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 200,
  });

  if (!customer) {
    return (
      <div>
        <PageTitle title="Edit Member" description="Not found." />
        <Link
          href="/customers"
          className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
        >
          Back to Members
        </Link>
      </div>
    );
  }

  const payload = coerceCounselingPayload(customer.counseling?.payload);

  const counselingDate = payload.personalInfo?.date ?? "";
  const emergencyName = payload.emergencyContact?.name ?? "";
  const emergencyPhone = payload.emergencyContact?.phone ?? "";
  const emergencyRelationship = payload.emergencyContact?.relationship ?? "";

  const dailyHabitDescription = payload.lifestyle?.dailyHabitDescription ?? "";
  const heightCm = payload.lifestyle?.heightCm ?? "";
  const weightKg = payload.lifestyle?.weightKg ?? "";
  const smokingHabit = payload.lifestyle?.smokingHabit ?? "";
  const alcoholConsumption = payload.lifestyle?.alcoholConsumption ?? "";
  const job = payload.lifestyle?.job ?? "";
  const sportsExperience = payload.lifestyle?.sportsExperience ?? "";
  const personalTrainingExperience =
    payload.lifestyle?.personalTrainingExperience ?? "";

  return (
    <div>
      <PageTitle
        title={t(locale, "page.counselingEdit.title")}
        description={t(locale, "page.counselingEdit.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <form
        action={updateCustomerCounselingAction.bind(null, id)}
        className="rounded-lg border border-zinc-200 bg-white p-4"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Counseling Date</span>
            <input
              name="counselingDate"
              type="date"
              defaultValue={counselingDate}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <div />

          <label className="block">
            <span className="text-sm font-medium">Branch</span>
            <select
              name="branchId"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              defaultValue={scopedBranchId ?? customer.branchId ?? ""}
              disabled={!!scopedBranchId}
            >
              <option value="">—</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.code ? ` (${b.code})` : ""}
                </option>
              ))}
            </select>
            {scopedBranchId ? (
              <div className="mt-1 text-xs text-zinc-500">
                CS/Trainer can only edit their own branch.
              </div>
            ) : null}
          </label>

          <label className="block">
            <span className="text-sm font-medium">Full Name *</span>
            <input
              name="fullName"
              required
              defaultValue={customer.fullName}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="Member name"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Date of Birth</span>
            <input
              name="dateOfBirth"
              type="date"
              defaultValue={
                customer.dateOfBirth ? isoDateToInput(customer.dateOfBirth) : ""
              }
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Gender</span>
            <select
              name="gender"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              defaultValue={customer.gender ?? ""}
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
              defaultValue={customer.phone ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="0812..."
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">E-mail</span>
            <input
              name="email"
              type="email"
              defaultValue={customer.email ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="name@example.com"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Current Address</span>
            <textarea
              name="address"
              defaultValue={customer.address ?? ""}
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
              defaultValue={emergencyName}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Emergency Contact Phone</span>
            <input
              name="emergencyPhone"
              defaultValue={emergencyPhone}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Relationship</span>
            <select
              name="emergencyRelationship"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              defaultValue={emergencyRelationship}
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
              defaultValue={String(heightCm)}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Weight (kg)</span>
            <input
              name="weightKg"
              inputMode="numeric"
              defaultValue={String(weightKg)}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Job</span>
            <input
              name="job"
              defaultValue={job}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Smoking Habit</span>
            <select
              name="smokingHabit"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              defaultValue={smokingHabit}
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
              defaultValue={alcoholConsumption}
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
              defaultValue={dailyHabitDescription}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              rows={3}
            />
          </label>

          <label className="block md:col-span-3">
            <span className="text-sm font-medium">Sports Experience</span>
            <textarea
              name="sportsExperience"
              defaultValue={sportsExperience}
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
              defaultValue={personalTrainingExperience}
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
            Save Changes
          </button>
          <Link
            href={`/customers/${id}`}
            className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
