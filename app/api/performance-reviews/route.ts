import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { leaders } from "@/src/lib/access-policy";
import { accessDb, jsonBody, problem, requireRole } from "@/src/lib/auth";
import { isReviewCadence, riyadhToday, type PerformanceReview } from "@/src/lib/performance-reviews";

const pageSize = 24;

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
    return NextResponse.json({ reviews: rows.slice(0, pageSize), hasMore: rows.length > pageSize });
  } catch (error) {
    return reviewError(error);
  }
}

export async function POST(req: Request) {
  const auth = await requireRole(req, ["SUPERVISOR"]);
  if (!auth.user) return auth.errorResponse;
  const { employeeId, cadence, periodEnd, rating, feedback, site } = await jsonBody(req) ?? {};
  const date = typeof periodEnd === "string" ? new Date(periodEnd + "T00:00:00Z") : null;
  if (typeof employeeId !== "string" || !employeeId || employeeId.length > 191 || employeeId === auth.user.id ||
      !isReviewCadence(cadence) || typeof periodEnd !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd) ||
      !date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== periodEnd ||
      periodEnd < "1900-01-07" || periodEnd > riyadhToday() ||
      typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5 ||
      typeof feedback !== "string" || !feedback.trim() || feedback.length > 4000 ||
      typeof site !== "string" || site.length > 191) {
    return problem("Choose an assigned employee, a valid review period ending today or earlier, and a rating. Feedback is required.", 400);
  }

  try {
    const id = randomUUID();
    const [result] = await accessDb().execute<ResultSetHeader>(`
      INSERT INTO PerformanceReview (id, employeeId, supervisorId, cadence, periodEnd, rating, site, feedback)
      SELECT ?, employee.id, supervisor.id, ?, ?, ?, ?, ?
      FROM AuthAssignment a
      JOIN Employee employee ON employee.id = a.employeeId AND employee.isActive = TRUE
      JOIN Employee supervisor ON supervisor.id = a.supervisorId AND supervisor.isActive = TRUE
      JOIN AuthAccount account ON account.employeeId = supervisor.id
        AND account.role = 'SUPERVISOR' AND account.enabled = TRUE AND account.mustChangePassword = FALSE
      WHERE a.supervisorId = ? AND a.employeeId = ? AND employee.id <> supervisor.id`,
    [id, cadence, periodEnd, rating, site.trim(), feedback.trim(), auth.user.id, employeeId]);
    if (result.affectedRows !== 1) return problem("You can only review active employees assigned to you.", 403);
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    return reviewError(error);
  }
}
