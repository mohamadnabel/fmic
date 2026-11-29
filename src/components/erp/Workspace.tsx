"use client";

import { LanguageSwitch, useTranslation } from "./Language";

import { CalendarCheck2, CalendarDays, ClipboardCheck, Clock3, LayoutGrid, LogOut, Menu, PanelLeftClose,
  PanelLeftOpen, RefreshCw, Search, Settings, ShieldCheck, Users, Wallet, X } from "lucide-react";
import CompanyLogo from "./CompanyLogo";
import { useCallback, useEffect, useRef, useState } from "react";
import { permissions, type SessionUser } from "@/src/lib/access-policy";
import Attendance from "../attendance/Attendance";
import { AttendanceOverview } from "../attendance/AttendanceInsight";
import AccountsTab from "./AccountsTab";
import CustodyTab from "./CustodyTab";
import EmployeesTab from "./EmployeesTab";
import EmployeeProfile from "./EmployeeProfile";
import LeavesTab from "./LeavesTab";
import OvertimeTab from "./OvertimeTab";
import OverviewTab from "./OverviewTab";
import PerformanceReviewsTab from "./PerformanceReviewsTab";
import SignIn, { PasswordForm } from "./SignIn";
import { initials, Panel, parseJsonSafe, type CustodyItem, type EmployeeItem, type LeaveItem, type OvertimeItem } from "./types";

const nav = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "employees", label: "Employees", icon: Users },
  { id: "custody", label: "Custody & expenses", icon: Wallet },
  { id: "overtime", label: "Overtime", icon: Clock3 },
  { id: "leaves", label: "Leave requests", icon: CalendarDays },
  { id: "attendance", label: "Attendance", icon: CalendarCheck2 },
  { id: "reviews", label: "Performance reviews", icon: ClipboardCheck },
  { id: "accounts", label: "Accounts", icon: ShieldCheck },
  { id: "settings", label: "My account", icon: Settings },
] as const;
type Section = typeof nav[number]["id"];

const roleTitles = { ADMIN: "Administration", CEO: "Executive", ACCOUNTING: "Accounting", SUPERVISOR: "Supervision", TECHNICIAN: "Employee self-service" };
const roleDescriptions = {
  ADMIN: "Manage employee records, approvals and workspace access.",
  CEO: "Review workforce activity and manage operations and account access.",
  ACCOUNTING: "Review workforce activity and add invoices to custody deposits.",
  SUPERVISOR: "Review your assigned employees and submit their overtime.",
  TECHNICIAN: "Check your records and request time off.",
};

function Skeleton() {
  const t = useTranslation();
  return <div role="status" aria-label={t("Loading workspace")} className="space-y-5">
    <div className="fmic-skeleton h-44" />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map(item => <div className="fmic-skeleton h-36" key={item} />)}
    </div>
  </div>;
}

