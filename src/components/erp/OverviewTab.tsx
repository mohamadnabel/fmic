"use client";

import React, { useMemo } from "react";
import {
    ActiveTab,
    CustodyItem,
    EmployeeItem,
    LeaveItem,
    OvertimeItem,
    money,
} from "./types";

interface OverviewTabProps {
    employees?: EmployeeItem[];
    custodyList?: CustodyItem[];
    overtimeList?: OvertimeItem[];
    leavesList?: LeaveItem[];
    activeEmployees?: number;
    pendingCustody?: number;
    pendingOvertime?: number;
    pendingLeaves?: number;
    onSelectTab?: (tab: ActiveTab, openNewForm?: boolean) => void;
}

function calcLeaveDays(leave: LeaveItem): number {
    const anyLeave = leave as any;
    if (typeof anyLeave.days === "number" && !Number.isNaN(anyLeave.days)) {
        return anyLeave.days;
    }
    if (
        anyLeave.daysCount !== undefined &&
        !Number.isNaN(Number(anyLeave.daysCount))
    ) {
        return Number(anyLeave.daysCount);
    }
    if (leave.startDate && leave.endDate) {
        const start = new Date(leave.startDate);
        const end = new Date(leave.endDate);
        if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
            const diffMs = end.getTime() - start.getTime();
            const days = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
            return Math.max(1, days);
        }
    }
    return 1;
}

