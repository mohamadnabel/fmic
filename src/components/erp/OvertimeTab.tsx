"use client";

import { useTranslation } from "./Language";

import React, { useEffect, useMemo, useState } from "react";
import {
    EmployeeItem,
    EmptyState,
    Field,
    OvertimeItem,
    Panel,
    StatusBadge,
    TableActions,
    dateLabel,
    initials,
    inputClass,
    money,
    parseJsonSafe,
    primaryBtnClass,
} from "./types";

interface OvertimeTabProps {
    overtimeList: OvertimeItem[];
    employees: EmployeeItem[];
    submitEmployees: EmployeeItem[];
    canManage: boolean;
    canCreate: boolean;
    showForm: boolean;
    setShowForm: React.Dispatch<React.SetStateAction<boolean>>;
    onPostForm: (
        url: string,
        body: unknown,
        success: string,
        reset: () => void
    ) => Promise<void>;
    onPatchStatus: (url: string, status: string, success: string) => Promise<void>;
    onRefresh?: () => Promise<void>;
    onNotify?: (type: "success" | "error", message: string) => void;
}

export default function OvertimeTab({
    overtimeList,
    employees,
    submitEmployees,
    canManage,
    canCreate,
    showForm,
    setShowForm,
    onPostForm,
    onPatchStatus,
    onRefresh,
    onNotify,
}: OvertimeTabProps) {
    const t = useTranslation();
    const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
    const [employeeSearch, setEmployeeSearch] = useState("");
    const [otDate, setOtDate] = useState("");
    const [otHours, setOtHours] = useState("");
    const [otMultiplier, setOtMultiplier] = useState("1.5");
    const [otReason, setOtReason] = useState("");
    const [submittingBulk, setSubmittingBulk] = useState(false);
    const [markingAllPaid, setMarkingAllPaid] = useState(false);

    useEffect(() => {
        const today = new Date().toISOString().slice(0, 10);
        setOtDate((prev) => prev || today);
    }, []);

    const unpaidItems = useMemo(
        () =>
            overtimeList.filter((item) => {
                const st = String(item.status || "").toUpperCase();
                return st === "PENDING" || st === "APPROVED";
            }),
        [overtimeList]
    );

    const filteredEmployees = useMemo(() => {
        const q = employeeSearch.trim().toLowerCase();
        if (!q) return submitEmployees;
        return submitEmployees.filter((e) =>
            `${e.fullName} ${e.employeeCode} ${e.department || ""} ${e.jobTitle || ""}`
                .toLowerCase()
                .includes(q)
        );
    }, [submitEmployees, employeeSearch]);

    function toggleEmployee(id: string) {
        setSelectedEmployeeIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
    }

    function handleSelectAllVisible() {
        const visibleIds = filteredEmployees.map((e) => e.id);
        setSelectedEmployeeIds((prev) => {
            const allSelected =
                visibleIds.length > 0 && visibleIds.every((id) => prev.includes(id));
            if (allSelected) {
                return prev.filter((id) => !visibleIds.includes(id));
            }
            return Array.from(new Set([...prev, ...visibleIds]));
        });
    }

    async function handleOvertimeSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (selectedEmployeeIds.length === 0) {
            onNotify?.("error", "Please select at least one employee.");
            return;
        }

        const payloadBase = {
            date: otDate,
            hours: Number(otHours),
            multiplier: Number(otMultiplier || 1.5),
            reason: otReason,
        };

        if (selectedEmployeeIds.length === 1 && !onRefresh) {
            await onPostForm(
                "/api/overtime",
                { ...payloadBase, employeeId: selectedEmployeeIds[0] },
                "Overtime submitted for review.",
                () => {
                    setSelectedEmployeeIds([]);
                    setOtHours("");
                    setOtReason("");
                }
            );
            return;
        }

        setSubmittingBulk(true);
        let successCount = 0;
        const failedNames: string[] = [];

        try {
            for (const empId of selectedEmployeeIds) {
                const emp = employees.find((item) => item.id === empId);
                const res = await fetch("/api/overtime", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ...payloadBase, employeeId: empId }),
                });
                await parseJsonSafe<{ error?: string }>(res, {});
                if (res.ok) {
                    successCount += 1;
                } else {
                    failedNames.push(emp?.fullName || empId);
                }
            }

            if (successCount > 0) {
                setSelectedEmployeeIds([]);
                setOtHours("");
                setOtReason("");
                setShowForm(false);
                await onRefresh?.();
            }

            if (failedNames.length === 0) {
                onNotify?.(
                    "success",
                    successCount === 1
                        ? "Overtime submitted for review."
                        : t("Overtime submitted for {count} employees.", { count: successCount })
                );
            } else if (successCount > 0) {
                onNotify?.(
                    "error",
                    `Submitted for ${successCount}, failed for: ${failedNames.join(", ")}.`
                );
            } else {
                onNotify?.(
                    "error",
                    t("Failed to submit overtime for: {names}.", { names: failedNames.join(", ") })
                );
            }
        } finally {
            setSubmittingBulk(false);
        }
    }

    async function handleMarkAllPaid() {
        if (unpaidItems.length === 0 || markingAllPaid) return;

        const confirmed = window.confirm(
            t(unpaidItems.length === 1 ? "Mark 1 overtime record as paid?" : "Mark {count} overtime records as paid?", { count: unpaidItems.length })
        );
        if (!confirmed) return;

        setMarkingAllPaid(true);
        let paidCount = 0;
        let failedCount = 0;

        try {
            for (const item of unpaidItems) {
                const res = await fetch(`/api/overtime/${item.id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ status: "PAID" }),
                });
                if (res.ok) {
                    paidCount += 1;
                } else {
                    failedCount += 1;
                }
            }

            if (paidCount > 0) {
                await onRefresh?.();
            }

            if (failedCount === 0) {
                onNotify?.(
                    "success",
                    t(paidCount === 1 ? "Marked 1 overtime record as paid." : "Marked {count} overtime records as paid.", { count: paidCount })
                );
            } else if (paidCount > 0) {
                onNotify?.(
                    "error",
                    t("Marked {paid} as paid, but {failed} failed.", { paid: paidCount, failed: failedCount })
                );
            } else {
                onNotify?.("error", "Failed to mark overtime records as paid.");
            }
        } finally {
            setMarkingAllPaid(false);
        }
    }

    const employeeOvertimeSummary = useMemo(() => {
        const map = new Map<
            string,
            {
                employeeId: string;
                employeeName: string;
                employeeCode?: string;
                totalHours: number;
                totalMoney: number;
                paidMoney: number;
                remainingMoney: number;
            }
        >();

        for (const item of overtimeList) {
            const statusUpper = String(item.status || "").toUpperCase();
            if (statusUpper === "REJECTED") continue;

            const empId = item.employeeId || item.employee?.id || "unassigned";
            const empName =
                item.employee?.fullName ||
                employees.find((e) => e.id === empId)?.fullName ||
                empId;
            const empCode =
                item.employee?.employeeCode ||
                employees.find((e) => e.id === empId)?.employeeCode;

            const current = map.get(empId) ?? {
                employeeId: empId,
                employeeName: empName,
                employeeCode: empCode,
                totalHours: 0,
                totalMoney: 0,
                paidMoney: 0,
                remainingMoney: 0,
            };

            const hrs = Number(item.hours || 0);
            const pay = Number(item.calculatedPay || 0);

            if (!Number.isNaN(hrs)) current.totalHours += hrs;
            if (!Number.isNaN(pay)) {
                current.totalMoney += pay;
                if (statusUpper === "PAID") {
                    current.paidMoney += pay;
                }
            }

            current.remainingMoney = Math.max(0, current.totalMoney - current.paidMoney);
            map.set(empId, current);
        }

        return Array.from(map.values());
    }, [overtimeList, employees]);

    const allVisibleSelected =
        filteredEmployees.length > 0 &&
        filteredEmployees.every((e) => selectedEmployeeIds.includes(e.id));

    const summaryCount = employeeOvertimeSummary.length;
    const summaryGridClass =
        summaryCount === 1
            ? "grid grid-cols-1 gap-3 sm:gap-4"
            : summaryCount === 2
                ? "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4"
                : summaryCount <= 6
                    ? "grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3"
                    : "grid grid-cols-1 gap-3 sm:gap-4 xl:grid-flow-col xl:grid-rows-2 xl:auto-cols-[calc((100%-2rem)/3)] xl:overflow-x-auto xl:pb-2";

    function renderItemActions(x: OvertimeItem) {
        if (!canManage) return null;
        const statusUpper = String(x.status || "").toUpperCase();
        return (
            <div className="flex flex-wrap items-center justify-end gap-2">
                {statusUpper === "PENDING" && (
                    <TableActions
                        approve={() =>
                            onPatchStatus(
                                `/api/overtime/${x.id}`,
                                "APPROVED",
                                "Overtime approved."
                            )
                        }
                        reject={() =>
                            onPatchStatus(
                                `/api/overtime/${x.id}`,
                                "REJECTED",
                                "Overtime rejected."
                            )
                        }
                    />
                )}
                {(statusUpper === "PENDING" || statusUpper === "APPROVED") && (
                    <button
                        type="button"
                        onClick={() =>
                            onPatchStatus(
                                `/api/overtime/${x.id}`,
                                "PAID",
                                "Overtime marked as paid."
                            )
                        }
                        className="cursor-pointer rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:bg-teal-700 active:scale-95"
                    >
                        {t("Mark paid")}
                    </button>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-4 sm:space-y-6">
            {/* Per-Employee Overtime Summary */}
            {summaryCount > 0 && (
                <div className={summaryGridClass}>
                    {employeeOvertimeSummary.map((emp) => {
                        const isSettled = emp.remainingMoney === 0 && emp.totalMoney > 0;
                        return (
                            <div
                                key={emp.employeeId}
                                className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition-all duration-200 hover:border-teal-200 hover:shadow-md sm:p-5"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                                    <div className="flex min-w-0 items-center gap-2.5">
                                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-teal-50 text-xs font-bold text-teal-800">
                                            {initials(emp.employeeName)}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-bold text-slate-900">
                                                {emp.employeeName}
                                            </p>
                                            {emp.employeeCode && (
                                                <p className="truncate text-[11px] text-slate-400">
                                                    {emp.employeeCode}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                    <span
                                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${isSettled
                                            ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                                            : "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200"
                                            }`}
                                    >
                                        {isSettled ? t("Paid in full") : t("Unpaid balance")}
                                    </span>
                                </div>

                                <div className="mt-3.5 grid grid-cols-3 gap-1.5 text-center sm:mt-4 sm:gap-2.5">
                                    <div className="min-w-0 rounded-xl border border-slate-200/80 bg-slate-50/80 px-1.5 py-2 sm:px-2.5 sm:py-2.5">
                                        <p className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400 sm:text-[10px]">
                                            {t("Total hours")}
                                        </p>
                                        <p className="mt-0.5 truncate text-xs font-bold tabular-nums text-slate-900 sm:text-sm">
                                            {emp.totalHours}{t("h")}
                                        </p>
                                    </div>

                                    <div className="min-w-0 rounded-xl border border-amber-200/70 bg-amber-50/40 px-1.5 py-2 sm:px-2.5 sm:py-2.5">
                                        <p className="truncate text-[9px] font-bold uppercase tracking-wider text-amber-700 sm:text-[10px]">
                                            {t("Total money")}
                                        </p>
                                        <p className="mt-0.5 truncate text-[11px] font-bold tabular-nums text-slate-900 sm:text-sm">
                                            {money(emp.totalMoney)}
                                        </p>
                                    </div>

                                    <div
                                        className={`min-w-0 rounded-xl border px-1.5 py-2 sm:px-2.5 sm:py-2.5 ${emp.remainingMoney === 0
                                            ? "border-emerald-200/80 bg-emerald-50/40"
                                            : "border-rose-200/80 bg-rose-50/50"
                                            }`}
                                    >
                                        <p
                                            className={`truncate text-[9px] font-bold uppercase tracking-wider sm:text-[10px] ${emp.remainingMoney === 0
                                                ? "text-emerald-700"
                                                : "text-rose-700"
                                                }`}
                                        >
                                            {t("Remaining")}
                                        </p>
                                        <p
                                            className={`mt-0.5 truncate text-[11px] font-bold tabular-nums sm:text-sm ${emp.remainingMoney === 0
                                                ? "text-emerald-700"
                                                : "text-rose-700"
                                                }`}
                                        >
                                            {money(emp.remainingMoney)}
                                        </p>
                                    </div>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center justify-between gap-1 text-xs text-slate-500">
                                    <span>{t("Paid:")} {money(emp.paidMoney)}</span>
                                    <span>{t("Remaining:")} {money(emp.remainingMoney)}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Submit Form + Overtime Records */}
            <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                {showForm && (
                    <div className="animate-drawer-slide">
                        <Panel
                            title={t("Submit overtime")}
                            subtitle={t("Log hours for one or multiple team members")}
                        >
                            <form className="space-y-4" onSubmit={handleOvertimeSubmit}>
                                <div className="space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-sm font-medium text-slate-700">
                                            {t("Employees (")}{selectedEmployeeIds.length} {t("selected)")}
                                        </span>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={handleSelectAllVisible}
                                                className="cursor-pointer text-xs font-semibold text-teal-700 hover:underline"
                                            >
                                                {allVisibleSelected ? t("Unselect all") : t("Select all")}
                                            </button>
                                            {selectedEmployeeIds.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedEmployeeIds([])}
                                                    className="cursor-pointer text-xs font-medium text-slate-400 hover:text-slate-600"
                                                >
                                                    {t("Clear")}
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    <input
                                        type="search"
                                        value={employeeSearch}
                                        onChange={(e) => setEmployeeSearch(e.target.value)}
                                        placeholder={t("Filter by name, code, or department...")}
                                        className={inputClass}
                                    />

                                    <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                                        {filteredEmployees.map((emp) => {
                                            const checked = selectedEmployeeIds.includes(emp.id);
                                            return (
                                                <label
                                                    key={emp.id}
                                                    className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm transition-colors ${checked
                                                        ? "bg-teal-50/70 text-teal-950"
                                                        : "hover:bg-slate-50 text-slate-700"
                                                        }`}
                                                >
                                                    <div className="flex min-w-0 items-center gap-2.5">
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => toggleEmployee(emp.id)}
                                                            className="h-4 w-4 shrink-0 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                                                        />
                                                        <div className="min-w-0">
                                                            <p className="truncate font-medium">
                                                                {emp.fullName}
                                                            </p>
                                                            <p className="truncate text-xs text-slate-400">
                                                                {emp.employeeCode}
                                                                {emp.department ? ` · ${emp.department}` : ""}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </label>
                                            );
                                        })}
                                        {filteredEmployees.length === 0 && (
                                            <p className="px-3 py-4 text-center text-xs text-slate-400">
                                                {t("No matching employees")}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <Field label={t("Date")}>
                                        <input
                                            required
                                            type="date"
                                            className={inputClass}
                                            value={otDate}
                                            onChange={(e) => setOtDate(e.target.value)}
                                        />
                                    </Field>
                                    <Field label={t("Hours")}>
                                        <input
                                            required
                                            min=".5"
                                            step=".5"
                                            type="number"
                                            className={inputClass}
                                            value={otHours}
                                            onChange={(e) => setOtHours(e.target.value)}
                                        />
                                    </Field>
                                </div>

                                {canManage && <Field label={t("Multiplier")}>
                                    <input
                                        type="number"
                                        min="1"
                                        step=".1"
                                        className={inputClass}
                                        value={otMultiplier}
                                        onChange={(e) => setOtMultiplier(e.target.value)}
                                    />
                                </Field>}

                                <Field label={t("Reason")}>
                                    <textarea dir="auto"
                                        required
                                        rows={3}
                                        className={inputClass}
                                        value={otReason}
                                        onChange={(e) => setOtReason(e.target.value)}
                                        placeholder={t("Explain why overtime was required")}
                                    />
                                </Field>

                                <button
                                    type="submit"
                                    disabled={submittingBulk}
                                    className={`w-full ${primaryBtnClass} disabled:opacity-60`}
                                >
                                    {submittingBulk
                                        ? t("Submitting...")
                                        : selectedEmployeeIds.length > 1
                                            ? t("Submit for {count} employees", { count: selectedEmployeeIds.length })
                                            : t("Submit overtime")}
                                </button>
                            </form>
                        </Panel>
                    </div>
                )}

                <div className={showForm ? "xl:col-span-2" : "xl:col-span-3"}>
                    <Panel
                        title={t("Overtime records")}
                        subtitle={t("{count} entries", { count: overtimeList.length })}
                        action={
                            <div className="flex flex-wrap items-center gap-2">
                                {canManage && unpaidItems.length > 0 && (
                                    <button
                                        type="button"
                                        disabled={markingAllPaid}
                                        onClick={handleMarkAllPaid}
                                        className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:bg-emerald-100 active:translate-y-0 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 sm:px-3.5 sm:py-2.5 sm:text-sm"
                                    >
                                        {markingAllPaid
                                            ? t("Marking paid...")
                                            : t("Mark all as paid ({count})", { count: unpaidItems.length })}
                                    </button>
                                )}
                                {canCreate && <button
                                    type="button"
                                    onClick={() => setShowForm((prev) => !prev)}
                                    className={`${primaryBtnClass} text-xs sm:text-sm`}
                                >
                                    {showForm ? t("Close form") : t("+ New")}
                                </button>}
                            </div>
                        }
                    >
                        {/* Mobile Card View (< md) */}
                        <div className="space-y-3 md:hidden">
                            {overtimeList.map((x) => (
                                <div
                                    key={x.id}
                                    className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/40 p-3.5"
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold text-slate-900">
                                                {x.employee?.fullName || x.employeeId}
                                            </p>
                                            <p className="mt-0.5 break-words text-xs text-slate-400">
                                                {x.reason}
                                            </p>
                                        </div>
                                        <div className="shrink-0">
                                            <StatusBadge status={x.status} />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200/70 bg-white p-2.5 text-center">
                                        <div className="min-w-0">
                                            <p className="text-[10px] font-semibold uppercase text-slate-400">
                                                {t("Date")}
                                            </p>
                                            <p className="mt-0.5 truncate text-xs font-medium text-slate-700">
                                                {dateLabel(x.date)}
                                            </p>
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[10px] font-semibold uppercase text-slate-400">
                                                {t("Hours")}
                                            </p>
                                            <p className="mt-0.5 truncate text-xs font-bold tabular-nums text-slate-900">
                                                {x.hours}{t("h")}
                                            </p>
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[10px] font-semibold uppercase text-slate-400">
                                                {t("Est. pay")}
                                            </p>
                                            <p className="mt-0.5 truncate text-xs font-bold tabular-nums text-slate-900">
                                                {x.calculatedPay == null ? "—" : money(x.calculatedPay)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="pt-1">{renderItemActions(x)}</div>
                                </div>
                            ))}

                            {!overtimeList.length && (
                                <EmptyState
                                    title={t("No overtime records")}
                                    detail={t("Submitted overtime requests will appear here.")}
                                />
                            )}
                        </div>

                        {/* Desktop Table View (>= md) */}
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full min-w-[760px] text-start text-sm">
                                <thead>
                                    <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                                        <th className="pb-3">{t("Employee / details")}</th>
                                        <th className="pb-3">{t("Date")}</th>
                                        <th className="pb-3">{t("Hours")}</th>
                                        <th className="pb-3">{t("Est. pay")}</th>
                                        <th className="pb-3">{t("Status")}</th>
                                        <th className="pb-3 text-end">{t("Actions")}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {overtimeList.map((x) => (
                                        <tr
                                            key={x.id}
                                            className="transition-colors duration-150 hover:bg-teal-50/35"
                                        >
                                            <td className="py-3.5">
                                                <p className="font-semibold text-slate-800">
                                                    {x.employee?.fullName || x.employeeId}
                                                </p>
                                                <p className="text-xs text-slate-400">{x.reason}</p>
                                            </td>
                                            <td className="py-3.5 text-slate-600">
                                                {dateLabel(x.date)}
                                            </td>
                                            <td className="py-3.5 font-medium tabular-nums text-slate-800">
                                                {x.hours}{t("h")}
                                            </td>
                                            <td className="py-3.5 font-medium tabular-nums text-slate-800">
                                                {x.calculatedPay == null ? "—" : money(x.calculatedPay)}
                                            </td>
                                            <td className="py-3.5">
                                                <StatusBadge status={x.status} />
                                            </td>
                                            <td className="py-3.5">{renderItemActions(x)}</td>
                                        </tr>
                                    ))}
                                    {!overtimeList.length && (
                                        <tr>
                                            <td colSpan={6}>
                                                <EmptyState
                                                    title={t("No overtime records")}
                                                    detail={t("Submitted overtime requests will appear here.")}
                                                />
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Panel>
                </div>
            </div>
        </div>
    );
}
