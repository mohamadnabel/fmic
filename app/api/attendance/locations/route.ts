import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { accessDb, jsonBody, problem, requireRole } from "@/src/lib/auth";
import { leaders } from "@/src/lib/access-policy";
import { siteTypes } from "@/src/lib/attendance";
import { attendanceError, audit, defaultRadius, maxAccuracy, scope, siteColumns, siteJoins, sitesFor, transaction } from "@/src/lib/attendance-server";

export async function GET(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  try {
    const params = new URL(req.url).searchParams;
    const employeeId = params.get("employeeId");
    if (employeeId) {
      if (employeeId.length > 191) return problem("Employee not found", 404);
      const visible = scope(auth.user, "e.id");
      const [sites] = await accessDb().execute<RowDataPacket[]>(`SELECT ${siteColumns} ${siteJoins}
        JOIN AttendanceAssignment a ON a.locationId=l.id JOIN Employee e ON e.id=a.employeeId
        WHERE e.id=? AND ${visible.sql} AND l.active ORDER BY l.name`, [employeeId, ...visible.values]);
      return NextResponse.json({ sites });
    }
    return NextResponse.json({ sites: await sitesFor(auth.user, params.get("personal") === "1"),
      defaultRadius: defaultRadius(), maxAccuracy: maxAccuracy() });
  } catch (error) { return attendanceError(error); }
}