export default function OverviewTab({
    employees = [],
    custodyList = [],
    overtimeList = [],
    leavesList = [],
    activeEmployees,
    pendingCustody,
    pendingOvertime,
    pendingLeaves,
    onSelectTab,
}: OverviewTabProps) {
    const activeEmployeeRows = useMemo(
        () => employees.filter((e) => e.isActive !== false),
        [employees]
    );

    const activeEmployeesCount = activeEmployees ?? activeEmployeeRows.length;

    const pendingCustodyCount =
        pendingCustody ??
        custodyList.filter((c) => String(c.status || "").toUpperCase() === "PENDING")
            .length;

    const pendingOvertimeCount =
        pendingOvertime ??
        overtimeList.filter(
            (o) => String(o.status || "").toUpperCase() === "PENDING"
        ).length;

    const pendingLeavesCount =
        pendingLeaves ??
        leavesList.filter((l) => String(l.status || "").toUpperCase() === "PENDING")
            .length;

    const custodyByEmployee = useMemo(() => {
        const map = new Map<
            string,
            {
                employeeId: string;
                name: string;
                pendingCount: number;
                totalAmount: number;
            }
        >();

        for (const item of custodyList) {
            const empId = item.employeeId || item.employee?.id || "unassigned";
            const name =
                item.employee?.fullName ||
                employees.find((e) => e.id === empId)?.fullName ||
                empId;

            const entry = map.get(empId) ?? {
                employeeId: empId,
                name,
                pendingCount: 0,
                totalAmount: 0,
            };

            if (String(item.status || "").toUpperCase() === "PENDING") {
                entry.pendingCount += 1;
            }

            const amt = Number(item.amount || 0);
            if (!Number.isNaN(amt)) {
                entry.totalAmount += amt;
            }

            map.set(empId, entry);
        }

        return Array.from(map.values());
    }, [custodyList, employees]);

    const overtimeByEmployee = useMemo(() => {
        const map = new Map<
            string,
            {
                employeeId: string;
                name: string;
                totalHours: number;
                pendingCount: number;
            }
        >();

        for (const item of overtimeList) {
            const statusUpper = String(item.status || "").toUpperCase();
            if (statusUpper === "REJECTED") continue;

            const empId = item.employeeId || item.employee?.id || "unassigned";
            const name =
                item.employee?.fullName ||
                employees.find((e) => e.id === empId)?.fullName ||
                empId;

            const entry = map.get(empId) ?? {
                employeeId: empId,
                name,
                totalHours: 0,
                pendingCount: 0,
            };

            const hrs = Number(item.hours || 0);
            if (!Number.isNaN(hrs)) {
                entry.totalHours += hrs;
            }
            if (statusUpper === "PENDING") {
                entry.pendingCount += 1;
            }

            map.set(empId, entry);
        }

        return Array.from(map.values());
    }, [overtimeList, employees]);

    const leavesByEmployee = useMemo(() => {
        const map = new Map<
            string,
            {
                employeeId: string;
                name: string;
                totalDays: number;
                pendingCount: number;
            }
        >();

        for (const item of leavesList) {
            const statusUpper = String(item.status || "").toUpperCase();
            if (statusUpper === "REJECTED") continue;

            const empId = item.employeeId || item.employee?.id || "unassigned";
            const name =
                item.employee?.fullName ||
                employees.find((e) => e.id === empId)?.fullName ||
                empId;

            const entry = map.get(empId) ?? {
                employeeId: empId,
                name,
                totalDays: 0,
                pendingCount: 0,
            };

            entry.totalDays += calcLeaveDays(item);
            if (statusUpper === "PENDING") {
                entry.pendingCount += 1;
            }

            map.set(empId, entry);
        }

        return Array.from(map.values());
    }, [leavesList, employees]);

    return (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* 1. Active Employees */}
            <div
                onClick={() => onSelectTab?.("employees")}
                className={`flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm ${onSelectTab ? "cursor-pointer transition-all hover:border-teal-200 hover:shadow-md" : ""
                    }`}
            >
                <div>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-sm font-medium text-slate-500">
                                Active employees
                            </p>
                            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                                {activeEmployeesCount}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">Current workforce</p>
                        </div>
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-sm font-bold text-emerald-700">
                            EMP
                        </div>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            By employee
                        </p>
                        {activeEmployeeRows.length > 0 ? (
                            <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
                                {activeEmployeeRows.map((emp) => (
                                    <li
                                        key={emp.id}
                                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/80 px-2.5 py-1.5"
                                    >
                                        <span className="truncate font-medium text-slate-700">
                                            {emp.fullName}
                                        </span>
                                        <span className="shrink-0 text-[11px] text-slate-500">
                                            {emp.department || emp.role || "Active"}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-slate-400">No active employees</p>
                        )}
                    </div>
                </div>
            </div>

            {/* 2. Custody Approvals */}
            <div
                onClick={() => onSelectTab?.("custody")}
                className={`flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm ${onSelectTab ? "cursor-pointer transition-all hover:border-teal-200 hover:shadow-md" : ""
                    }`}
            >
                <div>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-sm font-medium text-slate-500">
                                Custody approvals
                            </p>
                            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                                {pendingCustodyCount}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">Awaiting your review</p>
                        </div>
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-sm font-bold text-amber-700">
                            SAR
                        </div>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            By employee
                        </p>
                        {custodyByEmployee.length > 0 ? (
                            <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
                                {custodyByEmployee.map((row) => (
                                    <li
                                        key={row.employeeId}
                                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/80 px-2.5 py-1.5"
                                    >
                                        <span className="truncate font-medium text-slate-700">
                                            {row.name}
                                        </span>
                                        <span className="shrink-0 font-semibold tabular-nums text-slate-800">
                                            {money(row.totalAmount, false)}
                                            {row.pendingCount > 0 ? ` (${row.pendingCount} pending)` : ""}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-slate-400">No custody records</p>
                        )}
                    </div>
                </div>
            </div>

            {/* 3. Overtime Approvals */}
            <div
                onClick={() => onSelectTab?.("overtime")}
                className={`flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm ${onSelectTab ? "cursor-pointer transition-all hover:border-teal-200 hover:shadow-md" : ""
                    }`}
            >
                <div>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-sm font-medium text-slate-500">
                                Overtime approvals
                            </p>
                            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                                {pendingOvertimeCount}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">Awaiting your review</p>
                        </div>
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-sm font-bold text-blue-700">
                            OT
                        </div>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Total hours by employee
                        </p>
                        {overtimeByEmployee.length > 0 ? (
                            <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
                                {overtimeByEmployee.map((row) => (
                                    <li
                                        key={row.employeeId}
                                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/80 px-2.5 py-1.5"
                                    >
                                        <span className="truncate font-medium text-slate-700">
                                            {row.name}
                                        </span>
                                        <span className="shrink-0 font-semibold tabular-nums text-teal-700">
                                            {row.totalHours}h
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-slate-400">No overtime hours logged</p>
                        )}
                    </div>
                </div>
            </div>

            {/* 4. Leave Requests */}
            <div
                onClick={() => onSelectTab?.("leaves")}
                className={`flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm ${onSelectTab ? "cursor-pointer transition-all hover:border-teal-200 hover:shadow-md" : ""
                    }`}
            >
                <div>
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-sm font-medium text-slate-500">
                                Leave requests
                            </p>
                            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                                {pendingLeavesCount}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">Awaiting your review</p>
                        </div>
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-purple-50 text-sm font-bold text-purple-700">
                            LV
                        </div>
                    </div>

                    <div className="mt-4 border-t border-slate-100 pt-3">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Leave days by employee
                        </p>
                        {leavesByEmployee.length > 0 ? (
                            <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
                                {leavesByEmployee.map((row) => (
                                    <li
                                        key={row.employeeId}
                                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/80 px-2.5 py-1.5"
                                    >
                                        <span className="truncate font-medium text-slate-700">
                                            {row.name}
                                        </span>
                                        <span className="shrink-0 font-semibold tabular-nums text-purple-700">
                                            {row.totalDays} {row.totalDays === 1 ? "day" : "days"}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-slate-400">No leave requests</p>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}