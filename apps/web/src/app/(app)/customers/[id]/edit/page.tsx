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
import { CounselingSheetForm } from "@/app/(app)/customers/_shared/CounselingSheetForm";

export default async function EditCustomerCounselingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const scopedBranchId = role === "cs" ? await getBranchId() : null;
  const { id } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const prefillCounselingDate =
    typeof sp.counselingDate === "string" && sp.counselingDate.trim()
      ? sp.counselingDate
      : null;
  const prefillBranchId =
    typeof sp.branchId === "string" && sp.branchId.trim() ? sp.branchId : null;
  const prefillTrainerId =
    typeof sp.trainerId === "string" && sp.trainerId.trim() ? sp.trainerId : null;
  const prefillCustomerType =
    sp.customerType === "trial" || sp.customerType === "member"
      ? sp.customerType
      : null;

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

  const employees = await prisma.employee.findMany({
    where: { status: "active", roleLabel: { equals: "Trainer", mode: "insensitive" } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: 200,
  });

  if (!customer) {
    return (
      <div>
        <PageTitle title="Edit Member" description="Not found." />
        <Link href="/customers" className="soft-button">
          Back to Members
        </Link>
      </div>
    );
  }

  const payload = coerceCounselingPayload(customer.counseling?.payload);

  const counselingDate = prefillCounselingDate ?? payload.personalInfo?.date ?? "";
  const emergencyName = payload.emergencyContact?.name ?? "";
  const emergencyPhone = payload.emergencyContact?.phone ?? "";
  const emergencyRelationship = payload.emergencyContact?.relationship ?? "";

  const heightCm =
    typeof payload.lifestyle?.heightCm === "number"
      ? String(payload.lifestyle.heightCm)
      : "";
  const weightKg =
    typeof payload.lifestyle?.weightKg === "number"
      ? String(payload.lifestyle.weightKg)
      : "";
  const smokingHabit = payload.lifestyle?.smokingHabit ?? "";
  const alcoholConsumption = payload.lifestyle?.alcoholConsumption ?? "";
  const job = payload.lifestyle?.job ?? "";

  const sportsExperience = payload.lifestyle?.sportsExperience ?? "";
  const sportsExperienceYears =
    typeof payload.lifestyle?.sportsExperienceYears === "number"
      ? String(payload.lifestyle.sportsExperienceYears)
      : "";
  const hadPersonalTraining = payload.lifestyle?.hadPersonalTraining ?? "";
  const personalTrainingYears =
    typeof payload.lifestyle?.personalTrainingYears === "number"
      ? String(payload.lifestyle.personalTrainingYears)
      : "";

  const trainerId = prefillTrainerId ?? payload.session?.trainerId ?? "";
  const customerType =
    prefillCustomerType ??
    ((payload.session?.customerType === "member" || payload.session?.customerType === "trial"
      ? payload.session.customerType
      : "") ?? "");

  const medicalHistory = Array.isArray(payload.medicalHistory?.conditions)
    ? payload.medicalHistory?.conditions ?? []
    : [];
  const medicalHistoryOther = payload.medicalHistory?.other ?? "";

  const injuryHistory = Array.isArray(payload.injuryHistory?.conditions)
    ? payload.injuryHistory?.conditions ?? []
    : [];
  const injuryHistoryOther = payload.injuryHistory?.other ?? "";

  const programGoals = Array.isArray(payload.programGoals?.goals)
    ? payload.programGoals?.goals ?? []
    : [];
  const programGoalsOther = payload.programGoals?.other ?? "";

  const infoSource = Array.isArray(payload.infoSource?.sources)
    ? payload.infoSource?.sources ?? []
    : [];
  const infoSourceOther = payload.infoSource?.other ?? "";

  const attractions = Array.isArray(payload.attractions?.items)
    ? payload.attractions?.items ?? []
    : [];
  const attractionsOther = payload.attractions?.other ?? "";

  const documentationConsent =
    payload.documentationConsent === "yes" || payload.documentationConsent === "no"
      ? payload.documentationConsent
      : "";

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

      <CounselingSheetForm
        action={updateCustomerCounselingAction.bind(null, id)}
        branches={branches}
        employees={employees}
        scopedBranchId={scopedBranchId}
        submitLabel="Simpan Counseling Sheet"
        cancelHref={`/customers/${id}`}
        values={{
          counselingDate,
          branchId: scopedBranchId ?? prefillBranchId ?? customer.branchId ?? "",
          trainerId,
          customerType: customerType as never,
          fullName: customer.fullName,
          dateOfBirth: customer.dateOfBirth ? isoDateToInput(customer.dateOfBirth) : "",
          gender: (customer.gender === "male" || customer.gender === "female" ? customer.gender : "") as never,
          phone: customer.phone ?? "",
          email: customer.email ?? "",
          address: customer.address ?? "",
          emergencyName,
          emergencyRelationship,
          emergencyPhone,
          heightCm,
          weightKg,
          job,
          smokingHabit,
          alcoholConsumption,
          sportsExperience,
          sportsExperienceYears,
          hadPersonalTraining,
          personalTrainingYears,
          medicalHistory,
          medicalHistoryOther,
          injuryHistory,
          injuryHistoryOther,
          programGoals,
          programGoalsOther,
          infoSource,
          infoSourceOther,
          attractions,
          attractionsOther,
          documentationConsent: documentationConsent as never,
        }}
      />
    </div>
  );
}
