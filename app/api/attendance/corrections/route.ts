import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { accessDb, jsonBody, problem, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import { addDays, correctionReasons, riyadhDay, shift, validDay, type Site, type Visit } from "@/src/lib/attendance";
import { attendanceError, audit, dbTime, iso, manages, reportFilters, scope, sessionColumns, siteColumns,
  siteJoins, transaction } from "@/src/lib/attendance-server";

const validId = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
const timestamp = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms <= Date.now() && new Date(ms).toISOString() === value;
};

function readAttachment(value: unknown) {
  if (value == null || value === "") return { type: null, bytes: null };
  if (typeof value !== "string" || value.length > 2_800_000) return null;
  const match = /^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > 2_000_000) return null;
  const header = match[1] === "application/pdf" ? "255044462d" : match[1] === "image/png" ? "89504e470d0a1a0a" : "ffd8ff";
  return bytes.toString("hex", 0, header.length / 2) === header ? { type: match[1], bytes } : null;
}

export async function GET(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  const params = new URL(req.url).searchParams;
  const filters = reportFilters(params);
  const page = Number(params.get("page") ?? 1);
  if (!filters || !Number.isSafeInteger(page) || page < 1) return problem("Choose a valid attendance report range.", 400);
  try {
    const access = scope(auth.user, "c.employeeId");
    const [rows] = await accessDb().execute<RowDataPacket[]>(`
      SELECT c.id,c.employeeId,c.locationId,c.sessionId, DATE_FORMAT(c.workDay,'%Y-%m-%d') workDay,
        c.reason,c.status,${iso("c.requestedIn")} requestedIn,${iso("c.requestedOut")} requestedOut,
        ${iso("c.submittedAt")} submittedAt,${iso("c.reviewedAt")} reviewedAt,c.reviewNotes,
        c.attachment IS NOT NULL hasAttachment,e.fullName,e.employeeCode,l.name locationName,
        reviewer.fullName reviewer,requester.fullName requester
      FROM AttendanceCorrection c JOIN Employee e ON e.id=c.employeeId JOIN AttendanceLocation l ON l.id=c.locationId
      JOIN Employee requester ON requester.id=c.requesterId LEFT JOIN Employee reviewer ON reviewer.id=c.reviewerId
      WHERE ${access.sql} AND c.workDay BETWEEN ? AND ? AND (?='' OR c.employeeId=?) AND (?='' OR c.locationId=?)
      ORDER BY c.status='PENDING' DESC,c.submittedAt DESC,c.id LIMIT 21 OFFSET ?`,
    [...access.values, filters.from, filters.to, filters.employeeId, filters.employeeId, filters.locationId, filters.locationId, (page-1)*20]);
    const [locations] = await accessDb().query<RowDataPacket[]>("SELECT id,name FROM AttendanceLocation WHERE active ORDER BY name");
    return NextResponse.json({ corrections: rows.slice(0,20), hasMore: rows.length > 20, locations });
  } catch (error) { return attendanceError(error); }
}

