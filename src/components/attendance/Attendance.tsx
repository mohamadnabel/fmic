"use client";

import { useState } from "react";
import { CalendarCheck2, ChartNoAxesColumn, MapPin, ClipboardPenLine } from "lucide-react";
import type { AttendanceRow } from "@/src/lib/attendance";
import { leaders, type SessionUser } from "@/src/lib/access-policy";
import type { EmployeeItem } from "../erp/types";
import { useTranslation } from "../erp/Language";
import Clock from "./Clock";
import Corrections from "./Corrections";
import Reports from "./Reports";
import Sites from "./Sites";

const tabs = [
  {id:"clock",label:"My attendance",icon:CalendarCheck2}, {id:"reports",label:"Attendance reports",icon:ChartNoAxesColumn},
  {id:"sites",label:"Work locations",icon:MapPin}, {id:"corrections",label:"Attendance corrections",icon:ClipboardPenLine},
] as const;
export default function Attendance({user,employees,notify,initialTab}:{
  user:SessionUser; employees:EmployeeItem[]; notify:(type:"success"|"error",message:string)=>void;
  initialTab?:"clock"|"reports";
}) {
  const t=useTranslation();
  const manage=leaders.includes(user.role);
  const [tab,setTab]=useState<typeof tabs[number]["id"]>(initialTab??(manage||user.role==="ACCOUNTING"||user.role==="SUPERVISOR"?"reports":"clock"));
  const [revision,setRevision]=useState(0);
  const [target,setTarget]=useState<{row:AttendanceRow;sessionId?:string;locationId?:string}>();
  const [newCorrection,setNewCorrection]=useState(false);
  const changed=()=>setRevision(value=>value+1);
  return <div className="space-y-5">
    <nav aria-label={t("Attendance navigation")} className="flex flex-wrap gap-2">
      {tabs.filter(item=>item.id!=="sites"||manage).map(({id,label,icon:Icon})=><button type="button"
        className={tab===id?"fmic-primary":"fmic-secondary"} key={id} aria-current={tab===id?"page":undefined}
        onClick={()=>{setTarget(undefined);setNewCorrection(false);setTab(id);}}><Icon size={16} aria-hidden="true"/>{t(label)}</button>)}
    </nav>
    <div className="fmic-enter" key={tab}>
      {tab==="clock"&&<Clock user={user} notify={notify} onChange={changed}
        onCorrection={()=>{setTarget(undefined);setNewCorrection(true);setTab("corrections");}}/>}
      {tab==="reports"&&<Reports user={user} employees={employees} manage={manage} canExport={manage||user.role==="ACCOUNTING"}
        revision={revision} personal={user.role==="TECHNICIAN"} onCorrection={(row,sessionId,locationId)=>{
          setTarget({row,sessionId,locationId});setTab("corrections");
        }}/>}
      {tab==="sites"&&manage&&<Sites employees={employees} notify={notify} onChange={changed}/>}
      {tab==="corrections"&&<Corrections user={user} manage={manage} employees={employees} initial={target}
        startNew={newCorrection} notify={notify} onChange={changed}/>}
    </div>
  </div>;
}
