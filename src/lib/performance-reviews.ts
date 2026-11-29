export const reviewCadences = {
  THREE_DAY: { label: "Three-day review", days: 3 },
  WEEKLY: { label: "Weekly review", days: 7 },
} as const;

export type ReviewCadence = keyof typeof reviewCadences;

export function isReviewCadence(value: unknown): value is ReviewCadence {
  return typeof value === "string" && Object.hasOwn(reviewCadences, value);
}

export const reviewRatings = [
  "Needs significant improvement", "Needs improvement", "Meets expectations", "Exceeds expectations", "Outstanding",
];

export function riyadhToday() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
}

export function periodStart(end: string, cadence: ReviewCadence) {
  const date = new Date(end + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - (reviewCadences[cadence].days - 1));
  return date.toISOString().slice(0, 10);
}

export interface PerformanceReview {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  supervisorName: string;
  cadence: ReviewCadence;
  periodEnd: string;
  rating: number;
  site: string;
  feedback: string;
}