export async function POST(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  const user = auth.user;
  const body = await jsonBody(req);
  if (!body) return problem("Enter correction request details.", 400);
  const { workDay, locationId, sessionId, requestedIn, requestedOut, category, reason } = body;
  const employeeId = body.employeeId ?? user.id;
  const attachment = readAttachment(body.attachment);
  if (typeof employeeId !== "string" || !employeeId || employeeId.length > 191 || !validId(locationId) ||
      (sessionId != null && !validId(sessionId)) || !validDay(workDay) || workDay > riyadhDay() ||
      (requestedIn != null && !timestamp(requestedIn)) || (requestedOut != null && !timestamp(requestedOut)) ||
      (requestedIn == null && requestedOut == null) || !correctionReasons.some(value => value === category) ||
      typeof reason !== "string" || !reason.trim() || reason.length > 1400 || !attachment) {
    return problem("Enter a valid date, requested time and reason. Attachments must be PDF, JPEG or PNG up to 2 MB.", 400);
  }
  const proposed = [requestedIn, requestedOut].filter((value): value is string => typeof value === "string");
  if (proposed.some(value => riyadhDay(Date.parse(value)) < workDay || riyadhDay(Date.parse(value)) > addDays(workDay,1)) ||
      (typeof requestedIn === "string" && typeof requestedOut === "string" && requestedIn >= requestedOut)) {
    return problem("Correction times must be ordered and match the work day or the next day for an overnight shift.", 400);
  }

  try {
    return await transaction(async db => {
      if (employeeId !== user.id && !manages(user)) {
        if (user.role !== "SUPERVISOR") return problem("Permission denied", 403);
        const [[assigned]] = await db.execute<RowDataPacket[]>(
          "SELECT employeeId FROM AuthAssignment WHERE supervisorId=? AND employeeId=? FOR SHARE", [user.id, employeeId]);
        if (!assigned) return problem("Permission denied", 403);
      }
      const [[employee]] = await db.execute<RowDataPacket[]>("SELECT id FROM Employee WHERE id=? FOR UPDATE", [employeeId]);
      if (!employee) return problem("Employee not found", 404);
      const [[site]] = await db.execute<RowDataPacket[]>("SELECT id,active FROM AttendanceLocation WHERE id=?", [locationId]);
      if (!site || (!site.active && !sessionId && !manages(user))) return problem("Work location not found.", 404);
      if (sessionId) {
        const [[session]] = await db.execute<RowDataPacket[]>(
          "SELECT id FROM AttendanceSession WHERE id=? AND employeeId=? AND workDay=?", [sessionId, employeeId, workDay]);
        if (!session) return problem("Attendance session not found for this employee and day.", 404);
      }
      const [[pending]] = await db.execute<RowDataPacket[]>(
        "SELECT id FROM AttendanceCorrection WHERE employeeId=? AND workDay=? AND sessionId <=> ? AND status='PENDING' LIMIT 1",
        [employeeId, workDay, (sessionId ?? null) as string | null]);
      if (pending) return problem("A correction for this session is already pending.", 409);

      const id = randomUUID();
      await db.execute(`INSERT INTO AttendanceCorrection
        (id,employeeId,requesterId,locationId,sessionId,workDay,requestedIn,requestedOut,reason,attachment,attachmentType,submittedAt)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [id, employeeId, user.id, locationId, (sessionId ?? null) as string | null, workDay,
        typeof requestedIn === "string" ? dbTime(requestedIn) : null, typeof requestedOut === "string" ? dbTime(requestedOut) : null,
        `${category}: ${reason.trim()}`, attachment.bytes, attachment.type]);
      await audit(db, user, "CORRECTION_REQUESTED", id, { locationId, sessionId: sessionId ?? null, workDay }, employeeId);
      return NextResponse.json({id}, {status:201});
    });
  } catch (error) { return attendanceError(error); }
}

export async function PATCH(req: Request) {
  const auth = await requireRole(req, leaders);
  if (!auth.user) return auth.errorResponse;
  const user = auth.user;
  const { id, decision, notes } = await jsonBody(req) ?? {};
  if (!validId(id) || (decision !== "APPROVED" && decision !== "REJECTED") ||
    typeof notes !== "string" || !notes.trim() || notes.length > 1500) return problem("A decision and review reason are required.", 400);
  try {
    return await transaction(async db => {
      const [[ref]] = await db.execute<RowDataPacket[]>("SELECT employeeId FROM AttendanceCorrection WHERE id=?", [id]);
      if (!ref) return problem("Correction request not found.", 404);
      await db.execute("SELECT id FROM Employee WHERE id=? FOR UPDATE", [ref.employeeId]);
      const [[correction]] = await db.execute<RowDataPacket[]>(`SELECT employeeId,locationId,sessionId,status,
        DATE_FORMAT(workDay,'%Y-%m-%d') workDay,${iso("requestedIn")} requestedIn,${iso("requestedOut")} requestedOut
        FROM AttendanceCorrection WHERE id=? FOR UPDATE`, [id]);
      if (correction.status !== "PENDING") return problem("This correction already has a decision.", 409);

      let change: unknown = null;
      if (decision === "APPROVED") {
        const [[before]] = correction.sessionId ? await db.execute<(RowDataPacket & Visit)[]>(`
          SELECT ${sessionColumns} FROM AttendanceSession v WHERE v.id=? AND v.employeeId=? FOR UPDATE`,
        [correction.sessionId, correction.employeeId]) : [[]];
        if (correction.sessionId && !before) return problem("Attendance session not found for this employee and day.", 404);
        const [[site]] = await db.execute<(RowDataPacket & Site)[]>(`SELECT ${siteColumns} ${siteJoins} WHERE l.id=?`, [correction.locationId]);
        const checkIn = (correction.requestedIn ?? before?.checkIn) as string | undefined;
        const checkOut = (correction.requestedOut ?? before?.checkOut ?? null) as string | null;
        if (!site || !checkIn || (checkOut && (Date.parse(checkIn) >= Date.parse(checkOut) ||
            Date.parse(checkOut) - Date.parse(checkIn) > 36 * 3600_000))) {
          return problem("A valid arrival and ordered times are required to approve this correction.", 400);
        }
        const visitId = before?.id ?? randomUUID();
        const [[overlap]] = await db.execute<RowDataPacket[]>(`SELECT id FROM AttendanceSession
          WHERE employeeId=? AND id<>? AND (? IS NULL OR checkIn < ?) AND (checkOut IS NULL OR checkOut > ?) LIMIT 1`,
        [correction.employeeId, visitId, checkOut ? dbTime(checkOut) : null, checkOut ? dbTime(checkOut) : null, dbTime(checkIn)]);
        if (overlap) return problem("The corrected times overlap another attendance session.", 409);

        const scheduled = shift(site, correction.workDay);
        const useSnapshot = before?.locationId === site.id;
        const fields = [site.id, dbTime(checkIn), checkOut ? dbTime(checkOut) : null,
          useSnapshot ? dbTime(before.scheduledStart) : dbTime(scheduled.scheduledStart),
          useSnapshot ? dbTime(before.scheduledEnd) : dbTime(scheduled.scheduledEnd),
          useSnapshot ? before.breakMinutes : site.breakMinutes, useSnapshot ? before.graceMinutes : site.graceMinutes];
        if (before) await db.execute(`UPDATE AttendanceSession SET locationId=?,checkIn=?,checkOut=?,scheduledStart=?,
          scheduledEnd=?,breakMinutes=?,graceMinutes=?,corrected=TRUE WHERE id=?`, [...fields, visitId]);
        else await db.execute(`INSERT INTO AttendanceSession (id,employeeId,workDay,locationId,checkIn,checkOut,
          scheduledStart,scheduledEnd,breakMinutes,graceMinutes,corrected) VALUES (?,?,?,?,?,?,?,?,?,?,TRUE)`,
        [visitId, correction.employeeId, correction.workDay, ...fields]);
        await db.execute(`INSERT INTO AttendanceEvent (id,employeeId,locationId,sessionId,kind,reason,recordedAt)
          VALUES (?,?,?,?,'CORRECTED','Approved correction',UTC_TIMESTAMP(3))`, [randomUUID(), correction.employeeId, site.id, visitId]);
        await db.execute("UPDATE AttendanceCorrection SET sessionId=? WHERE id=?", [visitId, id]);
        change = { before: before ?? null, after: { id: visitId, checkIn, checkOut, locationId: site.id,
          scheduledStart: fields[3], scheduledEnd: fields[4], breakMinutes: fields[5], graceMinutes: fields[6] } };
      }
      await db.execute(`UPDATE AttendanceCorrection SET status=?,reviewerId=?,reviewedAt=UTC_TIMESTAMP(3),reviewNotes=? WHERE id=?`,
        [decision, user.id, notes.trim(), id]);
      await audit(db, user, "CORRECTION_" + decision, id, { notes: notes.trim(), change }, correction.employeeId);
      return NextResponse.json({ok:true});
    });
  } catch (error) { return attendanceError(error); }
}
