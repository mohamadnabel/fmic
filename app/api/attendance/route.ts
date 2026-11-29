import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { accessDb, problem, requireRole } from "@/src/lib/auth";
import { addDays, shift } from "@/src/lib/attendance";
import { attendanceError, dbTime, iso, manages, report, reportFilters, retentionDays, sitesFor } from "@/src/lib/attendance-server";

export async function GET(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  const params = new URL(req.url).searchParams;
  const filters = reportFilters(params);
  const page = Number(params.get("page") ?? 1);
  if (!filters || !Number.isSafeInteger(page) || page < 1) return problem("Choose a valid attendance range of up to 31 days.", 400);
  const leaders = manages(auth.user);
  try {
    const [{rows, summary, trends, locationStats}, sites] = await Promise.all([report(auth.user, filters), sitesFor(auth.user, filters.personal)]);
    const byLocation = sites.map(site => {
      const stats = locationStats.get(site.id);
      return { id: site.id, name: site.name, active: site.active, supervisorName: site.supervisorName,
        assigned: site.employeeIds?.length ?? stats?.assigned.size ?? 0,
        present: stats?.present ?? 0, late: stats?.late ?? 0, notCheckedIn: stats?.notCheckedIn ?? 0,
        percentage: stats?.scheduled ? Math.round(100 * stats.arrived / stats.scheduled) : 0 };
    });
    let events: RowDataPacket[] = [];
    let audit: RowDataPacket[] = [];
    if (leaders && !filters.personal && params.get("details") === "1") {
      const midnight = (day: string) => dbTime(shift({days:127,startMinute:0,endMinute:1}, day).scheduledStart);
      const [eventResult, auditResult] = await Promise.all([
        accessDb().execute<RowDataPacket[]>(`SELECT a.id,a.employeeId,a.locationId,a.kind,a.reason,a.flagged,
          CASE WHEN a.recordedAt >= TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP(3)) THEN a.latitude ELSE NULL END latitude,
          CASE WHEN a.recordedAt >= TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP(3)) THEN a.longitude ELSE NULL END longitude,
          CASE WHEN a.recordedAt >= TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP(3)) THEN a.accuracy ELSE NULL END accuracy,
          CASE WHEN a.recordedAt >= TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP(3)) THEN a.distance ELSE NULL END distance,
          e.fullName,${iso("a.recordedAt")} recordedAt FROM AttendanceEvent a JOIN Employee e ON e.id=a.employeeId
          WHERE a.recordedAt>=? AND a.recordedAt<? AND (?='' OR a.employeeId=?) AND (?='' OR a.locationId=?)
          ORDER BY a.recordedAt DESC LIMIT 250`,
        [-retentionDays(), -retentionDays(), -retentionDays(), -retentionDays(), midnight(filters.from), midnight(addDays(filters.to,1)),
          filters.employeeId, filters.employeeId, filters.locationId, filters.locationId]),
        accessDb().execute<RowDataPacket[]>(`SELECT a.id,e.fullName actor,a.action,a.entityId,a.details,${iso("a.createdAt")} createdAt
          FROM AttendanceAudit a JOIN Employee e ON e.id=a.actorId WHERE a.createdAt>=? AND a.createdAt<?
          ORDER BY a.createdAt DESC LIMIT 100`, [midnight(filters.from), midnight(addDays(filters.to,1))]),
      ]);
      events = eventResult[0]; audit = auditResult[0];
    }
    return NextResponse.json({ rows: rows.slice((page - 1) * 20, page * 20), total: rows.length, summary, trends, byLocation, events, audit });
  } catch (error) { return attendanceError(error); }
}
