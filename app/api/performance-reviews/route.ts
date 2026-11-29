import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { leaders } from "@/src/lib/access-policy";
import { accessDb, jsonBody, problem, requireRole } from "@/src/lib/auth";
import { evaluationScore, isReviewCadence, isReviewDate, parseEvaluation, riyadhToday, type Evaluation, type PerformanceReview } from "@/src/lib/performance-reviews";

const pageSize = 24;
// The versioned envelope fits the existing TEXT field and leaves earlier plain-text reviews readable.
const evaluationPrefix = "FMIC-EVALUATION-V1\n";

function readEvaluation(feedback: string): Evaluation | undefined {
  if (!feedback.startsWith(evaluationPrefix)) return;
  try {
    const data = JSON.parse(feedback.slice(evaluationPrefix.length));
    const evaluation = parseEvaluation(data);
    if (evaluation && typeof data.jobTitle === "string" && isReviewDate(data.evaluationDate)) {
      return { ...evaluation, jobTitle: data.jobTitle, evaluationDate: data.evaluationDate,
        acknowledgedAt: typeof data.acknowledgedAt === "string" ? data.acknowledgedAt : undefined };
    }
  } catch {
    return;
  }
}

function reviewError(error: unknown) {
  const code = (error as { code?: string })?.code;
  if (code === "ER_NO_SUCH_TABLE") return problem("Performance reviews are unavailable until the database migration is applied.", 503);
  if (code === "ER_DUP_ENTRY") return problem("You already submitted this review for the selected period.", 409);
  console.error("Performance review operation failed", code);
  return problem("The performance review could not be processed.", 500);
}

export async function GET(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;

  const params = new URL(req.url).searchParams;
  if (params.get("team") === "1") {
    if (auth.user.role !== "SUPERVISOR") return problem("Permission denied", 403);
    const cadence = params.get("cadence");
    const end = params.get("periodEnd");
    if (!isReviewCadence(cadence) || !isReviewDate(end) || end > riyadhToday()) return problem("Invalid review filters.", 400);
    try {
      const [rows] = await accessDb().execute<(RowDataPacket & { employeeId: string; closed: number })[]>(`
        SELECT a.employeeId, (r.id IS NOT NULL) AS closed
        FROM AuthAssignment a
        JOIN Employee e ON e.id = a.employeeId AND e.isActive = TRUE
        LEFT JOIN PerformanceReview r ON r.employeeId = a.employeeId AND r.supervisorId = a.supervisorId
          AND r.cadence = ? AND r.periodEnd = ?
        WHERE a.supervisorId = ? AND a.employeeId <> a.supervisorId`,
      [cadence, end, auth.user.id]);
      return NextResponse.json({ team: rows.map(row => ({ employeeId: row.employeeId, closed: Boolean(row.closed) })) });
    } catch (error) {
      return reviewError(error);
    }
  }

  const page = Number(params.get("page") ?? 1);
  const cadence = params.get("cadence");
  const employeeId = params.get("employeeId");
  if (!Number.isInteger(page) || page < 1 || page > 10000 || (cadence && !isReviewCadence(cadence)) || (employeeId && employeeId.length > 191)) {
    return problem("Invalid review filters.", 400);
  }

  const { user } = auth;
  const conditions: string[] = [];
  const values: (string | number)[] = [];
  if (user.role === "SUPERVISOR") {
    conditions.push(`(r.employeeId = ? OR (r.supervisorId = ? AND EXISTS (
      SELECT 1 FROM AuthAssignment a WHERE a.supervisorId = ? AND a.employeeId = r.employeeId
    )))`);
    values.push(user.id, user.id, user.id);
  } else if (!leaders.includes(user.role)) {
    conditions.push("r.employeeId = ?");
    values.push(user.id);
  }
  if (cadence) {
    conditions.push("r.cadence = ?");
    values.push(cadence);
  }
  if (employeeId) {
    conditions.push("r.employeeId = ?");
    values.push(employeeId);
  }
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  try {
    const [rows] = await accessDb().execute<(RowDataPacket & PerformanceReview)[]>(`
      SELECT r.id, r.employeeId, employee.fullName AS employeeName, employee.employeeCode,
        supervisor.fullName AS supervisorName, r.cadence, DATE_FORMAT(r.periodEnd, '%Y-%m-%d') AS periodEnd,
        r.rating, r.site, r.feedback
      FROM PerformanceReview r
      JOIN Employee employee ON employee.id = r.employeeId
      JOIN Employee supervisor ON supervisor.id = r.supervisorId
      ${where}
      ORDER BY r.periodEnd DESC, r.createdAt DESC, r.id DESC
      LIMIT ? OFFSET ?`, [...values, pageSize + 1, (page - 1) * pageSize]);
    const reviews = rows.slice(0, pageSize).map(row => {
      const evaluation = readEvaluation(row.feedback);
      return evaluation ? { ...row, rating: evaluationScore(evaluation.criteria).average, feedback: "", evaluation } : row;
    });
    return NextResponse.json({ reviews, hasMore: rows.length > pageSize });
  } catch (error) {
    return reviewError(error);
  }
}

