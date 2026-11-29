"use client";

import { useTranslation } from "./Language";

import React from "react";

export type ActiveTab = "overview" | "employees" | "custody" | "overtime" | "leaves";

export interface EmployeeItem {
    id: string;
    employeeCode: string;
    fullName: string;
    email: string;
    role: string;
    nationality: string;
    iqamaOrNationalId: string;
    jobTitle: string;
    department: string;
    iban: string;
    basicSalary: string;
    housingAllowance: string;
    transportAllowance: string;
    isActive: boolean;
}

export interface CustodyItem {
    id: string;
    employeeId?: string;
    parentCustodyId?: string | null;
    type?: "DEPOSIT" | "SETTLEMENT" | "RETURN" | string;
    title?: string;
    description?: string;
    amount: string;
    vatAmount?: string;
    totalWithVat?: string;
    eInvoiceNumber?: string | null;
    invoiceDate?: string | null;
    invoiceImage?: string | null;
    receiptUrl?: string | null;
    invoicedTotal?: string;
    remainingBalance?: string;
    status: string;
    employee?: {
        id: string;
        fullName: string;
        employeeCode?: string;
        department?: string;
    } | null;
}

export interface OvertimeItem {
    id: string;
    employeeId: string;
    date: string;
    hours: string;
    calculatedPay: string | null;
    reason: string;
    status: string;
    employee?: {
        id: string;
        fullName: string;
        employeeCode?: string;
        department?: string;
    } | null;
}

export interface LeaveItem {
    id: string;
    employeeId: string;
    type: string;
    startDate: string;
    endDate: string;
    totalDays: number;
    reason: string;
    status: string;
    employee?: {
        id: string;
        fullName: string;
        employeeCode?: string;
        department?: string;
    } | null;
}

export function initials(name?: string | null): string {
    const clean = String(name || "").trim();
    if (!clean) return "HR";
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function money(
    val?: string | number | null,
    includeCurrency = true
): string {
    const num = Number(val ?? 0);
    if (Number.isNaN(num)) return includeCurrency ? "0.00 SAR" : "0.00";
    const formatted = num.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return includeCurrency ? `${formatted} SAR` : formatted;
}

export function dateLabel(val?: string | Date | null): string {
    if (!val) return "—";
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toISOString().slice(0, 10);
}

export async function parseJsonSafe<T>(res: Response, fallback: T): Promise<T> {
    const raw = await res.text();
    if (!raw.trim()) return fallback;
    try {
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

export function statusClass(status?: string | null): string {
    const s = String(status || "").toUpperCase();
    if (s === "APPROVED" || s === "SETTLED" || s === "ACTIVE" || s === "PAID") {
        return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    }
    if (s === "PENDING") {
        return "bg-amber-50 text-amber-700 ring-amber-200";
    }
    if (s === "REJECTED" || s === "INACTIVE") {
        return "bg-rose-50 text-rose-700 ring-rose-200";
    }
    return "bg-slate-100 text-slate-600 ring-slate-200";
}

export function StatusBadge({ status }: { status: string }) {
    const t = useTranslation();
    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset transition-transform duration-200 hover:scale-105 ${statusClass(
                status
            )}`
            }
        >
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-75" />
            {t(status)}
        </span>
    );
}

export function Field({
    label,
    children,
    hint,
}: {
    label: string;
    children: React.ReactNode;
    hint?: string;
}) {
    return (
        <label className="block space-y-1.5 group" >
            <span className="text-sm font-medium text-slate-700 transition-colors group-focus-within:text-teal-700" >
                {label}
            </span>
            {children}
            {hint && <span className="block text-xs text-slate-400" > {hint} </span>}
        </label>
    );
}

export const inputClass =
    "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition-all duration-200 hover:border-slate-300 placeholder:text-slate-400 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/15";

export const primaryBtnClass =
    "rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-teal-800 hover:shadow-md active:translate-y-0 active:scale-[0.98] cursor-pointer";

export function Panel({
    title,
    subtitle,
    children,
    action,
}: {
    title: string;
    subtitle?: string;
    children: React.ReactNode;
    action?: React.ReactNode;
}) {
    return (
        <section className="fmic-panel rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-300 hover:border-slate-300/90 hover:shadow-md" >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5" >
                <div>
                    <h2 className="font-semibold text-slate-900" > {title} </h2>
                    {subtitle && <p className="mt-1 text-sm text-slate-500" > {subtitle} </p>}
                </div>
                {action}
            </div>
            < div className="p-4 sm:p-5" > {children} </div>
        </section>
    );
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
    return (
        <div className="py-12 text-center transition-opacity duration-300" >
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-xl text-slate-500 transition-transform duration-300 hover:scale-110" >
                ⌕
            </div>
            < p className="font-medium text-slate-700" > {title} </p>
            < p className="mt-1 text-sm text-slate-400" > {detail} </p>
        </div>
    );
}

export function TableActions({
    approve,
    reject,
    settle,
}: {
    approve?: () => void;
    reject?: () => void;
    settle?: () => void;
}) {
    const t = useTranslation();
    return (
        <div className="flex justify-end gap-2">
            {approve && (
                <button
                    type="button"
                    onClick={approve}
                    className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:bg-emerald-700 active:scale-95"
                >
                    {t("Approve")}
                </button>
            )}
            {reject && (
                <button
                    type="button"
                    onClick={reject}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-all duration-150 hover:-translate-y-0.5 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 active:scale-95"
                >
                    {t("Reject")}
                </button>
            )}
            {settle && (
                <button
                    type="button"
                    onClick={settle}
                    className="cursor-pointer rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:bg-teal-700 active:scale-95"
                >
                    {t("Settle")}
                </button>
            )}
        </div>
    );
}