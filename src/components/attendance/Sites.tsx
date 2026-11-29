"use client";

import { useMemo, useState, type FormEvent } from "react";
import { MapPin } from "lucide-react";
import { siteTypes, type Site } from "@/src/lib/attendance";
import { Panel, type EmployeeItem } from "../erp/types";
import { useTranslation } from "../erp/Language";
import AttendanceMap from "./AttendanceMap";
import { asMinute, request, scheduleTime, useAttendanceQuery, controlClass } from "./client";

const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
type SiteForm = Omit<Site,"id"|"latitude"|"longitude"|"employeeIds"> & {
  id?: string; latitude: string; longitude: string; employeeIds: string[];
};

export default function Sites({employees,notify,onChange}:{
  employees: EmployeeItem[]; notify:(type:"success"|"error",message:string)=>void; onChange:()=>void;
}) {
  const t=useTranslation();
  const query=useAttendanceQuery<{sites:Site[];defaultRadius:number;maxAccuracy:number}>("/locations");
  const accounts=useAttendanceQuery<{accounts:{employeeId:string;role:string;enabled:number;isActive:number}[]}>("/api/accounts");
  const [form,setForm]=useState<SiteForm>();
  const [saving,setSaving]=useState(false);
  const [search,setSearch]=useState("");
  const set=<K extends keyof SiteForm>(key:K,value:SiteForm[K])=>setForm(current=>current&&({...current,[key]:value}));
  const points=useMemo(()=>form ? form.latitude!==""&&form.longitude!=="" ?
    [{latitude:Number(form.latitude),longitude:Number(form.longitude),radius:form.radius,label:form.name||t("Work location")}] : [] :
    (query.data?.sites??[]).map(site=>({...site,label:site.name})),[form,query.data,t]);

  function open(site?:Site){
    if (!query.data) return;
    setSearch("");
    setForm(site ? {...site,latitude:String(site.latitude),longitude:String(site.longitude),employeeIds:site.employeeIds??[]} :
      {name:"",type:"PROJECT_SITE",project:"",address:"",latitude:"",longitude:"",radius:query.data.defaultRadius,
        supervisorId:null,active:true,notes:"",days:31,startMinute:480,endMinute:1020,breakMinutes:60,graceMinutes:10,employeeIds:[]});
  }

  async function save(event:FormEvent){
    event.preventDefault();
    if(!form||saving) return;
    if(form.latitude===""||form.longitude===""){notify("error","Choose coordinates on the map or enter them below.");return;}
    setSaving(true);
    try{
      await request("/locations",{method:"POST",body:JSON.stringify({...form,latitude:Number(form.latitude),longitude:Number(form.longitude)})});
      setForm(undefined);query.reload();onChange();notify("success","Work location saved.");
    }catch(error){notify("error",(error as Error).message);}
    finally{setSaving(false);}
  }

  return <div className="space-y-5">
    {form && <Panel title={t(form.id?"Edit work location":"New work location")}>
      <form className="fmic-form" onSubmit={save}>
        <fieldset disabled={saving} className="grid min-w-0 gap-4">
          <div className="grid min-w-0 gap-4 md:grid-cols-2">
            <label>{t("Location name")}<input required value={form.name} maxLength={191} onChange={e=>set("name",e.target.value)}/></label>
            <label>{t("Location type")}<select value={form.type} onChange={e=>set("type",e.target.value as Site["type"])}>
              {siteTypes.map(type=><option value={type} key={type}>{t(type)}</option>)}
            </select></label>
            <label>{t("Project / site")}<input value={form.project} maxLength={191} onChange={e=>set("project",e.target.value)}/></label>
            <label>{t("Address")}<input required value={form.address} maxLength={500} onChange={e=>set("address",e.target.value)}/></label>
          </div>
          <p className="fmic-muted">{t("Select the location on the map. The circle shows the authorized GPS area.")}</p>
          <AttendanceMap points={points} onPick={(latitude,longitude)=>setForm(old=>old&&({...old,
            latitude:latitude.toFixed(7),longitude:longitude.toFixed(7)}))}/>
          <div className="grid min-w-0 gap-4 sm:grid-cols-3">
            <label>{t("Latitude")}<input required type="number" min={-90} max={90} step="any" value={form.latitude} onChange={e=>set("latitude",e.target.value)}/></label>
            <label>{t("Longitude")}<input required type="number" min={-180} max={180} step="any" value={form.longitude} onChange={e=>set("longitude",e.target.value)}/></label>
            <label>{t("Geofence radius (m)")}<input required type="number" min={10} max={5000} value={form.radius} onChange={e=>set("radius",Number(e.target.value))}/></label>
          </div>
          <fieldset className="min-w-0 rounded-xl border border-slate-200 p-3">
            <legend className="px-2 font-semibold">{t("Working days")}</legend>
            <div className="flex flex-wrap gap-2">{days.map((day,index)=><label key={day} className="fmic-check rounded-lg bg-slate-50 p-2">
              <input type="checkbox" checked={Boolean(form.days&(1<<index))} onChange={()=>set("days",form.days^(1<<index))}/>{t(day)}
            </label>)}</div>
          </fieldset>
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label>{t("Shift start")}<input required type="time" value={scheduleTime(form.startMinute)} onChange={e=>{if(e.target.value)set("startMinute",asMinute(e.target.value));}}/></label>
            <label>{t("Shift end")}<input required type="time" value={scheduleTime(form.endMinute)} onChange={e=>{if(e.target.value)set("endMinute",asMinute(e.target.value));}}/></label>
            <label>{t("Break (minutes)")}<input required type="number" min={0} max={1439} value={form.breakMinutes} onChange={e=>set("breakMinutes",Number(e.target.value))}/></label>
            <label>{t("Grace period (minutes)")}<input required type="number" min={0} max={1439} value={form.graceMinutes} onChange={e=>set("graceMinutes",Number(e.target.value))}/></label>
          </div>
          <label>{t("Assigned supervisor")}<select value={form.supervisorId??""} onChange={e=>set("supervisorId",e.target.value||null)}>
            <option value="">{t("No supervisor assigned")}</option>
            {employees.filter(employee=>employee.id===form.supervisorId||accounts.data?.accounts.some(account=>
              account.employeeId===employee.id&&account.role==="SUPERVISOR"&&account.enabled&&account.isActive))
              .map(employee=><option value={employee.id} key={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}
          </select></label>
          <fieldset className="fmic-assignment min-w-0">
            <legend>{t("Assigned employees")} ({form.employeeIds.length})</legend>
            <input type="search" aria-label={t("Search employees")} value={search} onChange={e=>setSearch(e.target.value)}/>
            <div className="mt-2 max-h-52 space-y-2 overflow-auto">{employees.filter(e=>(e.isActive||form.employeeIds.includes(e.id))&&
              `${e.fullName} ${e.employeeCode}`.toLowerCase().includes(search.toLowerCase())).map(e=><label className="fmic-check" key={e.id}>
              <input type="checkbox" checked={form.employeeIds.includes(e.id)} onChange={event=>set("employeeIds",event.target.checked?
                [...form.employeeIds,e.id]:form.employeeIds.filter(id=>id!==e.id))}/>
              <span>{e.fullName} · {e.employeeCode}</span>
            </label>)}</div>
          </fieldset>
          <label>{t("Notes")}<textarea dir="auto" value={form.notes} maxLength={1000} onChange={e=>set("notes",e.target.value)}
            className={controlClass+" mt-1 w-full"} rows={2}/></label>
          <label className="fmic-check"><input type="checkbox" checked={form.active} onChange={e=>set("active",e.target.checked)}/>{t("Active")}</label>
        </fieldset>
        <div className="flex flex-wrap gap-2"><button className="fmic-primary" disabled={saving}>{t(saving?"Saving…":"Save location")}</button>
          <button type="button" className="fmic-secondary" disabled={saving} onClick={()=>setForm(undefined)}>{t("Cancel")}</button></div>
      </form>
    </Panel>}
    <Panel title={t("Work locations")} action={<button className="fmic-primary" disabled={!query.data||Boolean(form)} onClick={()=>open()}>{t("New work location")}</button>}>
      {query.error?<p role="alert" className="fmic-error">{t(query.error)} <button className="fmic-secondary" onClick={query.reload}>{t("Retry")}</button></p>:
        !query.data?<div className="fmic-skeleton h-24" role="status" aria-label={t("Loading locations")}/>:
        !query.data.sites.length?<p className="fmic-muted">{t("Add a work location and assign employees to enable attendance.")}</p>:
        <div className="space-y-4">
          {!form&&<AttendanceMap points={points}/>}
          <ul className="grid gap-3 lg:grid-cols-2">{query.data.sites.map(site=><li key={site.id} className="min-w-0 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center gap-2"><MapPin size={19} className="shrink-0 text-teal-700"/><h3 className="break-words font-semibold">{site.name}</h3></div>
            <p className="fmic-muted mt-1 break-words">{t(site.type)} · {site.address} · {site.radius} m</p>
            <p className="fmic-muted mt-1">{scheduleTime(site.startMinute)}–{scheduleTime(site.endMinute)} · {site.employeeIds?.length} {t("Assigned employees")}</p>
            <p className="fmic-muted">{t(site.active?"Active":"Inactive")} · {site.supervisorName??t("No supervisor assigned")}</p>
            <button className="fmic-secondary mt-3" onClick={()=>open(site)}>{t("Edit")}</button>
          </li>)}</ul>
        </div>}
    </Panel>
  </div>;
}
