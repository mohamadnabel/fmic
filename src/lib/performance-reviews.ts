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
  rating: number | null;
  site: string;
  feedback: string;
  evaluation?: Evaluation;
}

const commonCriteria = [
  ["safety", "Safety", "Uses the required protective equipment and reports hazards to the supervisor."],
  ["attendance", "Attendance and punctuality", "Arrives on time and starts the assigned task as agreed."],
  ["productivity", "Productivity", "Completes the agreed quantity of work within the available time and resources."],
  ["teamwork", "Teamwork", "Coordinates with the crew and reports delays or obstacles to the supervisor."],
  ["tools", "Care of tools and materials", "Protects tools and materials and returns them to their designated places."],
] as const;

export const reviewTemplates = {
  technician: {
    title: "Technician Performance Evaluation",
    criteria: [...commonCriteria,
      ["checks", "Pre-installation checks", "Checks measurements against the drawings and verifies that the surface is ready for installation."],
      ["installation", "Cutting and installation", "Cuts to size, follows the specified installation direction and minimises waste."],
      ["finish", "Finish quality", "Checks joints and edges and corrects defects before handover."],
    ],
  },
  worker: {
    title: "Worker Performance Evaluation",
    criteria: [...commonCriteria,
      ["preparation", "Site preparation", "Sets out the tools and materials needed before work begins."],
      ["materials", "Material handling", "Moves rolls and panels carefully, protecting their edges and finished surfaces."],
      ["housekeeping", "Housekeeping", "Collects offcuts, separates reusable materials and keeps access routes clear."],
    ],
  },
} as const;

export const evaluationRatings = [
  "Needs major improvement", "Below expectations", "Meets expectations", "Exceeds expectations", "Outstanding",
];

export const followUpFields = {
  strength: "Strength demonstrated",
  improvement: "Area for improvement",
  action: "Agreed action",
  target: "Target outcome",
  employeeComments: "Employee comments",
  owner: "Follow-up owner",
  reviewDate: "Review date",
} as const;

export type ReviewTemplate = keyof typeof reviewTemplates;
export type Observation = { score: number | null; example: string };
type FollowUp = Record<keyof typeof followUpFields, string>;

export interface Evaluation {
  template: ReviewTemplate;
  criteria: Record<string, Observation>;
  followUp: FollowUp;
  jobTitle: string;
  evaluationDate: string;
  acknowledgedAt?: string;
}

export function isReviewTemplate(value: unknown): value is ReviewTemplate {
  return typeof value === "string" && Object.hasOwn(reviewTemplates, value);
}

export function isReviewDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-07") return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function evaluationScore(criteria: Record<string, Observation>) {
  const numbers = Object.values(criteria).flatMap(({ score }) => score === null ? [] : [score]);
  const total = numbers.reduce((sum, score) => sum + score, 0);
  return { total, count: numbers.length, average: numbers.length ? total / numbers.length : null };
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function parseEvaluation(value: unknown) {
  const details = record(value);
  if (!details || !isReviewTemplate(details.template)) return null;
  const { template } = details;
  const observations = record(details.criteria);
  const follow = record(details.followUp);
  if (!observations || !follow) return null;

  const criteria: Record<string, Observation> = {};
  for (const [id] of reviewTemplates[template].criteria) {
    const observation = record(observations[id]);
    const score = observation?.score;
    const example = observation?.example;
    if ((!Number.isInteger(score) || Number(score) < 1 || Number(score) > 5) && score !== null) return null;
    if (typeof example !== "string" || example.length > 500) return null;
    criteria[id] = { score: score as number | null, example: example.trim() };
  }
  const followUp = {} as FollowUp;
  for (const key of Object.keys(followUpFields) as (keyof FollowUp)[]) {
    const text = follow[key];
    if (typeof text !== "string" || text.length > 1000 || (key === "reviewDate" && text !== "" && !isReviewDate(text))) return null;
    followUp[key] = text.trim();
  }
  return { template, criteria, followUp };
}
