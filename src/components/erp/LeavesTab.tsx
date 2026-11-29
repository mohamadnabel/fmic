"use client";

import { useTranslation } from "./Language";

import React, { useEffect, useState } from "react";
import {
    EmployeeItem,
    EmptyState,
    Field,
    LeaveItem,
    Panel,
    StatusBadge,
    TableActions,
    dateLabel,
    inputClass,
    primaryBtnClass,
} from "./types";

interface LeavesTabProps {
    leaveList: LeaveItem[];
    employees: EmployeeItem[];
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
}

export default function LeavesTab({
    leaveList,
    employees,
    canManage,
    canCreate,
    showForm,
    setShowForm,
    onPostForm,
    onPatchStatus,
}: LeavesTabProps) {
    const t = useTranslation();
    const [leaveEmployeeId, setLeaveEmployeeId] = useState(
        employees[0]?.id ?? ""
    );
    const [leaveType, setLeaveType] = useState("ANNUAL");
    const [leaveStartDate, setLeaveStartDate] = useState("");
    const [leaveEndDate, setLeaveEndDate] = useState("");
    const [leaveReason, setLeaveReason] = useState("");

    useEffect(() => {
        const today = new Date().toISOString().slice(0, 10);
        setLeaveStartDate((prev) => prev || today);
        setLeaveEndDate((prev) => prev || today);
    }, []);

    useEffect(() => {
        if (!leaveEmployeeId && employees.length > 0) {
            setLeaveEmployeeId(employees[0].id);
        }
    }, [employees, leaveEmployeeId]);

    function renderRowActions(x: LeaveItem) {
        if (canManage && x.status === "PENDING") {
            return (
                <TableActions
                    approve={() =>
                        onPatchStatus(
                            `/api/leaves/${x.id}`,
                            "APPROVED",
                            "Leave approved."
                        )
                    }
                    reject={() =>
                        onPatchStatus(
                            `/api/leaves/${x.id}`,
                            "REJECTED",
                            "Leave rejected."
                        )
                    }
                />
            );
        }
        return (
            <span className="block text-end text-xs text-slate-400">—</span>
        );
    }

    return (
        <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
            {showForm && (
                <div className="animate-drawer-slide">
                    <Panel
                        title={t("New leave request")}
                        subtitle={t("Submit time away from work")}
                    >
                        <form
                            className="space-y-4"
                            onSubmit={(e) => {
                                e.preventDefault();
                                onPostForm(
                                    "/api/leaves",
                                    {
                                        employeeId: leaveEmployeeId,
                                        type: leaveType,
                                        startDate: leaveStartDate,
                                        endDate: leaveEndDate,
                                        reason: leaveReason,
                                    },
                                    "Leave request submitted.",
                                    () => {
                                        setLeaveReason("");
                                    }
                                );
                            }}
                        >
                            <Field label={t("Employee")}>
                                <select
                                    required
                                    className={inputClass}
                                    value={leaveEmployeeId}
                                    onChange={(e) => setLeaveEmployeeId(e.target.value)}
                                >
                                    <option value="">{t("Select employee")}</option>
                                    {employees.map((e) => (
                                        <option key={e.id} value={e.id}>
                                            {e.fullName} ({e.employeeCode})
                                        </option>
                                    ))}
                                </select>
                            </Field>
                            <Field label={t("Leave type")}>
                                <select
                                    className={inputClass}
                                    value={leaveType}
                                    onChange={(e) => setLeaveType(e.target.value)}
                                >
                                    <option value="ANNUAL">{t("ANNUAL")}</option>
                                    <option value="SICK">{t("SICK")}</option>
                                    <option value="EMERGENCY">{t("EMERGENCY")}</option>
                                    <option value="UNPAID">{t("UNPAID")}</option>
                                </select>
                            </Field>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <Field label={t("Start date")}>
                                    <input
                                        required
                                        type="date"
                                        className={inputClass}
                                        value={leaveStartDate}
                                        onChange={(e) => setLeaveStartDate(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("End date")}>
                                    <input
                                        required
                                        type="date"
                                        className={inputClass}
                                        value={leaveEndDate}
                                        onChange={(e) => setLeaveEndDate(e.target.value)}
                                    />
                                </Field>
                            </div>
                            <Field label={t("Reason")}>
                                <textarea dir="auto"
                                    required
                                    rows={3}
                                    className={inputClass}
                                    value={leaveReason}
                                    onChange={(e) => setLeaveReason(e.target.value)}
                                    placeholder={t("Reason for leave request")}
                                />
                            </Field>
                            <button type="submit" className={`w-full ${primaryBtnClass}`}>
                                {t("Submit leave request")}
                            </button>
                        </form>
                    </Panel>
                </div>
            )}

            <div className={showForm ? "xl:col-span-2" : "xl:col-span-3"}>
                <Panel
                    title={t("Leave requests")}
                    subtitle={t("{count} requests", { count: leaveList.length })}
                    action={
                        canCreate && <button
                            type="button"
                            onClick={() => setShowForm((prev) => !prev)}
                            className={`${primaryBtnClass} shrink-0 text-xs sm:text-sm`}
                        >
                            {showForm ? t("Close form") : t("+ New")}
                        </button>
                    }
                >
                    {/* Mobile Card View (< md) */}
                    <div className="space-y-3 md:hidden">
                        {leaveList.map((x) => (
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

                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white px-3 py-2 text-xs">
                                    <span className="rounded-lg bg-slate-100 px-2 py-1 font-medium text-slate-700">
                                        {t(x.type)}
                                    </span>
                                    <span className="font-medium text-slate-600">
                                        {dateLabel(x.startDate)} → {dateLabel(x.endDate)} ({x.totalDays}{t("d)")}
                                    </span>
                                </div>

                                {x.status === "PENDING" && (
                                    <div className="pt-1">{renderRowActions(x)}</div>
                                )}
                            </div>
                        ))}

                        {!leaveList.length && (
                            <EmptyState
                                title={t("No leave requests")}
                                detail={t("Submitted leave requests will appear here.")}
                            />
                        )}
                    </div>

                    {/* Desktop Table View (>= md) */}
                    <div className="hidden overflow-x-auto md:block">
                        <table className="w-full min-w-[700px] text-start text-sm">
                            <thead>
                                <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                                    <th className="pb-3">{t("Employee / reason")}</th>
                                    <th className="pb-3">{t("Type")}</th>
                                    <th className="pb-3">{t("Dates")}</th>
                                    <th className="pb-3">{t("Status")}</th>
                                    <th className="pb-3 text-end">{t("Actions")}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {leaveList.map((x) => (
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
                                        <td className="py-3.5">
                                            <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                                                {t(x.type)}
                                            </span>
                                        </td>
                                        <td className="py-3.5 text-slate-600">
                                            {dateLabel(x.startDate)} → {dateLabel(x.endDate)} (
                                            {x.totalDays}{t("d)")}
                                        </td>
                                        <td className="py-3.5">
                                            <StatusBadge status={x.status} />
                                        </td>
                                        <td className="py-3.5">{renderRowActions(x)}</td>
                                    </tr>
                                ))}
                                {!leaveList.length && (
                                    <tr>
                                        <td colSpan={5}>
                                            <EmptyState
                                                title={t("No leave requests")}
                                                detail={t("Submitted leave requests will appear here.")}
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
    );
}
