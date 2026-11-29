"use client";

import { addDays, minutesText, riyadhDay, type Site } from "@/src/lib/attendance";
import type { AppRole } from "@/src/lib/access-policy";
import { Panel } from "../erp/types";
import { useLanguage, useTranslation } from "../erp/Language";
import { formatTime, scheduleTime, useAttendanceQuery, type ReportData } from "./client";

export default function AttendanceInsight({employeeId,from,to,history=false}:{
  employeeId:string;from?:string;to?:string;history?:boolean;
}) {
  const t=useTranslation(),language=useLanguage();
  const end=to??riyadhDay(),start=from??addDays(end,-29);
  const params=new URLSearchParams({employeeId,from:start,to:end});
  const query=useAttendanceQuery<ReportData>("?"+params);
  const sites=useAttendanceQuery<{sites:Site[]}>(history?"/locations?employeeId="+encodeURIComponent(employeeId):"");
  if(query.error)return <p role="alert" className="fmic-error">{t(query.error)}</p>;
  if(!query.data)return <div className="fmic-skeleton h-16" role="status" aria-label={t("Loading attendance")}/>;
  const {summary,rows}=query.data;
  if(!rows.length&&!history)return <p className="fmic-muted">{t("No attendance records")}</p>;
  return <div className="space-y-3">
    {history&&<p className="fmic-muted">{t("Last 30 days")}</p>}
    <dl className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-4">
      {[[t("Recorded working hours"),minutesText(summary.minutes)],[t("Late arrivals"),summary.late],[t("Absent"),summary.absent],
        [t("Attendance percentage"),summary.attendancePercentage+"%"]].map(([name,value])=><div key={name}>
        <dt className="fmic-muted">{name}</dt><dd className="font-semibold">{value}</dd>
      </div>)}
    </dl>
    {history&&<>
      <h3 className="font-semibold">{t("Assigned locations and schedules")}</h3>
      {sites.data?.sites.length?<ul>{sites.data.sites.map(site=><li key={site.id} className="fmic-muted">
        {site.name} · {scheduleTime(site.startMinute)}–{scheduleTime(site.endMinute)} · {site.breakMinutes} {t("break minutes")}
      </li>)}</ul>:<p className="fmic-muted">{t("No active location assigned")}</p>}
      <h3 className="font-semibold">{t("Recent attendance")}</h3>
      {rows.length?<ul className="divide-y divide-slate-200">{rows.map(row=><li key={row.day} className="py-2 text-sm">
        {row.day} · {row.locationName} · {t(row.status)}<p className="fmic-muted">
          {formatTime(row.checkIn,language)} – {formatTime(row.checkOut,language)} · {minutesText(row.minutes)}</p>
      </li>)}</ul>:<p className="fmic-muted">{t("No attendance records")}</p>}
    </>}
  </div>;
}

export function AttendanceOverview({role,open}:{role:AppRole;open:(tab:"clock"|"reports")=>void}) {
  const t=useTranslation();
  const team=role!=="TECHNICIAN";
  const query=useAttendanceQuery<ReportData>(team?"?live=1":"?personal=1&live=1",45_000);
  return <Panel title={t(team?"Workforce attendance today":"My attendance today")}
    action={<div className="flex flex-wrap gap-2"><button className="fmic-primary" onClick={()=>open("clock")}>{t("Open attendance clock")}</button>
      {team&&<button className="fmic-secondary" onClick={()=>open("reports")}>{t("Attendance reports")}</button>}</div>}>
    {query.data ? <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[
      ["Checked in",query.data.summary.checkedIn],["Currently Working",query.data.summary.working],
      ["Late arrivals",query.data.summary.late],["Recorded working hours",minutesText(query.data.summary.minutes)],
    ].map(([label,value])=><div key={label} className="rounded-xl bg-slate-50 p-3">
      <dt className="fmic-muted">{t(String(label))}</dt><dd className="text-lg font-semibold">{value}</dd>
    </div>)}</dl>:query.error?<p className="fmic-muted">{t(query.error)}</p>:<div className="fmic-skeleton h-16" role="status" aria-label={t("Loading attendance")}/>}
  </Panel>;
}
