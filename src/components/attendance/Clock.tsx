"use client";

import { useEffect, useRef, useState } from "react";
import { Clock3, MapPin, Navigation, ShieldCheck } from "lucide-react";
import type { SessionUser } from "@/src/lib/access-policy";
import { minuteMs, minutesText, riyadhDay, shift, shiftDay, workedMinutes } from "@/src/lib/attendance";
import { Panel } from "../erp/types";
import { useLanguage, useTranslation } from "../erp/Language";
import { formatTime, request, scheduleTime, useAttendanceQuery, type ClockData, type ReportData } from "./client";

export default function Clock({user,notify,onCorrection,onChange}:{
  user:SessionUser; notify:(type:"success"|"error",message:string)=>void; onCorrection:()=>void; onChange:()=>void;
}) {
  const t=useTranslation(), language=useLanguage();
  const query=useAttendanceQuery<ClockData>("/clock",45_000);
  const daily=useAttendanceQuery<ReportData>("?personal=1",45_000);
  const [chosen,setChosen]=useState("");
  const [pending,setPending]=useState(false);
  const [failure,setFailure]=useState("");
  const [distance,setDistance]=useState<number>();
  const [now,setNow]=useState(Date.now);
  const lock=useRef(false);
  const offset=useRef(0);

  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()+offset.current),1000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{
    if(!query.data?.serverTime)return;
    offset.current=Date.parse(query.data.serverTime)-Date.now();
    setNow(Date.now()+offset.current);
  },[query.data?.serverTime]);

  const open=query.data?.latest?.checkOut===null?query.data.latest:undefined;
  const activeSites=query.data?.sites.filter(site=>site.active)??[];
  const selected=activeSites.find(site=>site.id===chosen)??activeSites[0];
  const site=open?query.data?.sites.find(site=>site.id===open.locationId):selected;
  const latest=query.data?.latest;
  const current=latest&&(open||latest.workDay===riyadhDay(now)||
    (site&&latest.workDay===shiftDay(site,now)))?latest:undefined;
  const schedule=site?shift(site,shiftDay(site,now)):null;
  const minutes=current?workedMinutes(query.data?.visits??[],now):0;
  const overdue=Boolean(open&&now>Date.parse(open.scheduledEnd)+(query.data?.missingDelay??120)*minuteMs);
  const elapsed = open ? Math.floor(Math.max(0, now - Date.parse(open.checkIn)) / 1000) : 0;
  const timer = [Math.floor(elapsed / 3600), Math.floor(elapsed / 60) % 60, elapsed % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
  const dayStatus=daily.data?.rows[0];
  const status=overdue?"Missing Check-Out":open?"Currently Working":current?.checkOut?
    (Date.parse(current.checkOut)<Date.parse(current.scheduledEnd)?"Early Departure":"Checked Out"):
    dayStatus?.status??(schedule&&!schedule.scheduled?"Scheduled Day Off":"Not Checked In");
  const punctuality=current? (Date.parse(current.checkIn)>Date.parse(current.scheduledStart)+current.graceMinutes*minuteMs?"Late":"On Time"):null;
  const verified=query.data?.lastVerification;

  async function punch(){
    if(!site||lock.current)return;
    lock.current=true;
    setPending(true);setFailure("");setDistance(undefined);
    try{
      if(!navigator.geolocation)throw new Error("This browser does not provide GPS location.");
      const position=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,
        {enableHighAccuracy:true,maximumAge:0,timeout:18_000}));
      const result=await request<{distance:number}>("/clock",{method:"POST",body:JSON.stringify({
        action:open?"OUT":"IN",locationId:site.id,sessionId:open?.id,requestId:crypto.randomUUID(),
        latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,readingAt:position.timestamp,
      })});
      setDistance(result.distance);
      notify("success",open?"Check-out recorded.":"Check-in recorded.");
      query.reload();daily.reload();onChange();
    }catch(error){
      const err=error as Error&{code?:number;distance?:number};
      const message=err.code===1?"Location permission was denied. Enable access in your browser or request a correction.":
        err.code===2?"GPS is unavailable. Move outside or request a correction.":err.code===3?"GPS timed out. Try again or request a correction.":
        err.message||"Attendance could not be processed.";
      setFailure(message);
      if(typeof err.distance==="number")setDistance(err.distance);
      query.reload();
    }finally{setPending(false);lock.current=false;}
  }

  return <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
    <Panel title={t("My attendance")}>
      <div className="space-y-4">
        <div className="rounded-2xl bg-slate-900 p-4 text-white sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p dir="auto" className="text-lg font-semibold">{user.fullName}</p><p className="text-sm text-teal-100">{user.employeeCode}</p></div>
            <div className="rounded-full bg-teal-900 px-3 py-1 text-sm font-semibold text-white">{t(status)}{punctuality&&<span> · {t(punctuality)}</span>}</div>
          </div>
          <p className="mt-4 text-sm text-teal-100">{formatTime(new Date(now).toISOString(),language,true)} · {t("Riyadh time")}</p>
          <p className="mt-1 text-4xl font-semibold tabular-nums" dir="ltr">{open ? timer : minutesText(minutes)}</p>
          <p className="text-sm text-teal-100">{t(open?"Current visit duration":"Working duration")}</p>
        </div>
        {query.error&&<p className="fmic-error" role="alert">{t(query.error)} <button className="fmic-secondary" onClick={query.reload}>{t("Retry")}</button></p>}
        {!query.data&&!query.error&&<div className="fmic-skeleton h-28" role="status" aria-label={t("Loading attendance")}/>}
        {query.data&&<div className="space-y-3">
          {activeSites.length>1&&!open?<label className="fmic-form">{t("Work location")}<select value={site?.id??""}
            aria-label={t("Work location")} disabled={pending} onChange={event=>{setChosen(event.target.value);setDistance(undefined);setFailure("");}}>
            {activeSites.map(location=><option key={location.id} value={location.id}>{location.name}</option>)}
          </select></label>:<p className="flex items-center gap-2 font-semibold"><MapPin size={19}/>{site?.name??t("No active location assigned")}</p>}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-4">
            <div><p className="fmic-muted">{t("Scheduled hours")}</p><p dir="ltr">{site?`${scheduleTime(site.startMinute)}–${scheduleTime(site.endMinute)}`:"—"}</p></div>
            <div><p className="fmic-muted">{t("Check-in time")}</p><p>{formatTime(current?.checkIn,language)}</p></div>
            <div><p className="fmic-muted">{t("Check-out time")}</p><p>{formatTime(current?.checkOut,language)}</p></div>
            <div><p className="fmic-muted">{t("Distance from site")}</p><p>{(distance??verified?.distance)==null?"—":(distance??verified?.distance)+" m"}</p></div>
          </div>
          <button type="button" className="fmic-primary w-full min-h-16 text-lg" disabled={!site||pending} aria-busy={pending} onClick={()=>void punch()}>
            <Navigation size={20} aria-hidden="true"/>{t(pending?"Verifying GPS…":failure?"Retry location":open?"Check Out":"Check In")}
          </button>
          <p className="fmic-muted" role="status">{t(pending?"Waiting for a fresh location reading.":"Location is requested only when you check in or out.")}</p>
          {failure&&<p role="alert" className="fmic-error">{t(failure)} {distance!==undefined&&`(${distance} m)`}</p>}
        </div>}
      </div>
    </Panel>
    <Panel title={t("GPS and shift details")}>
      <div className="space-y-4">
        <div className="flex items-start gap-3"><ShieldCheck size={23} className="shrink-0 text-teal-700"/>
          <div><p className="font-semibold">{t("GPS verification")}</p><p className="fmic-muted">{t(failure||verified?.kind==="FAILED"?
            "Location Verification Failed":verified?"GPS verified":"Awaiting location reading")}</p></div></div>
        {site&&<div className="flex items-start gap-3"><Clock3 size={23} className="shrink-0 text-teal-700"/>
          <div><p className="font-semibold">{t("Shift policy")}</p>
            <p className="fmic-muted">{site.breakMinutes} {t("break minutes")} · {site.graceMinutes} {t("grace minutes")}</p>
            {overdue&&<p className="fmic-muted">{t("Check-out is overdue.")}</p>}
          </div></div>}
        <button className="fmic-secondary" onClick={onCorrection}>{t("Request attendance correction")}</button>
      </div>
    </Panel>
  </div>;
}
