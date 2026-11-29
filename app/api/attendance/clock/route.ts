import { after, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { accessDb, jsonBody, problem, requireRole } from "@/src/lib/auth";
import { distanceMeters, riyadhDay, shift, shiftDay, type Site, type Visit } from "@/src/lib/attendance";
import { attendanceError, dbTime, gpsFreshSeconds, maxAccuracy, missingDelay, sessionColumns, pruneGpsWhenDue, siteColumns, siteJoins,
  sitesFor, transaction } from "@/src/lib/attendance-server";

export async function GET(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  try {
    const sites = await sitesFor(auth.user, true);
    const [visits] = await accessDb().execute<(RowDataPacket & Visit)[]>(`
      SELECT ${sessionColumns} FROM AttendanceSession v WHERE v.employeeId=?
      ORDER BY v.checkOut IS NULL DESC,v.checkIn DESC LIMIT 20`, [auth.user.id]);
    const latest = visits[0] ?? null;
    const [events] = await accessDb().execute<RowDataPacket[]>(`SELECT kind,distance FROM AttendanceEvent
      WHERE employeeId=? AND recordedAt >= TIMESTAMPADD(DAY,-1,UTC_TIMESTAMP(3)) AND kind <> 'CORRECTED'
      ORDER BY recordedAt DESC LIMIT 1`, [auth.user.id]);
    after(pruneGpsWhenDue);
    return NextResponse.json({ sites, latest, lastVerification: events[0] ?? null,
      visits: latest ? visits.filter(v => v.workDay === latest.workDay) : [], missingDelay: missingDelay(), serverTime: new Date().toISOString() });
  } catch (error) { return attendanceError(error); }
}

export async function POST(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  const user = auth.user;
  const body = await jsonBody(req);
  const { action, locationId, sessionId, requestId, latitude, longitude, accuracy, readingAt } = body ?? {};
  if ((action !== "IN" && action !== "OUT") || typeof locationId !== "string" || locationId.length > 36 ||
    typeof requestId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
    typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
    typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
    typeof accuracy !== "number" || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100_000 ||
    typeof readingAt !== "number" || !Number.isSafeInteger(readingAt)) return problem("Invalid location reading.", 400);

  try {
    return await transaction(async db => {
      await db.execute("SELECT id FROM Employee WHERE id=? FOR UPDATE", [user.id]);
      const now = Date.now();
      const [[current]] = await db.execute<(RowDataPacket & Visit)[]>(`
        SELECT ${sessionColumns} FROM AttendanceSession v WHERE v.activeEmployeeId=? FOR UPDATE`, [user.id]);
      if (action === "IN" && current) return problem("You are already checked in.", 409);
      if (action === "OUT" && (!current || current.id !== sessionId || current.locationId !== locationId)) {
        return problem("No matching check-in is open.", 409);
      }
      const [[site]] = await db.execute<(RowDataPacket & Site)[]>(`SELECT ${siteColumns} ${siteJoins}
        WHERE l.id=? AND (? = 'OUT' OR (l.active AND EXISTS
          (SELECT 1 FROM AttendanceAssignment a WHERE a.locationId=l.id AND a.employeeId=?)))`, [locationId, action, user.id]);
      if (!site) return problem("This location is not authorized for your attendance.", 403);
      const distance = distanceMeters(latitude, longitude, site.latitude, site.longitude);
      const invalid = readingAt > now + 5000 || now - readingAt > gpsFreshSeconds() * 1000 ? "Stale GPS reading. Try again." :
        accuracy > maxAccuracy() ? "GPS accuracy is too low. Move outdoors and try again." :
          distance > site.radius ? "You are outside the authorized geofence." : "";
      const [replays] = await db.execute<RowDataPacket[]>(`
        SELECT id FROM AttendanceEvent WHERE id=? OR (employeeId=? AND readingAt=?)`,
      [requestId, user.id, dbTime(Math.max(0, Math.min(now + 5000, readingAt)))]);
      if (replays.length) return problem("This GPS reading was already used. Get a fresh location.", 409);

      if (invalid) {
        await db.execute(`INSERT INTO AttendanceEvent (id,employeeId,locationId,sessionId,kind,reason,recordedAt,flagged)
          VALUES (?,?,?,?,'FAILED',?,?,TRUE)`,
        [requestId, user.id, site.id, current?.id ?? null, invalid, dbTime(now)]);
        return NextResponse.json({ error: invalid, distance: Math.round(distance) }, { status: 422 });
      }
      if (current && now <= Date.parse(current.checkIn)) return problem("Check-out must follow check-in. Try again.", 409);
      if (current && now > Date.parse(current.scheduledEnd) + 12 * 3600_000) {
        return problem("This shift has a missing check-out. Submit a correction request.", 409);
      }

      const visitId = current?.id ?? requestId;
      const [[previous]] = action === "IN" ? await db.execute<(RowDataPacket & Visit)[]>(`
        SELECT ${sessionColumns} FROM AttendanceSession v WHERE v.employeeId=? AND v.checkOut IS NOT NULL
        ORDER BY v.checkOut DESC LIMIT 1`, [user.id]) : [[]];
      const overnight = previous && previous.workDay < riyadhDay(now) && now < Date.parse(previous.scheduledEnd);
      const workDay = current?.workDay ?? (overnight ? previous.workDay : shiftDay(site, now));
      const schedule = overnight ? {
        scheduledStart: Date.parse(previous.scheduledStart), scheduledEnd: Date.parse(previous.scheduledEnd),
      } : shift(site, workDay);
      if (current) await db.execute("UPDATE AttendanceSession SET checkOut=? WHERE id=?", [dbTime(now), visitId]);
      else {
        const [[overlap]] = await db.execute<RowDataPacket[]>(
          "SELECT id FROM AttendanceSession WHERE employeeId=? AND checkOut>? LIMIT 1", [user.id, dbTime(now)]);
        if (overlap) return problem("An existing attendance record overlaps this visit.", 409);
        await db.execute(`INSERT INTO AttendanceSession (id,employeeId,locationId,workDay,checkIn,scheduledStart,scheduledEnd,breakMinutes,graceMinutes)
          VALUES (?,?,?,?,?,?,?,?,?)`, [visitId, user.id, site.id, workDay, dbTime(now), dbTime(schedule.scheduledStart),
          dbTime(schedule.scheduledEnd), site.breakMinutes, site.graceMinutes]);
      }
      await db.execute(`INSERT INTO AttendanceEvent (id,employeeId,locationId,sessionId,kind,recordedAt,latitude,longitude,accuracy,distance,readingAt,flagged)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, [requestId, user.id, site.id, visitId, action, dbTime(now), latitude, longitude,
        accuracy, distance, dbTime(readingAt), distance + accuracy > site.radius]);
      return NextResponse.json({ id: visitId, distance: Math.round(distance), timestamp: new Date(now).toISOString() }, { status: 201 });
    });
  } catch (error) { return attendanceError(error); }
}
