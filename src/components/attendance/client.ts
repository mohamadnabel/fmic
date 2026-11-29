import { useCallback, useEffect, useState } from "react";
import type { AttendanceRow, Site, Visit } from "@/src/lib/attendance";

export const attendanceApi = "/api/attendance";
export const controlClass = "max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path.startsWith("/api/") ? path : attendanceApi + path, {
    ...options, headers: options?.body ? { "Content-Type": "application/json" } : undefined, cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error ?? "Attendance could not be processed."), { distance: body.distance });
  return body;
}

export function useAttendanceQuery<T>(path: string, refreshMs = 0) {
  const [result, setResult] = useState<{ path: string; data: T }>();
  const [failure, setFailure] = useState<{ path: string; message: string }>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy) return;
      busy = true;
      try {
        const data = await request<T>(path, { signal: controller.signal });
        if (!controller.signal.aborted) { setResult({path,data}); setFailure(undefined); }
      } catch (error) {
        if (!controller.signal.aborted) setFailure({path,message: error instanceof Error ? error.message : "Attendance could not be processed."});
      } finally { busy = false; }
    }
    void load();
    const timer = refreshMs ? window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, refreshMs) : undefined;
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [path, refreshMs, revision]);
  return { data: result?.path === path ? result.data : undefined,
    error: failure?.path === path ? failure.message : undefined, reload };
}

export const formatTime = (value: string | null | undefined, language: string, date = false) => value
  ? new Intl.DateTimeFormat(language === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", {
    timeZone: "Asia/Riyadh", ...(date ? { dateStyle: "medium" } : {}), timeStyle: "short",
  }).format(new Date(value)) : "—";
export const scheduleTime = (minute: number) => `${String(Math.floor(minute/60)).padStart(2,"0")}:${String(minute%60).padStart(2,"0")}`;
export const asMinute = (time: string) => { const [hour, minute] = time.split(":").map(Number); return hour*60+minute; };

export type ClockData = { sites: Site[]; latest: Visit | null; visits: Visit[]; serverTime: string; missingDelay?: number;
  lastVerification: {kind:string; locationId:string; distance:number | null} | null };
export type ReportData = { rows: AttendanceRow[]; total: number; summary: Record<string,number>;
  trends: {day:string;checkedIn:number;onTime:number;late:number;minutes:number}[];
  byLocation: {id:string;name:string;active:boolean;supervisorName:string|null;assigned:number;present:number;late:number;notCheckedIn:number;percentage:number}[];
  events: {id:string;latitude:number|null;longitude:number|null;accuracy:number|null;distance:number|null;kind:string;reason:string|null;flagged:boolean;fullName:string;recordedAt:string}[];
  audit: {id:string;actor:string;action:string;entityId:string;createdAt:string;details:unknown}[] };
