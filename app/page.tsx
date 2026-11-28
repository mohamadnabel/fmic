"use client";

import React, { useEffect, useMemo, useState } from "react";
import CustodyTab from "../src/components/erp/CustodyTab";
import EmployeesTab from "../src/components/erp/EmployeesTab";
import LeavesTab from "../src/components/erp/LeavesTab";
import OvertimeTab from "../src/components/erp/OvertimeTab";
import OverviewTab from "../src/components/erp/OverviewTab";
import {
  ActiveTab,
  CustodyItem,
  EmployeeItem,
  LeaveItem,
  OvertimeItem,
  parseJsonSafe,
} from "../src/components/erp/types";

export default function ErpDashboardPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [custodyList, setCustodyList] = useState<CustodyItem[]>([]);
  const [overtimeList, setOvertimeList] = useState<OvertimeItem[]>([]);
  const [leaveList, setLeaveList] = useState<LeaveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  function notify(type: "success" | "error", message: string) {
    setFeedback({ type, message });
    window.setTimeout(() => setFeedback(null), 5000);
  }

  function selectTab(tab: ActiveTab, openNewForm = false) {
    setActiveTab(tab);
    setShowForm(openNewForm);
  }

  async function loadAllData() {
    setLoading(true);
    try {
      const [empRes, cusRes, otRes, lvRes] = await Promise.all([
        fetch("/api/employees"),
        fetch("/api/custody"),
        fetch("/api/overtime"),
        fetch("/api/leaves"),
      ]);
      const [empData, cusData, otData, lvData] = await Promise.all([
        parseJsonSafe<{ employees?: EmployeeItem[]; error?: string }>(empRes, {}),
        parseJsonSafe<{
          transactions?: CustodyItem[];
          custody?: CustodyItem[];
          error?: string;
        }>(cusRes, {}),
        parseJsonSafe<{ logs?: OvertimeItem[]; error?: string }>(otRes, {}),
        parseJsonSafe<{ leaves?: LeaveItem[]; error?: string }>(lvRes, {}),
      ]);

      const errors = [
        !empRes.ok ? empData.error || `Employees (${empRes.status})` : null,
        !cusRes.ok ? cusData.error || `Custody (${cusRes.status})` : null,
        !otRes.ok ? otData.error || `Overtime (${otRes.status})` : null,
        !lvRes.ok ? lvData.error || `Leaves (${lvRes.status})` : null,
      ].filter(Boolean);

      setEmployees(empData.employees ?? []);
      setCustodyList(cusData.transactions ?? cusData.custody ?? []);
      setOvertimeList(otData.logs ?? []);
      setLeaveList(lvData.leaves ?? []);

      if (errors.length) {
        notify("error", `Some data could not load: ${errors.join(", ")}`);
      }
    } catch (error) {
      console.error(error);
      notify("error", "Unable to load workspace data. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAllData();
  }, []);

  const stats = useMemo(
    () => ({
      activeEmployees: employees.filter((e) => e.isActive !== false).length,
      pendingCustody: custodyList.filter(
        (x) => x.status?.toUpperCase() === "PENDING"
      ).length,
      pendingOvertime: overtimeList.filter(
        (x) => x.status?.toUpperCase() === "PENDING"
      ).length,
      pendingLeaves: leaveList.filter(
        (x) => x.status?.toUpperCase() === "PENDING"
      ).length,
    }),
    [employees, custodyList, overtimeList, leaveList]
  );

  async function postForm(
    url: string,
    body: unknown,
    success: string,
    reset: () => void
  ) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await parseJsonSafe<{ error?: string }>(res, {});
      if (!res.ok) throw new Error(data.error || "Request failed");
      reset();
      notify("success", success);
      setShowForm(false);
      await loadAllData();
    } catch (e) {
      notify("error", e instanceof Error ? e.message : "Request failed");
    }
  }

  async function patchStatus(url: string, status: string, success: string) {
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await parseJsonSafe<{ error?: string }>(res, {});
      if (!res.ok) throw new Error(data.error || "Update failed");
      notify("success", success);
      await loadAllData();
    } catch (e) {
      notify("error", e instanceof Error ? e.message : "Update failed");
    }
  }

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: string;
    count?: number;
  }[] = [
      { id: "overview", label: "Overview", icon: "◫" },
      { id: "employees", label: "Employees", icon: "♙" },
      {
        id: "custody",
        label: "Custody & Expenses",
        icon: "▤",
        count: stats.pendingCustody,
      },
      {
        id: "overtime",
        label: "Overtime",
        icon: "◷",
        count: stats.pendingOvertime,
      },
      {
        id: "leaves",
        label: "Leave requests",
        icon: "▣",
        count: stats.pendingLeaves,
      },
    ];

  const pageTitle =
    navItems.find((n) => n.id === activeTab)?.label || "Overview";

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-teal-50/30 text-slate-900">
      <style>{`
        @keyframes tabEnter {
          0% {
            opacity: 0;
            transform: translateY(10px) scale(0.992);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes drawerSlide {
          0% {
            opacity: 0;
            transform: translateX(-10px);
          }
          100% {
            opacity: 1;
            transform: translateX(0);
          }
        }
        .animate-tab-enter {
          animation: tabEnter 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .animate-drawer-slide {
          animation: drawerSlide 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
      `}</style>

      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 border-r border-slate-200/80 bg-white/95 p-5 backdrop-blur lg:flex lg:flex-col">
          <div className="group flex items-center gap-3 px-1">
            <img
              src="/fmic.jpg"
              alt="FMIC logo"
              className="h-10 w-10 shrink-0 rounded-xl object-contain shadow-sm transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3"
              onError={(e) => {
                const target = e.currentTarget;
                target.style.display = "none";
                const fallback = target.nextElementSibling as HTMLElement | null;
                if (fallback) fallback.style.display = "grid";
              }}
            />
            <div className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-teal-600 to-teal-800 font-bold text-white shadow-sm">
              W
            </div>
            <div>
              <p className="font-bold tracking-tight text-slate-900">
                Workforce
              </p>
              <p className="text-xs text-slate-400">Operations</p>
            </div>
          </div>

          <p className="mb-3 mt-9 px-2 text-[11px] font-bold uppercase tracking-[.15em] text-slate-400">
            Workspace
          </p>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id, false)}
                  className={`group relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-all duration-200 active:scale-[0.98] ${active
                    ? "bg-teal-50/90 font-semibold text-teal-800 shadow-2xs"
                    : "text-slate-600 hover:translate-x-0.5 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                >
                  <span
                    className={`h-5 w-1 rounded-full bg-teal-600 transition-all duration-200 ${active
                      ? "opacity-100 scale-y-100"
                      : "opacity-0 scale-y-0 group-hover:opacity-40 group-hover:scale-y-75"
                      }`}
                  />
                  <span
                    className={`text-lg transition-transform duration-200 ${active
                      ? "scale-110 text-teal-700"
                      : "group-hover:scale-110"
                      }`}
                  >
                    {item.icon}
                  </span>
                  <span className="flex-1">{item.label}</span>
                  {!!item.count && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 transition-transform duration-200 group-hover:scale-105">
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto rounded-2xl border border-slate-200/70 bg-gradient-to-b from-slate-50 to-teal-50/30 p-4 transition-all duration-200 hover:border-teal-200/80 hover:shadow-xs">
            <p className="text-sm font-semibold text-slate-800">Need help?</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              Contact your HR administrator for account or policy support.
            </p>
            <button
              type="button"
              onClick={() =>
                notify("success", "HR policy & support workspace active.")
              }
              className="mt-3 inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-teal-700 transition-all duration-150 hover:translate-x-0.5 hover:text-teal-800"
            >
              Help center <span>↗</span>
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
            <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-7">
              <div key={`hdr-${activeTab}`} className="animate-tab-enter">
                <p className="text-xs text-slate-400">Workspace / {pageTitle}</p>
                <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  {activeTab === "overview" ? "Hello 👋" : pageTitle}
                </h1>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={loadAllData}
                  title="Refresh"
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:bg-slate-50 hover:shadow-xs active:scale-95"
                >
                  <span
                    className={`inline-block transition-transform duration-300 ${loading ? "animate-spin text-teal-700" : ""
                      }`}
                  >
                    ↻
                  </span>{" "}
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <div className="hidden h-9 w-9 place-items-center rounded-full bg-teal-100 text-sm font-bold text-teal-800 ring-2 ring-white shadow-2xs transition-transform duration-200 hover:scale-105 sm:grid">
                  HR
                </div>
              </div>
            </div>

            <div className="flex gap-1.5 overflow-x-auto px-4 pb-3 lg:hidden">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id, false)}
                  className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-all duration-200 active:scale-95 ${activeTab === item.id
                    ? "bg-teal-700 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                    }`}
                >
                  {item.label}
                  {item.count ? ` · ${item.count}` : ""}
                </button>
              ))}
            </div>
          </header>

          <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-7">
            {feedback && (
              <div
                className={`animate-tab-enter flex items-center justify-between rounded-xl border px-4 py-3 text-sm shadow-sm ${feedback.type === "success"
                  ? "border-emerald-200 bg-emerald-50/95 text-emerald-800"
                  : "border-rose-200 bg-rose-50/95 text-rose-800"
                  }`}
              >
                <span className="font-medium">{feedback.message}</span>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="ml-4 cursor-pointer rounded-md px-1.5 py-0.5 font-bold transition-colors hover:bg-black/5"
                >
                  ×
                </button>
              </div>
            )}

            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-16 text-center text-slate-500 shadow-sm">
                <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-teal-600" />
                Loading workspace…
              </div>
            ) : (
              <div key={activeTab} className="animate-tab-enter">
                {activeTab === "overview" && (
                  <OverviewTab
                    activeEmployees={stats.activeEmployees}
                    pendingCustody={stats.pendingCustody}
                    pendingOvertime={stats.pendingOvertime}
                    pendingLeaves={stats.pendingLeaves}
                    onSelectTab={selectTab}
                    employees={employees}
                    custodyList={custodyList}
                    overtimeList={overtimeList}
                    leavesList={leaveList}
                  />
                )}

                {activeTab === "employees" && (
                  <EmployeesTab
                    employees={employees}
                    showForm={showForm}
                    setShowForm={setShowForm}
                    onPostForm={postForm}
                    onRefresh={loadAllData}
                    onNotify={notify}
                  />
                )}

                {activeTab === "custody" && (
                  <CustodyTab
                    custodyList={custodyList}
                    employees={employees}
                    showForm={showForm}
                    setShowForm={setShowForm}
                    onPostForm={postForm}
                    onPatchStatus={patchStatus}
                    onNotify={notify}
                  />
                )}

                {activeTab === "overtime" && (
                  <OvertimeTab
                    overtimeList={overtimeList}
                    employees={employees}
                    showForm={showForm}
                    setShowForm={setShowForm}
                    onPostForm={postForm}
                    onPatchStatus={patchStatus}
                    onRefresh={loadAllData}
                    onNotify={notify}
                  />
                )}

                {activeTab === "leaves" && (
                  <LeavesTab
                    leaveList={leaveList}
                    employees={employees}
                    showForm={showForm}
                    setShowForm={setShowForm}
                    onPostForm={postForm}
                    onPatchStatus={patchStatus}
                  />
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}