export async function POST(req: Request) {
  const auth = await requireRole(req, ["SUPERVISOR"]);
  if (!auth.user) return auth.errorResponse;
  const { employeeId, cadence, periodEnd, site, evaluation: supplied } = await jsonBody(req) ?? {};
  if (typeof employeeId !== "string" || !employeeId || employeeId.length > 191 || employeeId === auth.user.id ||
      !isReviewCadence(cadence) || !isReviewDate(periodEnd) || periodEnd > riyadhToday() ||
      typeof site !== "string" || !site.trim() || site.length > 191) {
    return problem("Choose an assigned employee, a valid review period, and a project or site.", 400);
  }
  const evaluation = parseEvaluation(supplied);
  if (!evaluation) return problem("Complete each criterion with a score or Not observed.", 400);
  const { average } = evaluationScore(evaluation.criteria);
  if (evaluation.followUp.reviewDate && evaluation.followUp.reviewDate < periodEnd) {
    return problem("The follow-up date must be on or after the period end.", 400);
  }
  const details = JSON.stringify({ ...evaluation, evaluationDate: riyadhToday() });
  if (Buffer.byteLength(details) > 60_000) return problem("The evaluation is too long.", 400);

  try {
    const id = randomUUID();
    // The old column is required; the public rating for evaluations is calculated from the observations.
    const [result] = await accessDb().execute<ResultSetHeader>(`
      INSERT INTO PerformanceReview (id, employeeId, supervisorId, cadence, periodEnd, rating, site, feedback)
      SELECT ?, employee.id, supervisor.id, ?, ?, ?, ?, CONCAT(?, JSON_SET(?, '$.jobTitle', employee.jobTitle))
      FROM AuthAssignment a
      JOIN Employee employee ON employee.id = a.employeeId AND employee.isActive = TRUE
      JOIN Employee supervisor ON supervisor.id = a.supervisorId AND supervisor.isActive = TRUE
      JOIN AuthAccount account ON account.employeeId = supervisor.id
        AND account.role = 'SUPERVISOR' AND account.enabled = TRUE AND account.mustChangePassword = FALSE
      WHERE a.supervisorId = ? AND a.employeeId = ? AND employee.id <> supervisor.id`,
    [id, cadence, periodEnd, Math.round(average ?? 1), site.trim(), evaluationPrefix, details, auth.user.id, employeeId]);
    if (result.affectedRows !== 1) return problem("You can only review active employees assigned to you.", 403);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    return reviewError(error);
  }
}


export async function PATCH(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  const body = await jsonBody(req);
  const id = body?.id;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return problem("Invalid review.", 400);

  try {
    const [rows] = await accessDb().execute<(RowDataPacket & { feedback: string })[]>(
      "SELECT feedback FROM PerformanceReview WHERE id = ? AND employeeId = ?", [id, auth.user.id],
    );
    const review = rows[0];
    if (!review) return problem("Review not found.", 404);
    const evaluation = readEvaluation(review.feedback);
    if (!evaluation) return problem("This review does not support acknowledgment.", 409);
    if (evaluation.acknowledgedAt) return NextResponse.json({ ok: true });

    evaluation.acknowledgedAt = new Date().toISOString();
    await accessDb().execute(
      "UPDATE PerformanceReview SET feedback = ? WHERE id = ? AND employeeId = ? AND BINARY feedback = ?",
      [evaluationPrefix + JSON.stringify(evaluation), id, auth.user.id, review.feedback],
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return reviewError(error);
  }
}