export default function Workspace({ initialSection = "overview" }: { initialSection?: Section }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [notice, setNotice] = useState("");

  const check = useCallback(async (signal?: AbortSignal) => {
    setChecking(true);
    try {
      const response = await fetch("/api/auth/session", { signal });
      if (!response.ok) throw new Error("Session unavailable");
      const body = await response.json();
      setUser(body.user);
      setUnavailable(false);
    } catch {
      if (!signal?.aborted) {
        setUnavailable(true);
        setNotice("The workspace could not connect. Try again in a moment.");
      }
    } finally {
      if (!signal?.aborted) setChecking(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal);
    return () => controller.abort();
  }, [check]);

  const clear = useCallback((message = "") => {
    setUser(null);
    setNotice(message);
  }, []);

  const logout = useCallback(async () => {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error("Unable to sign out.");
    clear("You’re signed out.");
  }, [clear]);

  const changed = () => clear("Password updated. Sign in with your new password.");
  if (checking) return <main className="mx-auto w-full max-w-6xl p-6 pt-14"><Skeleton /></main>;
  if (!user || user.mustChangePassword) return <SignIn user={user} onLogin={setUser} onLogout={logout}
    onPasswordChanged={changed} notice={notice} onRetry={unavailable ? () => void check() : undefined} />;
  return <Dashboard key={user.id} user={user} initialSection={initialSection} logout={logout}
    onPasswordChanged={changed} onExpired={() => clear("Your session ended. Sign in to continue.")} />;
}

function Dashboard({ user, initialSection, logout, onPasswordChanged, onExpired }: {
  user: SessionUser; initialSection: Section; logout: () => Promise<void>;
  onPasswordChanged: () => void; onExpired: () => void;
}) {
  const t = useTranslation();
  const [section, setSection] = useState(initialSection);
  const [attendanceTab,setAttendanceTab]=useState<"clock"|"reports">();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [data, setData] = useState<{ employees: EmployeeItem[]; transactions: CustodyItem[]; logs: OvertimeItem[]; leaves: LeaveItem[] }>();
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const flashTimer = useRef<number | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const mobileDialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const can = permissions(user.role);
  const expireRef = useRef(onExpired);

  const notify = useCallback((type: "success" | "error", message: string) => {
    window.clearTimeout(flashTimer.current);
    setFeedback({ type, message });
    if (type === "success") flashTimer.current = window.setTimeout(() => setFeedback(null), 5000);
  }, []);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const responses = await Promise.all(["employees", "custody", "overtime", "leaves"].map(module =>
        fetch(`/api/${module}`, { signal: controller.signal })));
      if (responses.some(response => response.status === 401 || response.status === 403)) {
        expireRef.current();
        return;
      }
      if (!responses.every(response => response.ok)) throw new Error("Some records could not load.");
      const [employees, custody, overtime, leaves] = await Promise.all(responses.map(response => response.json()));
      if (!controller.signal.aborted) setData({ employees: employees.employees, transactions: custody.transactions, logs: overtime.logs, leaves: leaves.leaves });
    } catch {
      if (!controller.signal.aborted) notify("error", "Unable to load workspace data. Use Refresh to try again.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
    return () => {
      request.current?.abort();
      window.clearTimeout(flashTimer.current);
    };
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    async function verifySession() {
      if (document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/auth/session", { signal: controller.signal });
        if (response.ok && !(await response.json()).user && !controller.signal.aborted) expireRef.current();
      } catch {
        // A temporary network failure does not establish that the session ended.
      }
    }
    const timer = window.setInterval(verifySession, 60_000);
    document.addEventListener("visibilitychange", verifySession);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", verifySession);
    };
  }, []);

  useEffect(() => {
    if (mobileNav) mobileDialog.current?.showModal();
    else mobileDialog.current?.close();
  }, [mobileNav]);

  function select(next: Section, openNew = false) {
    if (next === "accounts" && !can.manage) return;
    const canOpen = next === "employees" || next === "custody" ? can.manage
      : next === "overtime" ? can.overtime : next === "leaves" && can.leave;
    setSection(next);
    if (next === "attendance") setAttendanceTab(undefined);
    setShowForm(openNew && canOpen);
    setQuery("");
    setStatus("");
    if (mobileNav) {
      mobileDialog.current?.close();
      setMobileNav(false);
      document.getElementById("workspace-title")?.focus();
    }
  }

  async function mutate(method: "POST" | "PATCH", url: string, body: unknown, success: string, reset?: () => void) {
    if (busy.current) return;
    busy.current = true;
    try {
      const response = await fetch(url, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (response.status === 401) {
        onExpired();
        return;
      }
      const result = await parseJsonSafe<{ error?: string }>(response, {});
      if (!response.ok) throw new Error(result.error ?? "Request failed.");
      reset?.();
      if (reset) setShowForm(false);
      notify("success", success);
      await load();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Request failed.");
    } finally {
      busy.current = false;
    }
  }

  const matching = <T extends { status: string; employee?: { fullName: string; employeeCode?: string } | null }>(
    list: T[], fields: (row: T) => (string | undefined)[],
  ) => list.filter(row => (status === "" || row.status === status) &&
    [row.employee?.fullName, row.employee?.employeeCode, ...fields(row)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));

  const menu = (compact: boolean) => nav.filter(item => item.id !== "accounts" || can.manage).map(({ id, label, icon: Icon }) => {
    const text = t(id === "employees" && user.role === "TECHNICIAN" ? "My profile" : label);
    return <button key={id} className="fmic-nav-item" aria-current={section === id ? "page" : undefined}
      aria-label={text} title={compact ? text : undefined} onClick={() => select(id)}>
      <Icon size={19} aria-hidden="true" />{!compact && <span>{text}</span>}
    </button>;
  });

  const title = t(section === "employees" && user.role === "TECHNICIAN" ? "My profile" : nav.find(item => item.id === section)?.label ?? "Overview");
  const fullProfile = data?.employees.find(employee => employee.id === user.id);
  const allowedOvertime = data?.employees.filter(employee => employee.isActive &&
    (can.manage || user.assignmentIds.includes(employee.id))) ?? [];
  const showFilters = ["custody", "overtime", "leaves"].includes(section);

  return <div className={`fmic-workspace ${collapsed ? "fmic-collapsed" : ""}`}>
    <a className="fmic-skip" href="#workspace-title">{t("Skip to content")}</a>
    <aside className="fmic-sidebar">
      <CompanyLogo className="fmic-sidebar-logo" />
      <nav aria-label={t("Workspace")}>{menu(collapsed)}</nav>
      <button className="fmic-nav-item mt-auto" title={collapsed ? t("Expand sidebar") : t("Collapse sidebar")}
        aria-label={collapsed ? t("Expand sidebar") : t("Collapse sidebar")} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
        {collapsed ? <PanelLeftOpen size={19} /> : <><PanelLeftClose size={19} /><span>{t("Collapse sidebar")}</span></>}
      </button>
    </aside>
    <dialog ref={mobileDialog} className="fmic-mobile-dialog" aria-label={t("Workspace navigation")} onCancel={() => setMobileNav(false)}>
      <div className="flex items-center justify-between gap-4">
        <CompanyLogo className="fmic-sidebar-logo" />
        <button className="fmic-icon-button" aria-label={t("Close navigation")} onClick={() => setMobileNav(false)}><X size={20} /></button>
      </div>
      <LanguageSwitch className="mt-5" />
      <nav className="mt-7" aria-label={t("Mobile workspace")}>{menu(false)}</nav>
    </dialog>
    <main className="min-w-0">
      <header className="fmic-topbar">
        {loading && <span className="fmic-progress" aria-hidden="true" />}
        <div className="flex min-w-0 items-center gap-3">
          <button className="fmic-icon-button fmic-mobile-toggle" aria-label={t("Open navigation")} aria-expanded={mobileNav} onClick={() => setMobileNav(true)}><Menu size={21} /></button>
          <div><p className="fmic-muted">{t("Workforce /")} {t(roleTitles[user.role])}</p>
            <h1 id="workspace-title" tabIndex={-1}>{title}</h1></div>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <LanguageSwitch className="hidden sm:inline-flex" />
          <button className="fmic-icon-button" onClick={() => void load()} title={t("Refresh")} aria-label={t("Refresh workspace")} disabled={loading}>
            <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
          </button>
          <button className="fmic-avatar" onClick={() => select("settings")} aria-label={t("My account")}>{initials(user.fullName)}</button>
          <button className="fmic-icon-button" aria-label={t("Sign out")} title={t("Sign out")} onClick={() => void logout().catch(() => notify("error", "Unable to sign out. Try again."))}><LogOut size={18} /></button>
        </div>
      </header>
      <div className="fmic-content">
        {feedback && <div className={`fmic-toast fmic-toast-${feedback.type}`} role={feedback.type === "error" ? "alert" : "status"}>
          {t(feedback.message)}<button className="fmic-icon-button" aria-label={t("Dismiss notification")} onClick={() => setFeedback(null)}><X size={16} /></button>
        </div>}
        {section === "settings" ? <Panel title={t("My account")} subtitle={`${user.employeeCode} · ${t(user.role)}`}>
          <p className="text-lg font-semibold">{user.fullName}</p>
          <p className="fmic-muted">{user.department}</p>
          {showPassword ? <div className="mt-4 max-w-md"><PasswordForm onDone={onPasswordChanged} onCancel={() => setShowPassword(false)} /></div> :
            <div className="mt-4 flex flex-wrap gap-3">
              <button className="fmic-primary" onClick={() => setShowPassword(true)}>{t("Change password")}</button>
              {fullProfile && <button className="fmic-secondary" onClick={() => setShowProfile(true)}>{t("View employee profile")}</button>}
            </div>}
        </Panel> : !data && loading ? <Skeleton /> : data && <div key={section} className="fmic-enter space-y-5" aria-busy={loading}>
          {section === "overview" && <>
            <section className="fmic-welcome">
              <div><p>{t(roleTitles[user.role])}</p><h2>{t("Welcome,")} {user.fullName.split(" ")[0]}.</h2>
                <p>{t(roleDescriptions[user.role])}</p></div>
              {can.manage ? <button className="fmic-primary" onClick={() => select("accounts")}>{t("Manage accounts")}</button>
                : user.role === "ACCOUNTING" ? <button className="fmic-primary" onClick={() => select("custody")}>{t("Open custody ledger")}</button>
                : user.role === "SUPERVISOR" ? <button className="fmic-primary" onClick={() => select("overtime", true)}>{t("Submit overtime")}</button>
                : <button className="fmic-primary" onClick={() => select("leaves", true)}>{t("Request leave")}</button>}
            </section>
            <AttendanceOverview role={user.role} open={(tab)=>{
              select("attendance");setAttendanceTab(tab);
            }} />
            <OverviewTab personal={user.role === "TECHNICIAN"} employees={data.employees} custodyList={data.transactions} overtimeList={data.logs}
              leavesList={data.leaves} onSelectTab={select} />
          </>}
          {section === "employees" && <EmployeesTab employees={data.employees} canManage={can.manage} showForm={showForm}
            setShowForm={setShowForm} onPostForm={(...args) => mutate("POST", ...args)} onRefresh={load} onNotify={notify} />}
          {showFilters && <div className="fmic-filter">
            <label className="fmic-search"><Search size={18} aria-hidden="true" /><input type="search" aria-label={t("Search {title}", { title })}
              placeholder={t("Search employee or details")} value={query} onChange={event => setQuery(event.target.value)} /></label>
            <label className="flex items-center gap-2"><span>{t("Status")}</span><select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">{t("All statuses")}</option>
              {["PENDING", "APPROVED", "REJECTED", ...(section === "custody" ? ["SETTLED"] : section === "overtime" ? ["PAID"] : [])].map(value =>
                <option value={value} key={value}>{t(value) === value ? value[0] + value.slice(1).toLowerCase() : t(value)}</option>)}
            </select></label>
          </div>}
          {section === "custody" && <CustodyTab custodyList={matching(data.transactions, row => [row.description, row.type])}
            employees={data.employees} canInvoice={can.invoice} canManage={can.manage} showForm={showForm} setShowForm={setShowForm}
            onPostForm={(...args) => mutate("POST", ...args)} onPatchStatus={(url, value, success) => mutate("PATCH", url, { status: value }, success)} onNotify={notify} />}
          {section === "overtime" && user.role !== "TECHNICIAN" && <button className="fmic-secondary"
            onClick={()=>{select("attendance");setAttendanceTab("reports");}}>{t("View attendance and overtime suggestions")}</button>}
          {section === "overtime" && <OvertimeTab overtimeList={matching(data.logs, row => [row.reason, row.date])}
            employees={data.employees} submitEmployees={allowedOvertime} canCreate={can.overtime} canManage={can.manage} showForm={showForm} setShowForm={setShowForm}
            onPostForm={(...args) => mutate("POST", ...args)} onPatchStatus={(url, value, success) => mutate("PATCH", url, { status: value }, success)}
            onRefresh={load} onNotify={notify} />}
          {section === "leaves" && <LeavesTab leaveList={matching(data.leaves, row => [row.reason, row.type, row.startDate])}
            employees={data.employees} canCreate={can.leave} canManage={can.manage} showForm={showForm} setShowForm={setShowForm}
            onPostForm={(...args) => mutate("POST", ...args)} onPatchStatus={(url, value, success) => mutate("PATCH", url, { status: value }, success)} />}
          {section === "attendance" && <Attendance user={user} employees={data.employees} notify={notify} initialTab={attendanceTab} />}
          {section === "reviews" && <PerformanceReviewsTab user={user} employees={data.employees} notify={notify} />}
          {section === "accounts" && can.manage && <AccountsTab employees={data.employees} ownId={user.id} notify={notify} />}
        </div>}
      </div>
    </main>
    {showProfile && fullProfile && <EmployeeProfile employee={fullProfile} onClose={() => setShowProfile(false)} />}
  </div>;
}
