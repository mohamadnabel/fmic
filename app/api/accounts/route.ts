import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { leaders, roles, type AppRole } from "@/src/lib/access-policy";
import { accessDb, hashPassword, jsonBody, problem, requireRole, validPassword } from "@/src/lib/auth";

export async function GET(req: Request) {
  const auth = await requireRole(req, leaders);
  if (!auth.user) return auth.errorResponse;
  const [accounts] = await accessDb().query(`
    SELECT a.employeeId, a.role, a.enabled, a.mustChangePassword, e.isActive
    FROM AuthAccount a JOIN Employee e ON e.id = a.employeeId ORDER BY e.employeeCode`);
  const [assignments] = await accessDb().query("SELECT supervisorId, employeeId FROM AuthAssignment");
  return NextResponse.json({ accounts, assignments }, { headers: { "Cache-Control": "no-store" } });
}

async function save(req: Request, create: boolean) {
  const auth = await requireRole(req, leaders);
  if (!auth.user) return auth.errorResponse;
  const body = await jsonBody(req);
  const employeeId = body?.employeeId;
  const role = body?.role as AppRole;
  const enabled = body?.enabled;
  const password = body?.password;
  const assignmentIds = body?.assignmentIds ?? [];
  if (typeof employeeId !== "string" || !employeeId || employeeId.length > 191 ||
      !roles.includes(role) || typeof enabled !== "boolean" ||
      ((create || password !== undefined) && !validPassword(password)) ||
      !Array.isArray(assignmentIds) || assignmentIds.length > 1000 ||
      assignmentIds.some(id => typeof id !== "string" || !id || id.length > 191) ||
      (role !== "SUPERVISOR" && assignmentIds.length)) {
    return problem("Select a valid employee and role. Temporary passwords require at least 14 characters and at most 72 UTF-8 bytes.", 400);
  }
  if (employeeId === auth.user.id) return problem("Use your account settings to change your own password.", 403);

  const hash = validPassword(password) ? await hashPassword(password) : null;
  const db = await accessDb().getConnection();
  try {
    await db.beginTransaction();
    await db.query("SELECT id FROM AuthSetup WHERE id = 1 FOR UPDATE");
    const [[actor]] = await db.execute<(RowDataPacket & { role: AppRole })[]>(`
      SELECT a.role FROM AuthAccount a JOIN Employee e ON e.id = a.employeeId
      WHERE a.employeeId = ? AND a.enabled AND NOT a.mustChangePassword AND e.isActive FOR UPDATE`, [auth.user.id]);
    if (!actor || !leaders.includes(actor.role)) return problem("Permission denied", 403);

    const [[employee]] = await db.execute<RowDataPacket[]>(
      "SELECT id, isActive FROM Employee WHERE id = ? FOR UPDATE", [employeeId]);
    if (!employee || employee.id !== employeeId || (enabled && !employee.isActive)) {
      return problem("Select an active employee for an enabled account.", 400);
    }
    const [[existing]] = await db.execute<RowDataPacket[]>(
      "SELECT role, enabled FROM AuthAccount WHERE employeeId = ? FOR UPDATE", [employeeId]);
    if (create === Boolean(existing)) {
      return problem(create ? "This employee already has an account." : "Account not found.", create ? 409 : 404);
    }

    const ids = [...new Set<string>(assignmentIds)];
    if (ids.includes(employeeId)) return problem("A supervisor already has access to their own records.", 400);
    if (ids.length) {
      const [records] = await db.query<(RowDataPacket & { id: string })[]>(
        "SELECT id FROM Employee WHERE id IN (?)", [ids]);
      if (ids.some(id => !records.some(record => record.id === id))) {
        return problem("One or more assigned employees could not be found.", 400);
      }
    }

    if (create) {
      await db.execute("INSERT INTO AuthAccount (employeeId, role, enabled, passwordHash) VALUES (?, ?, ?, ?)",
        [employeeId, role, enabled, hash]);
    } else {
      await db.execute(`
        UPDATE AuthAccount SET role = ?, enabled = ?, passwordHash = COALESCE(?, passwordHash),
          mustChangePassword = IF(? IS NULL, mustChangePassword, TRUE), version = version + 1
        WHERE employeeId = ?`, [role, enabled, hash, hash, employeeId]);
      await db.execute("DELETE FROM AuthSession WHERE employeeId = ?", [employeeId]);
    }
    await db.execute("DELETE FROM AuthAssignment WHERE supervisorId = ?", [employeeId]);
    if (ids.length) {
      await db.query("INSERT INTO AuthAssignment (supervisorId, employeeId) VALUES ?",
        [ids.map(id => [employeeId, id])]);
    }
    await db.commit();
    return NextResponse.json({ ok: true }, { status: create ? 201 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Account update failed", (error as { code?: string }).code);
    return problem("Unable to save account", 500);
  } finally {
    try {
      await db.rollback();
    } finally {
      db.release();
    }
  }
}

export function POST(req: Request) { return save(req, true); }
export function PATCH(req: Request) { return save(req, false); }
