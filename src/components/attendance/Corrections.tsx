"use client";

import { useState, type FormEvent } from "react";
import type { SessionUser } from "@/src/lib/access-policy";
import { addDays, correctionReasons, localTime, riyadhDay, type AttendanceRow, type Correction } from "@/src/lib/attendance";
import { Panel, type EmployeeItem } from "../erp/types";
import { useLanguage, useTranslation } from "../erp/Language";
import { attendanceApi, controlClass, formatTime, request, useAttendanceQuery, type ClockData } from "./client";

type Target = { row?:AttendanceRow; sessionId?:string; workDay?:string; employeeId?:string; locationId?:string };
export default function Corrections({ user, manage, employees, initial, onChange, notify, startNew }:{
  user:SessionUser; manage:boolean; employees:EmployeeItem[]; initial?:Target; onChange:()=>void;
  notify:(type:"success"|"error",message:string)=>void; startNew?:boolean;
}) {
  const t=useTranslation(),language=useLanguage();
  const [from,setFrom]=useState(addDays(riyadhDay(),-6));
  const [to,setTo]=useState(riyadhDay);
  const [page,setPage]=useState(1);
  const [show,setShow]=useState(Boolean(initial)||Boolean(startNew));
  const [target,setTarget]=useState(initial?.row?.employeeId??initial?.employeeId??user.id);
  const [day,setDay]=useState(initial?.row?.day??initial?.workDay??riyadhDay());
  const [location,setLocation]=useState(initial?.locationId??"");
  const [session,setSession]=useState(initial?.sessionId??"");
  const [decision,setDecision]=useState<{id:string;state:"APPROVED"|"REJECTED"}>();
  const [busy,setBusy]=useState(false);
  const query=useAttendanceQuery<{corrections:Correction[];hasMore:boolean;locations:{id:string;name:string}[]}>(
    `/corrections?from=${from}&to=${to}&page=${page}`,45_000);
  const clock=useAttendanceQuery<ClockData>(show&&target===user.id?"/clock":"");
  const initialVisits=initial?.row?.employeeId===target&&initial.row.day===day?initial.row.visits:[];
  const visits=target===user.id?clock.data?.visits.filter(visit=>visit.workDay===day)??initialVisits:initialVisits;
  const ownOptions=manage?employees:user.role==="SUPERVISOR"?employees.filter(e=>user.assignmentIds.includes(e.id)):[];
  const locations = [...new Map([
    ...(query.data?.locations??[]),
    ...(clock.data?.sites??[]),
  ].map(site=>[site.id,site])).values()];

  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;
    const fields=new FormData(event.currentTarget);
    const arrival=String(fields.get("arrival")??"");
    const departure=String(fields.get("departure")??"");
    const file=fields.get("attachment");
    const overnight=fields.get("nextDay")==="on";
    if(file instanceof File&&file.size>2_000_000){notify("error","Attachments must be 2 MB or smaller.");return;}
    setBusy(true);
    try{
      let attachment=null;
      if(file instanceof File&&file.size)attachment=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(new Error("Unable to read attachment."));
        reader.readAsDataURL(file);
      });
      await request("/corrections",{method:"POST",body:JSON.stringify({
        employeeId:target,workDay:day,locationId:location,sessionId:session||null,requestedIn:arrival?localTime(day,arrival):null,
        requestedOut:departure?localTime(overnight?addDays(day,1):day,departure):null,
        category:fields.get("category"),reason:fields.get("reason"),attachment,
      })});
      setShow(false);setFrom(day);setTo(day);setPage(1);query.reload();onChange();notify("success","Correction request submitted.");
    }catch(error){notify("error",(error as Error).message);}
    finally{setBusy(false);}
  }
  async function review(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy||!decision)return;
    const notes=new FormData(event.currentTarget).get("notes");
    setBusy(true);
    try{
      await request("/corrections",{method:"PATCH",body:JSON.stringify({id:decision.id,decision:decision.state,notes})});
      setDecision(undefined);query.reload();onChange();notify("success","Correction decision recorded.");
    }catch(error){notify("error",(error as Error).message);}
    finally{setBusy(false);}
  }
  return <div className="space-y-5">
    {show&&<Panel title={t("Request attendance correction")}>
      <form onSubmit={save} className="fmic-form">
        <fieldset disabled={busy} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <label>{t("Employee")}<select value={target} onChange={e=>{setTarget(e.target.value);setSession("");}}>
            <option value={user.id}>{user.fullName} · {user.employeeCode}</option>
            {ownOptions.filter(e=>e.id!==user.id).map(e=><option key={e.id} value={e.id}>{e.fullName} · {e.employeeCode}</option>)}
          </select></label>
          <label>{t("Attendance date")}<input type="date" required value={day} max={riyadhDay()}
            onChange={e=>{setDay(e.target.value);setSession("");}}/></label>
          <label>{t("Work location")}<select required value={location} onChange={e=>setLocation(e.target.value)}>
            <option value="">{t("Select a work location")}</option>
            {locations.map(site=><option key={site.id} value={site.id}>{site.name}</option>)}
          </select></label>
          <label>{t("Existing visit")}<select value={session} onChange={e=>{
            setSession(e.target.value);const visit=visits.find(v=>v.id===e.target.value);if(visit)setLocation(visit.locationId);
          }}>
            <option value="">{t("No existing visit")}</option>
            {visits.map(v=><option key={v.id} value={v.id}>{formatTime(v.checkIn,language)} – {formatTime(v.checkOut,language)}</option>)}
          </select></label>
          <label>{t("Requested arrival")}<input type="time" name="arrival"/></label>
          <label>{t("Requested departure")}<input type="time" name="departure"/></label>
          <label className="fmic-check sm:col-span-2"><input type="checkbox" name="nextDay"/>{t("Departure is on the following day")}</label>
          <label>{t("Exception type")}<select name="category">{correctionReasons.map(reason=><option key={reason} value={reason}>{t(reason)}</option>)}</select></label>
          <label>{t("Supporting attachment (optional)")}<input type="file" name="attachment" accept="application/pdf,image/png,image/jpeg"/></label>
          <label className="sm:col-span-2">{t("Reason")}<textarea required dir="auto" className={controlClass+" mt-1 w-full"} name="reason"
            maxLength={1400} rows={3}/></label>
        </fieldset>
        <div className="flex flex-wrap gap-2"><button className="fmic-primary" disabled={busy}>{t(busy?"Submitting…":"Submit correction")}</button>
          <button type="button" className="fmic-secondary" onClick={()=>setShow(false)} disabled={busy}>{t("Cancel")}</button></div>
      </form>
    </Panel>}
    {decision&&<Panel title={t(decision.state==="APPROVED"?"Approve correction":"Reject correction")}>
      <form className="fmic-form" onSubmit={review}>
        <label>{t("Review reason")}<textarea name="notes" dir="auto" required maxLength={1500} rows={3} className={controlClass+" mt-1 w-full"}/></label>
        <div className="flex flex-wrap gap-2"><button className="fmic-primary" disabled={busy}>{t("Record decision")}</button>
          <button type="button" className="fmic-secondary" onClick={()=>setDecision(undefined)} disabled={busy}>{t("Cancel")}</button></div>
      </form>
    </Panel>}
    <Panel title={t("Attendance corrections")} action={!show&&<button className="fmic-primary" onClick={()=>setShow(true)}>{t("New correction")}</button>}>
      <div className="fmic-filter mb-4">
        <label className="grid gap-1">{t("From")}<input type="date" className={controlClass} value={from} onChange={e=>{setFrom(e.target.value);setPage(1);}}/></label>
        <label className="grid gap-1">{t("To")}<input type="date" className={controlClass} value={to} onChange={e=>{setTo(e.target.value);setPage(1);}}/></label>
      </div>
      {query.error?<p className="fmic-error" role="alert">{t(query.error)}</p>:!query.data?<div className="fmic-skeleton h-24" role="status" aria-label={t("Loading attendance")}/>:
        !query.data.corrections.length?<p className="fmic-muted">{t("No correction requests for this period.")}</p>:
        <ul className="grid gap-3 xl:grid-cols-2">{query.data.corrections.map(c=><li key={c.id} className="min-w-0 space-y-2 rounded-xl border border-slate-200 p-3">
          <div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{c.fullName} · {c.employeeCode}</p>
            <span className="rounded-full bg-slate-100 px-2 text-sm">{t(c.status)}</span></div>
          <p className="fmic-muted">{c.workDay} · {c.locationName} · {formatTime(c.requestedIn,language,true)} → {formatTime(c.requestedOut,language,true)}</p>
          <p dir="auto" className="whitespace-pre-wrap break-words text-sm">{c.reason}</p>
          <p className="fmic-muted">{t("Submitted")} · {c.requester} · {formatTime(c.submittedAt,language,true)}</p>
          {c.reviewedAt&&<p dir="auto" className="fmic-muted break-words">{t("Reviewed")} · {c.reviewer} · {formatTime(c.reviewedAt,language,true)} · {c.reviewNotes}</p>}
          {Boolean(c.hasAttachment)&&user.role!=="ACCOUNTING"&&<a className="fmic-secondary" href={attendanceApi+"/attachment?id="+encodeURIComponent(c.id)}>{t("Download attachment")}</a>}
          {manage&&c.status==="PENDING"&&<div className="flex flex-wrap gap-2">
            <button className="fmic-primary" disabled={busy} onClick={()=>setDecision({id:c.id,state:"APPROVED"})}>{t("Approve")}</button>
            <button className="fmic-secondary" disabled={busy} onClick={()=>setDecision({id:c.id,state:"REJECTED"})}>{t("Reject")}</button>
          </div>}
        </li>)}</ul>}
      {(page>1||query.data?.hasMore)&&<div className="mt-3 flex gap-2">
        <button className="fmic-secondary" disabled={page===1} onClick={()=>setPage(page-1)}>{t("Previous")}</button>
        <button className="fmic-secondary" disabled={!query.data?.hasMore} onClick={()=>setPage(page+1)}>{t("Next")}</button>
      </div>}
    </Panel>
  </div>;
}