export async function POST(req: Request) {
  const auth = await requireRole(req, leaders);
  if (!auth.user) return auth.errorResponse;
  const user = auth.user;
  const body = await jsonBody(req);
  if (!body) return problem("Enter work location details.", 400);
  const { id, type, latitude, longitude, active, supervisorId, days, startMinute, endMinute, breakMinutes, graceMinutes } = body;
  const employeeIds = body.employeeIds;
  const radius = body.radius ?? defaultRadius();
  const { name, project, address, notes } = body;
  const bounded = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  const integer = (v: unknown, min: number, max: number) => Number.isInteger(v) && bounded(v, min, max);
  const shiftMinutes = (Number(endMinute) - Number(startMinute) + 1440) % 1440;
  if ((id !== undefined && (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id))) ||
    typeof name !== "string" || !name.trim() || name.length > 191 || !siteTypes.some(k => k === type) ||
    typeof project !== "string" || project.length > 191 || typeof address !== "string" || !address.trim() || address.length > 500 ||
    typeof notes !== "string" || notes.length > 1000 || !bounded(latitude, -90, 90) || !bounded(longitude, -180, 180) ||
    !integer(radius, 10, 5000) || typeof active !== "boolean" || (supervisorId !== null && (typeof supervisorId !== "string" || supervisorId.length > 191)) ||
    (employeeIds !== undefined && (!Array.isArray(employeeIds) || employeeIds.length > 1000 ||
      employeeIds.some(v => typeof v !== "string" || !v || v.length > 191))) ||
    !integer(days, 1, 127) || !integer(startMinute, 0, 1439) || !integer(endMinute, 0, 1439) || !shiftMinutes ||
    !integer(breakMinutes, 0, shiftMinutes - 1) || !integer(graceMinutes, 0, shiftMinutes - 1)) {
    return problem("Check the location, geofence, assignments and shift fields.", 400);
  }
  const siteId = typeof id === "string" ? id : randomUUID();

  try {
    return await transaction(async db => {
      const [[before]] = await db.execute<RowDataPacket[]>(`SELECT name, type, project, address, latitude, longitude,
        radius, supervisorId, active, notes FROM AttendanceLocation WHERE id=? FOR UPDATE`, [siteId]);
      if (id && !before) return problem("Work location not found.", 404);
      if (supervisorId && before?.supervisorId !== supervisorId) {
        const [[supervisor]] = await db.execute<RowDataPacket[]>(`SELECT e.id FROM Employee e JOIN AuthAccount a ON e.id=a.employeeId
          WHERE e.id=? AND e.isActive AND a.role='SUPERVISOR' AND a.enabled`, [supervisorId]);
        if (!supervisor) return problem("Choose an active supervisor account.", 400);
      }
      const [prior] = await db.execute<RowDataPacket[]>("SELECT employeeId FROM AttendanceAssignment WHERE locationId=?", [siteId]);
      const [[oldSchedule]] = await db.execute<RowDataPacket[]>("SELECT * FROM AttendanceSchedule WHERE locationId=?", [siteId]);
      const assignedBefore = new Set(prior.map(row => String(row.employeeId)));
      const ids = employeeIds === undefined ? [...assignedBefore] : [...new Set<string>(employeeIds)];
      const added = ids.filter(employeeId => !assignedBefore.has(employeeId));
      if (added.length) {
        const [employees] = await db.query<RowDataPacket[]>("SELECT id FROM Employee WHERE id IN (?) AND isActive", [added]);
        if (employees.length !== added.length) return problem("Select active employees for new assignments.", 400);
      }
      const data = [name.trim(), type as string, project.trim(), address.trim(), latitude as number, longitude as number, radius as number,
        supervisorId as string | null, active, notes.trim()];
      if (before) await db.execute(`UPDATE AttendanceLocation SET name=?, type=?, project=?, address=?, latitude=?, longitude=?,
        radius=?, supervisorId=?, active=?, notes=? WHERE id=?`, [...data, siteId]);
      else await db.execute(`INSERT INTO AttendanceLocation (id,name,type,project,address,latitude,longitude,radius,supervisorId,active,notes)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [siteId, ...data]);
      const schedule = [siteId, days, startMinute, endMinute, breakMinutes, graceMinutes] as (string | number)[];
      if (oldSchedule) await db.execute(`UPDATE AttendanceSchedule SET days=?,startMinute=?,endMinute=?,breakMinutes=?,graceMinutes=?
        WHERE locationId=?`, [...schedule.slice(1), siteId]);
      else await db.execute(`INSERT INTO AttendanceSchedule (locationId,days,startMinute,endMinute,breakMinutes,graceMinutes)
        VALUES (?,?,?,?,?,?)`, schedule);
      await db.execute(`INSERT INTO AttendanceScheduleRevision
        (locationId,effectiveAt,active,days,startMinute,endMinute,breakMinutes,graceMinutes)
        VALUES (?,UTC_TIMESTAMP(3),?,?,?,?,?,?)`, [siteId,active,...schedule.slice(1)]);
      const removed = [...assignedBefore].filter(employeeId => !ids.includes(employeeId));
      if (removed.length) {
        await db.query(`INSERT INTO AttendanceAssignmentArchive (locationId,employeeId,assignedAt,unassignedAt)
          SELECT locationId,employeeId,assignedAt,UTC_TIMESTAMP(3) FROM AttendanceAssignment
          WHERE locationId=? AND employeeId IN (?)`, [siteId, removed]);
        await db.query("DELETE FROM AttendanceAssignment WHERE locationId=? AND employeeId IN (?)", [siteId, removed]);
      }
      if (added.length) await db.query(`INSERT INTO AttendanceAssignment (locationId,employeeId,assignedAt)
        SELECT ?, e.id, UTC_TIMESTAMP(3) FROM Employee e WHERE e.id IN (?)`, [siteId, added]);
      await audit(db, user, before ? "LOCATION_UPDATED" : "LOCATION_CREATED", siteId, {
        before: before ?? null, oldSchedule: oldSchedule ?? null, after: { name, type, project, address, latitude, longitude, radius,
          supervisorId, active, notes, days, startMinute, endMinute, breakMinutes, graceMinutes }, added, removed,
      });
      return NextResponse.json({ id: siteId }, { status: before ? 200 : 201 });
    });
  } catch (error) { return attendanceError(error); }
}
