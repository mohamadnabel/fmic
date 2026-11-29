import { randomUUID } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { accessDb, problem } from "./auth";
import { leaders, type SessionUser } from "./access-policy";
import { addDays, attendanceStates, dayMs, minuteMs, riyadhDay, shift, validDay, workedMinutes,
  type AttendanceRow, type Site, type Visit } from "./attendance";

export const manages = (user: SessionUser) => leaders.includes(user.role);
export const exportsAttendance = (user: SessionUser) => manages(user) || user.role === "ACCOUNTING";

export function scope(user: SessionUser, employee: string): { sql: string; values: string[] } {
  if (exportsAttendance(user)) return { sql: "TRUE", values: [] };
  if (user.role === "SUPERVISOR") return {
    sql: `(${employee} = ? OR EXISTS (SELECT 1 FROM AuthAssignment scoped WHERE scoped.supervisorId = ? AND scoped.employeeId = ${employee}))`,
    values: [user.id, user.id],
  };
  return { sql: `${employee} = ?`, values: [user.id] };
}

export async function transaction<T>(action: (connection: PoolConnection) => Promise<T>) {
  const connection = await accessDb().getConnection();
  try {
    await connection.beginTransaction();
    const result = await action(connection);
    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}
export function dbTime(time: number | string) {
  return new Date(time).toISOString().slice(0, 23).replace("T", " ");
}
export function iso(column: string) {
  return `DATE_FORMAT(${column}, '%Y-%m-%dT%H:%i:%s.%fZ')`;
}
export const sessionColumns = `v.id, v.employeeId, v.locationId, DATE_FORMAT(v.workDay,'%Y-%m-%d') workDay,
  ${iso("v.checkIn")} checkIn, ${iso("v.checkOut")} checkOut, ${iso("v.scheduledStart")} scheduledStart,
  ${iso("v.scheduledEnd")} scheduledEnd, v.breakMinutes, v.graceMinutes, v.corrected`;
export const siteColumns = `l.*, s.days, s.startMinute, s.endMinute, s.breakMinutes, s.graceMinutes,
  supervisor.fullName supervisorName`;
export const siteJoins = `FROM AttendanceLocation l JOIN AttendanceSchedule s ON s.locationId = l.id
  LEFT JOIN Employee supervisor ON supervisor.id = l.supervisorId`;

export async function audit(db: PoolConnection, user: SessionUser, action: string, entityId: string,
  details: unknown, employeeId: string | null = null) {
  await db.execute(`INSERT INTO AttendanceAudit (id, actorId, employeeId, action, entityId, details, createdAt)
    VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(3))`, [randomUUID(), user.id, employeeId, action, entityId, JSON.stringify(details)]);
}

function config(key: string, min: number, max: number, fallback: number) {
  const value = Number(process.env[key] ?? fallback);
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}
export const defaultRadius = () => config("ATTENDANCE_DEFAULT_RADIUS", 10, 5000, 150);
export const maxAccuracy = () => config("ATTENDANCE_MAX_ACCURACY", 5, 1000, 75);
export const retentionDays = () => config("ATTENDANCE_GPS_RETENTION_DAYS", 1, 365, 30);
export const missingDelay = () => config("ATTENDANCE_MISSING_CHECKOUT_DELAY", 0, 720, 120);
export const gpsFreshSeconds = () => config("ATTENDANCE_GPS_FRESH_SECONDS", 10, 180, 60);

let nextPruneCheck = 0;

// Also expose an operator command for deployments that must enforce retention while the app is idle.
export async function pruneGpsWhenDue() {
  if (Date.now() < nextPruneCheck) return;
  nextPruneCheck = Date.now() + 60 * minuteMs;
  try {
    await transaction(async db => {
      const [[state]] = await db.query<RowDataPacket[]>(`SELECT lastGpsPrune IS NULL OR
        lastGpsPrune < TIMESTAMPADD(DAY, -1, UTC_TIMESTAMP(3)) due
        FROM AttendanceMaintenance WHERE id=1 FOR UPDATE`);
      if (!state?.due) return;
      await db.execute(`UPDATE AttendanceEvent SET latitude=NULL,longitude=NULL,accuracy=NULL,distance=NULL,readingAt=NULL
        WHERE recordedAt < TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP(3)) AND (latitude IS NOT NULL OR readingAt IS NOT NULL)`, [-retentionDays()]);
      await db.query("UPDATE AttendanceMaintenance SET lastGpsPrune=UTC_TIMESTAMP(3) WHERE id=1");
    });
  } catch (error) {
    console.error("Attendance GPS retention task failed", (error as {code?:string}).code);
  }
}

export function attendanceError(error: unknown) {
  const code = (error as { code?: string })?.code;
  if (code === "ER_NO_SUCH_TABLE") return problem("Attendance database setup is required.", 503);
  if (code === "ER_DUP_ENTRY") return problem("This attendance action was already recorded.", 409);
  console.error("Attendance operation failed", code);
  return problem("Attendance could not be processed.", 500);
}

export async function sitesFor(user: SessionUser, personal = false) {
  const db = accessDb();
  const where = personal ? `WHERE l.active OR EXISTS (SELECT 1 FROM AttendanceSession v WHERE v.locationId = l.id AND v.activeEmployeeId = ?)` :
    user.role === "SUPERVISOR" ? `WHERE l.supervisorId = ? OR EXISTS
    (SELECT 1 FROM AttendanceAssignment a WHERE a.locationId = l.id AND ${scope(user, "a.employeeId").sql})` :
    exportsAttendance(user) ? "" : "WHERE EXISTS (SELECT 1 FROM AttendanceAssignment a WHERE a.locationId = l.id AND a.employeeId = ?)";
  const [rows] = await db.execute<(RowDataPacket & Site)[]>(`SELECT ${siteColumns} ${siteJoins} ${where} ORDER BY l.name`,
    personal ? [user.id] : user.role === "SUPERVISOR" ? [user.id, ...scope(user, "a.employeeId").values] :
      exportsAttendance(user) ? [] : [user.id]);
  if (!personal && manages(user)) {
    const [assignments] = await db.query<RowDataPacket[]>("SELECT locationId, employeeId FROM AttendanceAssignment");
    const perSite = new Map<string, string[]>();
    for (const a of assignments) {
      const ids = perSite.get(a.locationId) ?? [];
      ids.push(a.employeeId);
      perSite.set(a.locationId, ids);
    }
    return rows.map(site => ({ ...site, employeeIds: perSite.get(site.id) ?? [] }));
  }
  return rows;
}

export type ReportFilters = { from: string; to: string; employeeId: string; locationId: string; supervisorId: string;
  department: string; status: string; search: string; personal: boolean; live: boolean; sort: string; direction: string };
export function reportFilters(params: URLSearchParams): ReportFilters | null {
  const from = params.get("from") ?? riyadhDay(), to = params.get("to") ?? from;
  const status = params.get("status") ?? "";
  if (!validDay(from) || !validDay(to) || from > to || (Date.parse(to) - Date.parse(from)) / dayMs > 30 ||
    (status && !attendanceStates.some(value => value === status))) return null;
  return { from, to, status, employeeId: params.get("employeeId")?.slice(0, 191) ?? "",
    locationId: params.get("locationId")?.slice(0, 36) ?? "", supervisorId: params.get("supervisorId")?.slice(0, 191) ?? "",
    department: params.get("department")?.slice(0, 191) ?? "", search: params.get("search")?.slice(0, 150).trim().toLowerCase() ?? "",
    personal: params.get("personal") === "1", live: params.get("live") === "1" && from === riyadhDay() && to === from, sort: params.get("sort") ?? "day", direction: params.get("direction") ?? "desc" };
}

type EmployeeRow = { id: string; employeeCode: string; fullName: string; department: string; isActive: number };
type Assignment = { employeeId: string; locationId: string; since: string; until: string | null };
type ScheduleRevision = Pick<Site, "active" | "days" | "startMinute" | "endMinute" | "breakMinutes" | "graceMinutes"> & { locationId:string; effectiveDay:string };
const groupBy = <T>(items: T[], key: (item: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const value = key(item);
    const group = groups.get(value) ?? [];
    group.push(item);
    groups.set(value, group);
  }
  return groups;
};

export async function report(user: SessionUser, filters: ReportFilters) {
  const db = accessDb();
  const eligible = filters.personal ? { sql: "e.id = ?", values: [user.id] } : scope(user, "e.id");
  const employeeWhere = `${eligible.sql} AND (? = '' OR e.id = ?) AND (? = '' OR e.department = ?)`;
  const values = [...eligible.values, filters.employeeId, filters.employeeId, filters.department, filters.department];
  const firstWorkDay = filters.live ? addDays(filters.from, -1) : filters.from;
  const [employeesResult, assignmentsResult, sessionsResult, leaveResult, correctionResult, failedResult, allSites, scheduleResult] = await Promise.all([
    db.execute<(RowDataPacket & EmployeeRow)[]>(`SELECT id, employeeCode, fullName, department, isActive FROM Employee e WHERE ${employeeWhere}`, values),
    db.execute<(RowDataPacket & Assignment)[]>(`SELECT a.employeeId, a.locationId,
      DATE_FORMAT(DATE_ADD(a.assignedAt, INTERVAL 3 HOUR),'%Y-%m-%d') since,
      DATE_FORMAT(DATE_ADD(a.unassignedAt, INTERVAL 3 HOUR),'%Y-%m-%d') until
      FROM (
        SELECT employeeId,locationId,assignedAt,NULL unassignedAt FROM AttendanceAssignment
        UNION ALL
        SELECT employeeId,locationId,assignedAt,unassignedAt FROM AttendanceAssignmentArchive
        WHERE unassignedAt >= DATE_SUB(?,INTERVAL 1 DAY)
      ) a JOIN Employee e ON e.id=a.employeeId WHERE ${employeeWhere} ORDER BY a.assignedAt,a.locationId`, [filters.from,...values]),
    db.execute<(RowDataPacket & Visit)[]>(`SELECT ${sessionColumns} FROM AttendanceSession v JOIN Employee e ON e.id=v.employeeId
      WHERE ${employeeWhere} AND v.workDay BETWEEN ? AND ? ORDER BY v.checkIn`, [...values, firstWorkDay, filters.to]),
    db.execute<RowDataPacket[]>(`SELECT v.employeeId, DATE_FORMAT(v.startDate,'%Y-%m-%d') startDay,
      DATE_FORMAT(v.endDate,'%Y-%m-%d') endDay FROM LeaveRequest v JOIN Employee e ON e.id=v.employeeId
      WHERE ${employeeWhere} AND v.status='APPROVED' AND v.startDate < DATE_ADD(?,INTERVAL 1 DAY) AND v.endDate >= ?`,
    [...values, filters.to, filters.from]),
    db.execute<RowDataPacket[]>(`SELECT c.employeeId, DATE_FORMAT(c.workDay,'%Y-%m-%d') day, c.locationId
      FROM AttendanceCorrection c JOIN Employee e ON e.id=c.employeeId
      WHERE ${employeeWhere} AND c.status='PENDING' AND c.workDay BETWEEN ? AND ?`, [...values, filters.from, filters.to]),
    db.execute<RowDataPacket[]>(`SELECT a.employeeId, DATE_FORMAT(DATE_ADD(a.recordedAt, INTERVAL 3 HOUR),'%Y-%m-%d') day, a.locationId
      FROM AttendanceEvent a JOIN Employee e ON e.id=a.employeeId
      WHERE ${employeeWhere} AND a.kind='FAILED' AND a.recordedAt >= ? AND a.recordedAt < ?`,
    [...values, dbTime(shift({days:127,startMinute:0,endMinute:1},filters.from).scheduledStart),
      dbTime(shift({days:127,startMinute:0,endMinute:1},addDays(filters.to,1)).scheduledStart)]),
    db.query<(RowDataPacket & Site)[]>(`SELECT ${siteColumns} ${siteJoins}`),
    db.execute<(RowDataPacket & ScheduleRevision)[]>(`SELECT locationId,active,days,startMinute,endMinute,breakMinutes,graceMinutes,
      DATE_FORMAT(DATE_ADD(effectiveAt, INTERVAL 3 HOUR),'%Y-%m-%d') effectiveDay
      FROM AttendanceScheduleRevision WHERE effectiveAt < DATE_ADD(?,INTERVAL 1 DAY) ORDER BY effectiveAt DESC,id DESC`, [filters.to]),
  ]);
  const sites = new Map(allSites[0].map(site => [site.id, site]));
  const schedules = groupBy(scheduleResult[0], row => row.locationId);
  const sitesByDay = new Map<string, Site>();
  function siteAt(id: string, day: string) {
    const key = id+":"+day;
    const cached = sitesByDay.get(key);
    if (cached) return cached;
    const current = sites.get(id);
    if (!current) return;
    const revision = schedules.get(id)?.find(row => row.effectiveDay <= day);
    const site = revision ? {...current,...revision} : current;
    sitesByDay.set(key, site);
    return site;
  }
  const assignments = groupBy(assignmentsResult[0], row => row.employeeId);
  const visits = groupBy(sessionsResult[0], row => `${row.employeeId}:${row.workDay}`);
  const leaves = groupBy(leaveResult[0], row => row.employeeId);
  const corrections = groupBy(correctionResult[0], row => `${row.employeeId}:${row.day}`);
  const failures = groupBy(failedResult[0], row => `${row.employeeId}:${row.day}`);
  const now = Date.now();
  const rows: AttendanceRow[] = [];
  const scheduledRows = new Set<AttendanceRow>();
  const locationStats = new Map<string, { scheduled:number; arrived:number; present:number; late:number; notCheckedIn:number; assigned:Set<string> }>();

  for (const employee of employeesResult[0]) {
    for (let day = firstWorkDay; day <= filters.to; day = addDays(day, 1)) {
      const key = `${employee.id}:${day}`;
      const dayVisits = visits.get(key) ?? [];
      const first = dayVisits[0];
      const last = dayVisits.at(-1);
      const overnightCarry = day < filters.from;
      if (overnightCarry && (!last || last.checkOut || riyadhDay(Date.parse(last.scheduledEnd)) < filters.from)) continue;
      const pending = corrections.get(key) ?? [];
      const failed = failures.get(key) ?? [];
      const available = (assignments.get(employee.id) ?? []).filter(a => a.since <= day && (a.until === null || day < a.until))
        .flatMap(a => { const site = siteAt(a.locationId, day); return site?.active ? [site] : []; });
      const planned = available.find(site => shift(site, day).scheduled) ?? available[0];
      const actual = first ? siteAt(first.locationId, day) : undefined;
      const site = planned ?? actual ?? sites.get(pending[0]?.locationId ?? failed[0]?.locationId);
      if (!site || (!first && !employee.isActive)) continue;
      const matchingSites = [...available, ...dayVisits.flatMap(v => { const location = sites.get(v.locationId); return location ? [location] : []; }), site];
      if (filters.locationId && !matchingSites.some(location => location.id === filters.locationId)) continue;
      if (filters.supervisorId && !matchingSites.some(location => location.supervisorId === filters.supervisorId)) continue;
      if (filters.search && ![employee.fullName, employee.employeeCode, employee.department, site.name, actual?.name]
        .join(" ").toLowerCase().includes(filters.search)) continue;

      const scheduled = shift(site, day);
      const attendedSchedule = actual ? shift(actual, day).scheduled : false;
      const start = first ? Date.parse(first.scheduledStart) : scheduled.scheduledStart;
      const end = last ? Date.parse(last.scheduledEnd) : scheduled.scheduledEnd;
      const grace = first?.graceMinutes ?? site.graceMinutes;
      const onLeave = leaves.get(employee.id)?.some(leave => leave.startDay <= day && day <= leave.endDay);
      const lateMinutes = first && Date.parse(first.checkIn) > start + grace * minuteMs ?
        Math.ceil((Date.parse(first.checkIn) - start) / minuteMs) : 0;
      const states: AttendanceRow["states"] = [];
      let status: AttendanceRow["status"];
      if (first && last) {
        states.push(lateMinutes ? "Late" : "On Time");
        status = last.checkOut ? (Date.parse(last.checkOut) < end ? "Early Departure" : "Checked Out") :
          now > end + missingDelay() * minuteMs ? "Missing Check-Out" : "Currently Working";
        if (last.checkOut) states.push("Checked Out");
      } else if (onLeave) status = "On Approved Leave";
      else if (!planned) status = pending.length ? "Pending Correction" : "Location Verification Failed";
      else if (!scheduled.scheduled) status = "Scheduled Day Off";
      else if (now >= end) status = "Absent";
      else status = "Not Checked In";
      if (pending.length) states.push("Pending Correction");
      if (failed.length) states.push("Location Verification Failed");
      states.push(status);

      // Open shifts stop accruing report hours at their scheduled end until a departure is verified.
      const minutes = workedMinutes(dayVisits, last && !last.checkOut ? Math.min(end, now) : now);
      const plannedMinutes = Math.max(0, Math.floor((end - start) / minuteMs) - (first?.breakMinutes ?? site.breakMinutes));
      const row: AttendanceRow = { employeeId: employee.id, employeeCode: employee.employeeCode, fullName: employee.fullName,
        department: employee.department, day, locationId: site.id, locationName: site.name, actualSite: actual?.name ?? "",
        supervisorId: site.supervisorId, scheduledStart: new Date(start).toISOString(), scheduledEnd: new Date(end).toISOString(),
        checkIn: first?.checkIn ?? null, checkOut: last?.checkOut ?? null, minutes, lateMinutes,
        overtimeMinutes: last?.checkOut && dayVisits.every(visit => !visit.corrected) ?
          Math.max(0, minutes - ((scheduled.scheduled || attendedSchedule) ? plannedMinutes : 0)) : 0,
        status, states, visits: dayVisits, verification: first ? dayVisits.some(v => v.corrected) ? "Corrected" : "GPS" : failed.length ? "Failed" : "—" };
      if (!overnightCarry && ((planned && scheduled.scheduled) || attendedSchedule) && !onLeave) scheduledRows.add(row);
      if (!filters.status || states.some(value => value === filters.status)) {
        rows.push(row);
        for (const location of new Map(matchingSites.map(location=>[location.id,location])).values()) {
          if (filters.locationId && location.id !== filters.locationId) continue;
          if (filters.supervisorId && location.supervisorId !== filters.supervisorId) continue;
          const stats = locationStats.get(location.id) ?? {scheduled:0,arrived:0,present:0,late:0,notCheckedIn:0,assigned:new Set<string>()};
          if (available.some(assignment=>assignment.id===location.id)) stats.assigned.add(employee.id);
          const atSite = dayVisits.filter(visit => visit.locationId === location.id);
          const expected = !overnightCarry && shift(location,day).scheduled && !onLeave &&
            (atSite.length > 0 || available.some(assignment=>assignment.id===location.id));
          if (expected) {
            stats.scheduled++;
            if (atSite.length) stats.arrived++;
            else stats.notCheckedIn++;
          }
          if (atSite.some(visit => !visit.checkOut && now <= Date.parse(visit.scheduledEnd)+missingDelay()*minuteMs)) stats.present++;
          if (!overnightCarry && atSite.length && Date.parse(atSite[0].checkIn) > Date.parse(atSite[0].scheduledStart)+atSite[0].graceMinutes*minuteMs) stats.late++;
          locationStats.set(location.id,stats);
        }
      }
    }
  }
  rows.sort((a, b) => {
    const sort = filters.sort === "employee" ? a.fullName.localeCompare(b.fullName) :
      filters.sort === "hours" ? a.minutes - b.minutes : filters.sort === "arrival" ? (a.checkIn ?? "").localeCompare(b.checkIn ?? "") :
        a.day.localeCompare(b.day);
    return (filters.direction === "asc" ? sort : -sort) || a.employeeCode.localeCompare(b.employeeCode, undefined, { numeric: true });
  });
  const periodRows = rows.filter(row => row.day >= filters.from);
  const count = (state: AttendanceRow["status"], includePrevious = false) =>
    (includePrevious ? rows : periodRows).filter(row => row.states.includes(state)).length;
  const scheduled = rows.filter(row => scheduledRows.has(row));
  const summary = {
    scheduled: scheduled.length, checkedIn: periodRows.filter(row => row.checkIn).length, working: count("Currently Working", true),
    onTime: count("On Time"), late: count("Late"), notCheckedIn: count("Not Checked In"), absent: count("Absent"),
    onLeave: count("On Approved Leave"), checkedOut: count("Checked Out"), missing: count("Missing Check-Out", true),
    attendancePercentage: scheduled.length ? Math.round(100 * scheduled.filter(row => row.checkIn).length / scheduled.length) : 0,
    minutes: periodRows.reduce((sum, row) => sum + row.minutes, 0),
  };
  const trends = [...groupBy(periodRows, row => row.day)].sort(([a], [b]) => a.localeCompare(b)).map(([day, group]) => ({
    day, checkedIn: group.filter(row => row.checkIn).length, onTime: group.filter(row => row.states.includes("On Time")).length,
    late: group.filter(row => row.states.includes("Late")).length, minutes: group.reduce((sum, row) => sum + row.minutes, 0),
  }));
  return { rows, summary, trends, locationStats };
}
