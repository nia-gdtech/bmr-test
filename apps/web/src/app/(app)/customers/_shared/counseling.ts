export type CounselingPayload = {
  submittedAt?: string | null;
  personalInfo?: {
    date?: string | null;
    fullName?: string | null;
    dateOfBirth?: string | null;
    gender?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
  };
  emergencyContact?: {
    name?: string | null;
    phone?: string | null;
    relationship?: string | null;
  };
  lifestyle?: {
    dailyHabitDescription?: string | null;
    heightCm?: number | null;
    weightKg?: number | null;
    smokingHabit?: string | null;
    alcoholConsumption?: string | null;
    job?: string | null;
    sportsExperience?: string | null;
    personalTrainingExperience?: string | null;
  };
};

export function coerceCounselingPayload(value: unknown): CounselingPayload {
  if (!value || typeof value !== "object") return {};
  return value as CounselingPayload;
}

export function isoDateToInput(
  value: string | Date | null | undefined,
): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  // YYYY-MM-DD
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
