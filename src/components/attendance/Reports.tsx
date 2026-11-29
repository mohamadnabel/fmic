"use client";

import { useMemo, useState } from "react";
import { BarChart3, Download, MapPin, RefreshCw } from "lucide-react";
import { addDays, attendanceStates, minutesText, riyadhDay, type AttendanceRow, type Site } from "@/src/lib/attendance";
import type { SessionUser } from "@/src/lib/access-policy";
import { EmptyState, initials, Panel, type EmployeeItem } from "../erp/types";
import { useLanguage, useTranslation } from "../erp/Language";
import AttendanceMap from "./AttendanceMap";
import { attendanceApi, controlClass, formatTime, useAttendanceQuery, type ReportData } from "./client";

const kpis = [
  ["scheduled","Scheduled employees"],["checkedIn","Checked in"],["working","Currently Working"],
  ["onTime","On-time arrivals"],["late","Late arrivals"],["notCheckedIn","Not Checked In"],
  ["absent","Absent"],["onLeave","On Approved Leave"],["checkedOut","Checked Out"],
  ["missing","Missing Check-Out"],["attendancePercentage","Attendance percentage"],["minutes","Recorded working hours"],
] as const;

export default function Reports({user,employees,manage,canExport,revision,personal,onCorrection}:{
  user:SessionUser;employees:EmployeeItem[];manage:boolean;canExport:boolean;revision:number;personal:boolean;
  onCorrection:(row:AttendanceRow,sessionId?:string,locationId?:string)=>void;
}) {
  const t=useTranslation(),language=useLanguage();
  const today=riyadhDay();
  const [filters,setFilters]=useState({from:today,to:today,employeeId:"",locationId:"",supervisorId:"",department:"",status:"",
    search:"",sort:"day",direction:"desc"});
  const [page,setPage]=useState(1);
  const [details,setDetails]=useState(false);
  const [metric,setMetric]=useState<"checkedIn"|"onTime"|"late"|"minutes">("checkedIn");
  const set=(key:keyof typeof filters,value:string)=>{setFilters(current=>({...current,[key]:value}));setPage(1);};
  const preset=(days:number)=>{setFilters(current=>({...current,from:addDays(today,-days+1),to:today}));setPage(1);};
  const params=new URLSearchParams(filters);
  if(personal)params.set("personal","1");
  if(details&&manage&&!personal)params.set("details","1");
  const exportParams=params.toString();
  if (filters.from === today && filters.to === today) params.set("live","1");
  params.set("page",String(page));params.set("revision",String(revision));
  const report=useAttendanceQuery<ReportData>("?"+params,30_000);
  const locations=useAttendanceQuery<{sites:Site[]}>(`/locations?${personal?"personal=1&":""}revision=${revision}`);
  const data=report.data;
  const format=(value:string|null,date=false)=>formatTime(value,language,date);
  const points=useMemo(()=>[
    ...(locations.data?.sites??[]).map(site=>({...site,label:site.name})),
    ...(details&&manage&&!personal?(data?.events??[]).flatMap(event=>event.latitude===null||event.longitude===null?[]:[{
      latitude:event.latitude,longitude:event.longitude,event:true,label:`${event.fullName} · ${event.kind} · ${formatTime(event.recordedAt,language,true)}`,
    }]):[]),
  ],[locations.data,details,manage,personal,data?.events,language]);
  const maximum=Math.max(1,...(data?.trends??[]).map(row=>row[metric]));
  const canCorrect=(row:AttendanceRow)=>row.employeeId===user.id||manage||user.role==="SUPERVISOR";
  const departments=[...new Set(employees.map(e=>e.department).filter(Boolean))].sort();
  const supervisors=[...new Map((locations.data?.sites??[]).filter(site=>site.supervisorId)
    .map(site=>[site.supervisorId!,site.supervisorName??site.supervisorId!])).entries()];

  function rowActions(row:AttendanceRow){
    if(!canCorrect(row))return null;
    if(!row.visits.length)return <button className="fmic-secondary" onClick={()=>onCorrection(row,undefined,row.locationId)}>{t("Request correction")}</button>;
    return <details><summary className="cursor-pointer text-sm text-teal-800">{t("Visits and corrections")}</summary>
      <ul className="mt-2 space-y-2">{row.visits.map(visit=><li key={visit.id}>
        <p className="fmic-muted">{format(visit.checkIn)} – {format(visit.checkOut)}</p>
        <button className="fmic-secondary" onClick={()=>onCorrection(row,visit.id,visit.locationId)}>{t(manage?"Correct this visit":"Request correction")}</button>
      </li>)}</ul>
    </details>;
  }

  return <div className="space-y-5">
    <Panel title={t(personal?"Personal attendance history":"Attendance dashboard")} action={
      <button className="fmic-secondary" onClick={report.reload}><RefreshCw size={16}/>{t("Refresh")}</button>}>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button className="fmic-secondary" onClick={()=>preset(1)}>{t("Daily")}</button>
          <button className="fmic-secondary" onClick={()=>preset(7)}>{t("Weekly")}</button>
          <button className="fmic-secondary" onClick={()=>{
            setFilters(current=>({...current,from:today.slice(0,7)+"-01",to:today}));setPage(1);
          }}>{t("Monthly")}</button>
          {canExport&&<><a className="fmic-primary" href={attendanceApi+"/export?"+exportParams}><Download size={17}/>{t("Export Excel")}</a>
            <a className="fmic-secondary" href={attendanceApi+"/export?kind=overtime&"+exportParams}>{t("Export overtime suggestions")}</a></>}
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1">{t("From")}<input className={controlClass} type="date" value={filters.from} onChange={e=>set("from",e.target.value)}/></label>
          <label className="grid gap-1">{t("To")}<input className={controlClass} type="date" value={filters.to} onChange={e=>set("to",e.target.value)}/></label>
          {!personal&&<label className="grid gap-1">{t("Employee")}<select className={controlClass} value={filters.employeeId} onChange={e=>set("employeeId",e.target.value)}>
            <option value="">{t("All visible employees")}</option>
            {employees.map(e=><option key={e.id} value={e.id}>{e.fullName} · {e.employeeCode}</option>)}
          </select></label>}
          <label className="grid gap-1">{t("Work location")}<select className={controlClass} value={filters.locationId} onChange={e=>set("locationId",e.target.value)}>
            <option value="">{t("All locations")}</option>{locations.data?.sites.map(site=><option value={site.id} key={site.id}>{site.name}</option>)}
          </select></label>
          {!personal&&<><label className="grid gap-1">{t("Supervisor")}<select className={controlClass} value={filters.supervisorId} onChange={e=>set("supervisorId",e.target.value)}>
            <option value="">{t("All supervisors")}</option>{supervisors.map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select></label>
            <label className="grid gap-1">{t("Department")}<select className={controlClass} value={filters.department} onChange={e=>set("department",e.target.value)}>
              <option value="">{t("All departments")}</option>{departments.map(name=><option key={name}>{name}</option>)}
            </select></label></>}
          <label className="grid gap-1">{t("Status")}<select className={controlClass} value={filters.status} onChange={e=>set("status",e.target.value)}>
            <option value="">{t("All statuses")}</option>{attendanceStates.map(state=><option value={state} key={state}>{t(state)}</option>)}
          </select></label>
          <label className="grid gap-1">{t("Search")}<input type="search" className={controlClass} placeholder={t("Search employee or details")}
            value={filters.search} onChange={e=>set("search",e.target.value)}/></label>
          <label className="grid gap-1">{t("Sort by")}<select className={controlClass} value={filters.sort} onChange={e=>set("sort",e.target.value)}>
            {[["day","Date"],["employee","Employee"],["hours","Working duration"],["arrival","Check-in time"]].map(([value,label])=>
              <option value={value} key={value}>{t(label)}</option>)}
          </select></label>
          <label className="grid gap-1">{t("Sort direction")}<select className={controlClass} value={filters.direction} onChange={e=>set("direction",e.target.value)}>
            <option value="desc">{t("Descending")}</option><option value="asc">{t("Ascending")}</option>
          </select></label>
        </div>
      </div>
    </Panel>

    {report.error&&<p className="fmic-error" role="alert">{t(report.error)}</p>}
    {!data&&!report.error&&<div className="fmic-skeleton h-40" role="status" aria-label={t("Loading attendance")}/>}
    {data&&<>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {kpis.map(([key,label])=><section key={key} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
          <p className="fmic-muted">{t(label)}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
            {key==="minutes"?minutesText(data.summary[key]):data.summary[key]}{key==="attendancePercentage"?"%":""}
          </p>
        </section>)}
      </div>
      {data.trends.length>0&&<Panel title={t("Attendance trends")} action={<select className={controlClass} aria-label={t("Trend metric")}
        value={metric} onChange={e=>setMetric(e.target.value as typeof metric)}>
        {[["checkedIn","Checked in"],["onTime","On-time arrivals"],["late","Late arrivals"],["minutes","Working duration"]].map(([value,label])=>
          <option value={value} key={value}>{t(label)}</option>)}
      </select>}>
        <div className="space-y-2">
          {data.trends.map(row=><div key={row.day} className="grid grid-cols-[6rem_minmax(0,1fr)_4rem] items-center gap-2 text-sm">
            <time dateTime={row.day}>{row.day}</time>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-600"
              style={{width:(row[metric]/maximum*100)+"%"}}/></div>
            <span className="text-end tabular-nums">{metric==="minutes"?minutesText(row.minutes):row[metric]}</span>
          </div>)}
        </div>
      </Panel>}
      {!personal&&data.byLocation.length>0&&<Panel title={t("Attendance by location")}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.byLocation.map(location=><article key={location.id} className="min-w-0 rounded-xl border border-slate-200 p-3">
            <h3 className="flex items-center gap-2 font-semibold"><MapPin size={16}/>{location.name}</h3>
            <p className="fmic-muted">{t(location.active?"Active":"Inactive")} · {location.supervisorName??t("No supervisor assigned")}</p>
            <p className="mt-2 text-xl font-semibold">{location.percentage}%</p>
            <p className="fmic-muted">{t("Assigned employees")}: {location.assigned} · {t("Currently Working")}: {location.present}</p>
            <p className="fmic-muted">{t("Late")}: {location.late} · {t("Not Checked In")}: {location.notCheckedIn}</p>
            <button className="fmic-secondary mt-2" onClick={()=>set("locationId",location.id)}>{t("Filter by location")}</button>
          </article>)}
        </div>
      </Panel>}

      <Panel title={t("Attendance records")} subtitle={`${data.total} ${t("Records")}`}>
        {!data.rows.length?<EmptyState title={t("No attendance records")} detail={t("Change the filters or select another date.")}/>:<>
          <ul className="space-y-3 lg:hidden">{data.rows.map(row=><li key={row.employeeId+row.day} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{row.fullName} · {row.employeeCode}</p>
              <span className="rounded-lg bg-teal-50 px-2 text-sm text-teal-800">{t(row.status)}</span></div>
            <p className="fmic-muted">{row.day} · {row.locationName}{row.actualSite&&row.actualSite!==row.locationName?" → "+row.actualSite:""}</p>
            <p className="fmic-muted">{t("Scheduled hours")}: {format(row.scheduledStart)} – {format(row.scheduledEnd)}</p>
            <p className="fmic-muted">{t("Arrival / departure")}: {format(row.checkIn)} – {format(row.checkOut)} · {minutesText(row.minutes)}</p>
            <p className="fmic-muted">{t("Late")}: {row.lateMinutes} m · {t("Verification")}: {t(row.verification)}</p>
            {row.overtimeMinutes>0&&<p className="text-sm text-teal-800">{t("Suggested overtime")}: {minutesText(row.overtimeMinutes)}</p>}
            {row.states.filter(state=>state!==row.status).length>0&&<p className="fmic-muted">{row.states.filter(state=>state!==row.status).map(tState=>t(tState)).join(" · ")}</p>}
            {rowActions(row)}
          </li>)}</ul>
          <div className="hidden overflow-x-auto lg:block"><table className="w-full text-start text-sm">
            <thead><tr>{["Employee","Work location","Scheduled arrival","Arrival / departure","Working duration","Late","Status","Verification","Actions"]
              .map(column=><th key={column} scope="col">{t(column)}</th>)}</tr></thead>
            <tbody>{data.rows.map(row=><tr key={row.employeeId+row.day}>
              <td><div className="flex items-center gap-2"><span className="rounded-full bg-teal-50 p-2 text-xs text-teal-800">{initials(row.fullName)}</span>
                <div><p className="font-semibold">{row.fullName}</p><p className="fmic-muted">{row.employeeCode} · {row.day}</p></div></div></td>
              <td>{row.locationName}{row.actualSite&&row.actualSite!==row.locationName&&<p className="fmic-muted">{t("Actual location")}: {row.actualSite}</p>}</td>
              <td>{format(row.scheduledStart)}</td><td>{format(row.checkIn)} → {format(row.checkOut)}</td>
              <td>{minutesText(row.minutes)}{row.overtimeMinutes>0&&<p className="fmic-muted">{t("Suggested overtime")}: {minutesText(row.overtimeMinutes)}</p>}</td>
              <td>{row.lateMinutes} m</td><td><span className="rounded-md bg-teal-50 px-2 text-teal-800">{t(row.status)}</span>
                <p className="fmic-muted">{row.states.filter(state=>state!==row.status).map(state=>t(state)).join(" · ")}</p></td>
              <td>{t(row.verification)}</td><td>{rowActions(row)}</td>
            </tr>)}</tbody>
          </table></div>
        </>}
        {(page>1||page*20<data.total)&&<div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="fmic-secondary" disabled={page===1} onClick={()=>setPage(page-1)}>{t("Previous")}</button>
          <span>{t("Page")} {page}</span><button className="fmic-secondary" disabled={page*20>=data.total} onClick={()=>setPage(page+1)}>{t("Next")}</button>
        </div>}
      </Panel>

      {points.length>0&&<Panel title={t("Work location map")} action={manage&&!personal&&<button className="fmic-secondary"
        onClick={()=>setDetails(value=>!value)}>{t(details?"Hide verification history":"Show verification and audit history")}</button>}>
        <AttendanceMap points={points}/>
        {details&&<p className="fmic-muted mt-2"><BarChart3 size={14} className="me-1 inline"/>{t("Map markers are historical attendance events, not live employee locations.")}</p>}
      </Panel>}
      {details&&manage&&!personal&&<Panel title={t("Verification and audit history")}>
        <ul className="mb-3 space-y-2">{data.events.map(event=><li className="rounded-lg bg-slate-50 p-2 text-sm" key={event.id}>
          {event.fullName} · {event.kind} · {format(event.recordedAt,true)} {event.flagged&&<strong className="text-amber-800">· {t("Flagged for review")}</strong>}
          <p className="fmic-muted">{event.reason?t(event.reason):""} {event.distance!=null?`${Math.round(event.distance)} m · ±${Math.round(event.accuracy??0)} m`:""}</p>
        </li>)}</ul>
        <ul className="space-y-2">{data.audit.map(entry=><li className="rounded-lg border border-slate-200 p-2 text-sm" key={entry.id}>
          <details><summary>{entry.actor} · {t(entry.action)} · {format(entry.createdAt,true)}</summary>
            <pre className="mt-2 whitespace-pre-wrap break-all text-xs">{JSON.stringify(entry.details,null,2)}</pre>
          </details>
        </li>)}</ul>
      </Panel>}
    </>}
  </div>;
}
