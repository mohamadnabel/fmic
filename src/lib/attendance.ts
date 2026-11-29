export const siteTypes = ["WAREHOUSE", "PROJECT_SITE", "OFFICE", "OTHER"] as const;
export const attendanceStates = [
  "Not Checked In", "On Time", "Late", "Currently Working", "Checked Out", "Early Departure", "Absent",
  "On Approved Leave", "Scheduled Day Off", "Missing Check-Out", "Pending Correction", "Location Verification Failed",
] as const;
export const dayMs = 86_400_000;
export const minuteMs = 60_000;
const riyadhOffset = 180 * minuteMs;

export type Site = {
  id: string; name: string; type: typeof siteTypes[number]; project: string; address: string;
  latitude: number; longitude: number; radius: number; supervisorId: string | null; supervisorName?: string | null;
  active: boolean; notes: string; days: number; startMinute: number; endMinute: number;
  breakMinutes: number; graceMinutes: number; employeeIds?: string[];
};
export type Visit = {
  id: string; employeeId: string; locationId: string; workDay: string; checkIn: string; checkOut: string | null;
  scheduledStart: string; scheduledEnd: string; breakMinutes: number; graceMinutes: number; corrected: boolean;
};
export type AttendanceRow = {
  employeeId: string; employeeCode: string; fullName: string; department: string; day: string;
  locationId: string; locationName: string; actualSite: string; supervisorId: string | null;
  scheduledStart: string; scheduledEnd: string; checkIn: string | null; checkOut: string | null;
  minutes: number; lateMinutes: number; overtimeMinutes: number; status: typeof attendanceStates[number];
  states: typeof attendanceStates[number][]; visits: Visit[]; verification: "GPS" | "Corrected" | "Failed" | "—";
};

export function riyadhDay(ms = Date.now()) {
  return new Date(ms + riyadhOffset).toISOString().slice(0, 10);
}
export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value))) return false;
  return new Date(value).toISOString().slice(0, 10) === value && value >= "2000-01-01" && value <= "2099-12-31";
}
export function addDays(day: string, count: number) {
  return new Date(Date.parse(day) + count * dayMs).toISOString().slice(0, 10);
}
export function shift(site: Pick<Site, "days" | "startMinute" | "endMinute">, day: string) {
  const midnight = Date.parse(day) - riyadhOffset;
  const scheduledStart = midnight + site.startMinute * minuteMs;
  const scheduledEnd = midnight + (site.endMinute + (site.endMinute <= site.startMinute ? 1440 : 0)) * minuteMs;
  return { scheduledStart, scheduledEnd, scheduled: Boolean(site.days & (1 << new Date(day).getUTCDay())) };
}
export function shiftDay(site: Site, now: number) {
  const today = riyadhDay(now);
  const yesterday = addDays(today, -1);
  const previous = shift(site, yesterday);
  return previous.scheduled && now < previous.scheduledEnd ? yesterday : today;
}
export function localTime(day: string, time: string) {
  if (!validDay(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  return new Date(`${day}T${time}:00+03:00`).toISOString();
}
export function minutesText(minutes: number) {
  return `${Math.floor(Math.max(0, minutes) / 60)}h ${Math.floor(Math.max(0, minutes) % 60)}m`;
}
export function distanceMeters(aLat: number, aLon: number, bLat: number, bLon: number) {
  const radians = Math.PI / 180;
  const sinLat = Math.sin((bLat - aLat) * radians / 2);
  const sinLon = Math.sin((bLon - aLon) * radians / 2);
  const h = sinLat ** 2 + Math.cos(aLat * radians) * Math.cos(bLat * radians) * sinLon ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
export function workedMinutes(visits: Visit[], now: number) {
  const ordered = [...visits].sort((a, b) => Date.parse(a.checkIn) - Date.parse(b.checkIn));
  let end = 0;
  const gross = ordered.reduce((sum, visit) => {
    const from = Date.parse(visit.checkIn);
    const to = Math.min(visit.checkOut ? Date.parse(visit.checkOut) : now, now);
    const duration = Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
    return sum + duration / minuteMs;
  }, 0);
  return Math.max(0, Math.floor(gross - (ordered[0]?.breakMinutes ?? 0)));
}

export const correctionReasons = ["Forgotten check-in", "Forgotten check-out", "GPS unavailable", "Incorrect location",
  "Emergency site assignment", "Other"] as const;

export type Correction = {
  id: string; employeeId: string; employeeCode: string; fullName: string; workDay: string; locationId: string; locationName: string;
  reason: string; status: "PENDING" | "APPROVED" | "REJECTED"; requestedIn: string | null; requestedOut: string | null;
  submittedAt: string; reviewedAt: string | null; reviewNotes: string | null; reviewer: string | null; requester: string;
  hasAttachment: number; sessionId: string | null;
};
