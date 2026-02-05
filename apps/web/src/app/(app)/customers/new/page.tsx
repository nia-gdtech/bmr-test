import { PageTitle } from "@/components/PageTitle";
import { createCustomerCounselingAction } from "./actions";
import { getLocale, t } from "@/lib/i18n";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { CounselingSheetForm } from "@/app/(app)/customers/_shared/CounselingSheetForm";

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
    where: { status: "active", roleLabel: { equals: "Trainer", mode: "insensitive" } },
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

      <CounselingSheetForm
        action={createCustomerCounselingAction}
        branches={branches}
        employees={employees}
        scopedBranchId={scopedBranchId}
        submitLabel="Simpan Counseling Sheet"
        cancelHref="/customers"
        values={{
          counselingDate: "",
          branchId: scopedBranchId ?? branches[0]?.id ?? "",
          trainerId: "",
          customerType: "trial",
          fullName: "",
          dateOfBirth: "",
          gender: "",
          phone: "",
          email: "",
          address: "",
          emergencyName: "",
          emergencyRelationship: "",
          emergencyPhone: "",
          heightCm: "",
          weightKg: "",
          job: "",
          smokingHabit: "",
          alcoholConsumption: "",
          sportsExperience: "",
          sportsExperienceYears: "",
          hadPersonalTraining: "",
          personalTrainingYears: "",
          medicalHistory: [],
          medicalHistoryOther: "",
          injuryHistory: [],
          injuryHistoryOther: "",
          programGoals: [],
          programGoalsOther: "",
          infoSource: [],
          infoSourceOther: "",
          attractions: [],
          attractionsOther: "",
          documentationConsent: "",
        }}
      />
    </div>
  );
}
