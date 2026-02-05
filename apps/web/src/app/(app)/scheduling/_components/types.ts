export type ScheduleParticipantRole = "MEMBER" | "TRAINER" | "NOTE" | "STAFF";

export type ScheduleParticipant = {
  id: string;
  role: ScheduleParticipantRole;
  name: string;
  customerId?: string | null;
  outcome?: string | null;
  rawText?: string | null;
  email?: string | null;
  staffDisplayName?: string | null;
  staffRole?: string | null;
};

export type BookingSlot = {
  id: string;
  recordType: "trial" | "member" | "session";
  branchId?: string | null;
  branchLabel?: string | null;
  branchCode?: string | null;
  trainerId?: string | null;
  roomId?: string | null;
  customerId?: string | null;
  whatsapp?: string | null;
  trialType?: "free" | "paid" | null;
  sessionKind?: "freeTrial" | "paidTrial" | "paidSession" | "groupSession" | null;
  age?: number | null;
  gender?: string | null;
  whyBooking?: string | null;
  slotDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime?: string | null; // HH:MM
  slotType?: string | null;
  slotStatus?: string | null;
  trainerName?: string | null;
  notes?: string | null;
  participants: ScheduleParticipant[];
  capacity?: number | null; // For group sessions
};

export type ScheduleManagerDay = {
  date: string; // YYYY-MM-DD
  slots: BookingSlot[];
};
