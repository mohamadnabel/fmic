import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import type { RowDataPacket } from "mysql2/promise";
import { accessDb, problem, requireRole } from "@/src/lib/auth";
import { attendanceError, audit, exportsAttendance, iso, report, reportFilters, transaction } from "@/src/lib/attendance-server";

export async function GET(req: Request) {
  const auth = await requireRole(req);
  if (!auth.user) return auth.errorResponse;
  if (!exportsAttendance(auth.user)) return problem("Permission denied", 403);
  const params = new URL(req.url).searchParams;
  const filters = reportFilters(params);
  if (!filters) return problem("Choose a valid attendance report range.", 400);
  try {
    const workbook = new ExcelJS.Workbook();
    const riyadh = (isoTime: string | null) => isoTime ?
      new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Riyadh",dateStyle:"short",timeStyle:"short"}).format(new Date(isoTime)) : "";
    const sheet = workbook.addWorksheet("Attendance", {views:[{state:"frozen",ySplit:1}]});
    sheet.columns = ["Date", "Employee code", "Employee", "Department", "Assigned site", "Actual arrival site", "Scheduled start (Riyadh)",
      "Arrival (Riyadh)", "Departure (Riyadh)", "Working hours", "Late minutes", "Suggested overtime hours", "Status", "Verification"]
      .map(header => ({header,width: Math.max(16,header.length+2)}));
    const { rows, summary, trends } = await report(auth.user, { ...filters, live: false });
    const included = params.get("kind") === "overtime" ? rows.filter(row => row.overtimeMinutes > 0) : rows;
    for (const row of included) sheet.addRow([row.day,row.employeeCode,row.fullName,row.department,row.locationName,row.actualSite,
      riyadh(row.scheduledStart),riyadh(row.checkIn),riyadh(row.checkOut),row.minutes/60,row.lateMinutes,row.overtimeMinutes/60,
      row.states.join(", "),row.verification]);
    sheet.getColumn(10).numFmt="0.00";
    sheet.getColumn(12).numFmt="0.00";
    const corrections = workbook.addWorksheet("Corrections", {views:[{state:"frozen",ySplit:1}]});
    corrections.columns = ["Day","Employee code","Employee","Site","Requested arrival (Riyadh)","Requested departure (Riyadh)",
      "Status","Reason","Submitted (Riyadh)","Reviewed (Riyadh)","Reviewer","Review notes"].map(header => ({header,width:Math.max(19,header.length+2)}));
    const [items] = await accessDb().execute<RowDataPacket[]>(`SELECT DATE_FORMAT(c.workDay,'%Y-%m-%d') day,e.employeeCode,e.fullName,
      l.name site,${iso("c.requestedIn")} requestedIn,${iso("c.requestedOut")} requestedOut,c.status,c.reason,
      ${iso("c.submittedAt")} submittedAt,${iso("c.reviewedAt")} reviewedAt,r.fullName reviewer,c.reviewNotes
      FROM AttendanceCorrection c JOIN Employee e ON e.id=c.employeeId JOIN AttendanceLocation l ON l.id=c.locationId
      LEFT JOIN Employee r ON r.id=c.reviewerId WHERE c.workDay BETWEEN ? AND ? AND (?='' OR c.employeeId=?)
      AND (?='' OR c.locationId=?) AND (?='' OR l.supervisorId=?) AND (?='' OR e.department=?)
      AND (?='' OR LOWER(CONCAT_WS(' ',e.fullName,e.employeeCode,e.department,l.name)) LIKE CONCAT('%',?,'%'))
      AND (?=FALSE OR c.employeeId=?) ORDER BY c.workDay,c.submittedAt`,
    [filters.from,filters.to,filters.employeeId,filters.employeeId,filters.locationId,filters.locationId,filters.supervisorId,filters.supervisorId,
      filters.department,filters.department,filters.search,filters.search,filters.personal,auth.user.id]);
    for (const row of items) corrections.addRow([row.day,row.employeeCode,row.fullName,row.site,riyadh(row.requestedIn),
      riyadh(row.requestedOut),row.status,row.reason,riyadh(row.submittedAt),riyadh(row.reviewedAt),row.reviewer ?? "",row.reviewNotes ?? ""]);
    const overview = workbook.addWorksheet("Summary");
    overview.columns = [{header:"Metric",width:30},{header:"Value",width:20}];
    for (const [key,value] of Object.entries(summary)) overview.addRow([key,value]);
    overview.addRow(["Exported rows",included.length]);
    overview.addRow(["Exported working hours", included.reduce((sum,row)=>sum+row.minutes/60,0)]);
    overview.addRow(["Exported suggested overtime hours", included.reduce((sum,row)=>sum+row.overtimeMinutes/60,0)]);
    const daily = workbook.addWorksheet("Daily trends");
    daily.columns = ["Day","Checked in","On time","Late","Working hours"].map(header => ({header,width:20}));
    for (const row of trends) daily.addRow([row.day,row.checkedIn,row.onTime,row.late,row.minutes/60]);
    for (const tab of [sheet,corrections,overview,daily]) {
      tab.getRow(1).font={bold:true,color:{argb:"FFFFFFFF"}};
      tab.getRow(1).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF123044"}};
      tab.autoFilter={from:{row:1,column:1},to:{row:1,column:tab.columnCount}};
    }
    const buffer = new Uint8Array(await workbook.xlsx.writeBuffer());
    await transaction(db => audit(db, auth.user!, "REPORT_EXPORTED", randomUUID(), {
      from: filters.from, to: filters.to, rows: included.length, overtimeOnly: params.get("kind") === "overtime",
    }));
    return new Response(buffer, {headers:{
      "Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":`attachment; filename="FMIC-attendance-${filters.from}-${filters.to}.xlsx"`,
      "Cache-Control":"private, no-store",
    }});
  } catch (error) { return attendanceError(error); }
}
