"use client";

import { useTranslation } from "./Language";

import React, { useEffect, useMemo, useState } from "react";
import {
    CustodyItem,
    EmployeeItem,
    EmptyState,
    Field,
    Panel,
    StatusBadge,
    TableActions,
    dateLabel,
    initials,
    inputClass,
    money,
    primaryBtnClass,
} from "./types";

interface CustodyTabProps {
    custodyList: CustodyItem[];
    employees: EmployeeItem[];
    canManage: boolean;
    canInvoice: boolean;
    showForm: boolean;
    setShowForm: React.Dispatch<React.SetStateAction<boolean>>;
    onPostForm: (
        url: string,
        body: unknown,
        success: string,
        reset: () => void
    ) => Promise<void>;
    onPatchStatus: (url: string, status: string, success: string) => Promise<void>;
    onNotify: (type: "success" | "error", message: string) => void;
}

function ReceiptLink({ src }: { src: string }) {
    const t = useTranslation();
    const image = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/i.exec(src);
    if (image) return <a className="font-medium text-teal-700 underline" href={src} download={`invoice.${image[1]}`}>{t("Download invoice image")}</a>;
    if (/^https:\/\//i.test(src)) return <a href={src} target="_blank" rel="noreferrer" className="font-medium text-teal-700 underline">{t("Open invoice image")}</a>;
    return null;
}

export default function CustodyTab({
    custodyList,
    employees,
    canManage,
    canInvoice,
    showForm,
    setShowForm,
    onPostForm,
    onPatchStatus,
    onNotify,
}: CustodyTabProps) {
    const t = useTranslation();
    const [custodyType, setCustodyType] = useState<"DEPOSIT" | "SETTLEMENT">(
        "DEPOSIT"
    );
    const [custodyTitle, setCustodyTitle] = useState("");
    const [custodyAmount, setCustodyAmount] = useState("");
    const [custodyEmployeeId, setCustodyEmployeeId] = useState(
        employees[0]?.id ?? ""
    );

    const [invoiceTargetCustody, setInvoiceTargetCustody] =
        useState<CustodyItem | null>(null);
    const [invoiceDate, setInvoiceDate] = useState("");
    const [invoiceAmount, setInvoiceAmount] = useState("");
    const [eInvoiceNumber, setEInvoiceNumber] = useState("");
    const [invoiceDescription, setInvoiceDescription] = useState("");
    const [invoiceImage, setInvoiceImage] = useState("");
    const [invoiceFileName, setInvoiceFileName] = useState("");

    useEffect(() => {
        if (!custodyEmployeeId && employees.length > 0) {
            setCustodyEmployeeId(employees[0].id);
        }
    }, [employees, custodyEmployeeId]);

    const employeeCustodySummary = useMemo(() => {
        const map = new Map<
            string,
            {
                employeeId: string;
                employeeName: string;
                employeeCode?: string;
                given: number;
                invoiced: number;
                remaining: number;
            }
        >();

        for (const tx of custodyList) {
            const empId = tx.employeeId || tx.employee?.id || "unassigned";
            const empName =
                tx.employee?.fullName ||
                employees.find((e) => e.id === empId)?.fullName ||
                empId;
            const empCode =
                tx.employee?.employeeCode ||
                employees.find((e) => e.id === empId)?.employeeCode;

            const current = map.get(empId) ?? {
                employeeId: empId,
                employeeName: empName,
                employeeCode: empCode,
                given: 0,
                invoiced: 0,
                remaining: 0,
            };

            const txType = String(tx.type || "").toUpperCase();
            const amt = Number(tx.amount || 0);
            if (!Number.isNaN(amt)) {
                if (txType === "DEPOSIT") {
                    current.given += amt;
                } else if (txType === "SETTLEMENT") {
                    current.invoiced += amt;
                }
            }

            current.remaining = current.given - current.invoiced;
            map.set(empId, current);
        }

        return Array.from(map.values()).filter(
            (item) => item.given > 0 || item.invoiced > 0
        );
    }, [custodyList, employees]);

    function openInvoiceModal(custody: CustodyItem) {
        setInvoiceTargetCustody(custody);
        setCustodyEmployeeId(custody.employeeId || custody.employee?.id || "");
        setInvoiceDate(new Date().toISOString().slice(0, 10));
        setInvoiceAmount("");
        setEInvoiceNumber("");
        setInvoiceDescription("");
        setInvoiceImage("");
        setInvoiceFileName("");
    }

    function handleInvoiceImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        setInvoiceImage("");
        setInvoiceFileName("");
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) {
            onNotify("error", "Select an image up to 10 MB.");
            e.target.value = "";
            return;
        }
        if (!file.type.startsWith("image/")) {
            onNotify("error", "Please select a valid image file for the invoice.");
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const maxDim = 1000;
                let { width, height } = img;
                if (width > maxDim || height > maxDim) {
                    if (width > height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                if (!ctx) {
                    onNotify("error", "Could not prepare the invoice image.");
                    return;
                }
                let compressed = "";
                for (const quality of [0.8, 0.65, 0.5, 0.35, 0.2]) {
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    compressed = canvas.toDataURL("image/jpeg", quality);
                    if (compressed.length <= 60_000) break;
                    canvas.width = Math.max(1, Math.round(canvas.width * 0.85));
                    canvas.height = Math.max(1, Math.round(canvas.height * 0.85));
                }
                if (compressed.length > 60_000) {
                    onNotify("error", "The invoice image could not be compressed. Try a smaller image.");
                    return;
                }
                setInvoiceImage(compressed);
                setInvoiceFileName(file.name);
            };
            img.onerror = () =>
                onNotify("error", "Could not decode invoice image.");
            img.src = String(reader.result || "");
        };
        reader.onerror = () => onNotify("error", "Failed to read invoice image.");
        reader.readAsDataURL(file);
    }

    function renderRowActions(x: CustodyItem, isDeposit: boolean) {
        return (
            <div className="flex flex-wrap items-center justify-end gap-2">
                {canInvoice && isDeposit && (
                    <button
                        type="button"
                        onClick={() => openInvoiceModal(x)}
                        className="cursor-pointer rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100"
                    >
                        {t("+ Add invoice")}
                    </button>
                )}
                {canManage && x.status === "PENDING" ? (
                    <TableActions
                        approve={() =>
                            onPatchStatus(
                                `/api/custody/${x.id}`,
                                "APPROVED",
                                "Custody approved."
                            )
                        }
                        reject={() =>
                            onPatchStatus(
                                `/api/custody/${x.id}`,
                                "REJECTED",
                                "Custody rejected."
                            )
                        }
                    />
                ) : canManage && x.status === "APPROVED" ? (
                    <TableActions
                        settle={() =>
                            onPatchStatus(
                                `/api/custody/${x.id}`,
                                "SETTLED",
                                "Custody settled."
                            )
                        }
                    />
                ) : null}
            </div>
        );
    }

    const summaryCount = employeeCustodySummary.length;
    const summaryCardWidthClass =
        summaryCount === 1
            ? "w-full shrink-0"
            : summaryCount === 2
                ? "w-[90%] max-w-[340px] shrink-0 sm:max-w-none sm:w-[calc(50%-0.5rem)]"
                : summaryCount === 3
                    ? "w-[90%] max-w-[340px] shrink-0 sm:max-w-none sm:w-[calc(50%-0.5rem)] xl:w-[calc((100%-2rem)/3)]"
                    : "w-[90%] max-w-[340px] shrink-0 sm:max-w-none sm:w-[calc(50%-0.5rem)] xl:w-[calc((100%-3rem)/4)]";

    return (
        <div className="space-y-4 sm:space-y-6">
            {/* Per-Employee Custody Summary */}
            {summaryCount > 0 && (
                <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2 sm:mx-0 sm:gap-4 sm:px-0">
                    {employeeCustodySummary.map((emp) => {
                        const ownerOwes = emp.remaining < 0;
                        return (
                            <div
                                key={emp.employeeId}
                                className={`${summaryCardWidthClass} rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition-all duration-200 hover:border-teal-200 hover:shadow-md sm:p-5`}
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
                                        className={`max-w-full truncate rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ownerOwes
                                            ? "bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200"
                                            : "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                                            }`}
                                    >
                                        {ownerOwes
                                            ? t("Owner owes {amount}", { amount: money(Math.abs(emp.remaining)) })
                                            : t("Balanced / Open")}
                                    </span>
                                </div>

                                <div className="mt-3.5 space-y-2.5 sm:mt-4 sm:space-y-3">
                                    <div className="w-full rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-center sm:px-3.5 sm:py-2.5">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                            {t("▲ Given (Custody)")}
                                        </p>
                                        <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900">
                                            {money(emp.given)}
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                                        <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 px-2 py-2 text-center sm:px-2.5 sm:py-2.5">
                                            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                                                {t("◀ Invoiced")}
                                            </p>
                                            <p className="mt-0.5 text-xs font-bold tabular-nums text-slate-900 sm:text-sm">
                                                {money(emp.invoiced)}
                                            </p>
                                        </div>

                                        <div
                                            className={`rounded-xl border px-2 py-2 text-center sm:px-2.5 sm:py-2.5 ${ownerOwes
                                                ? "border-rose-200 bg-rose-50/60"
                                                : "border-emerald-200/80 bg-emerald-50/40"
                                                }`}
                                        >
                                            <p
                                                className={`text-[10px] font-bold uppercase tracking-wider ${ownerOwes ? "text-rose-700" : "text-emerald-700"
                                                    }`}
                                            >
                                                {t("Remaining ▶")}
                                            </p>
                                            <p
                                                className={`mt-0.5 text-xs font-bold tabular-nums sm:text-sm ${ownerOwes ? "text-rose-700" : "text-emerald-700"
                                                    }`}
                                            >
                                                {money(emp.remaining)}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Send Custody Form + Custody Ledger */}
            <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
                {showForm && (
                    <div className="animate-drawer-slide">
                        <Panel
                            title={t("Send custody")}
                            subtitle={t("Owner records custody sent to an employee")}
                        >
                            <form
                                className="space-y-4"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    onPostForm(
                                        "/api/custody",
                                        {
                                            type: custodyType,
                                            title: custodyTitle,
                                            description: custodyTitle,
                                            amount: Number(custodyAmount),
                                            employeeId: custodyEmployeeId || undefined,
                                        },
                                        "Custody recorded.",
                                        () => {
                                            setCustodyTitle("");
                                            setCustodyAmount("");
                                        }
                                    );
                                }}
                            >
                                <Field label={t("Record type")}>
                                    <select
                                        className={inputClass}
                                        value={custodyType}
                                        onChange={(e) =>
                                            setCustodyType(
                                                e.target.value as "DEPOSIT" | "SETTLEMENT"
                                            )
                                        }
                                    >
                                        <option value="DEPOSIT">
                                            {t("Custody deposit (Owner → Employee)")}
                                        </option>
                                        <option value="SETTLEMENT">
                                            {t("Direct invoice / expense")}
                                        </option>
                                    </select>
                                </Field>
                                <Field label={t("Description / Purpose")}>
                                    <input
                                        required
                                        className={inputClass}
                                        value={custodyTitle}
                                        onChange={(e) => setCustodyTitle(e.target.value)}
                                        placeholder={t("Field travel, site supplies…")}
                                    />
                                </Field>
                                <Field label={t("Amount")}>
                                    <input
                                        required
                                        min="0.01"
                                        step=".01"
                                        type="number"
                                        className={inputClass}
                                        value={custodyAmount}
                                        onChange={(e) => setCustodyAmount(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Employee")}>
                                    <select
                                        required
                                        className={inputClass}
                                        value={custodyEmployeeId}
                                        onChange={(e) => setCustodyEmployeeId(e.target.value)}
                                    >
                                        <option value="">{t("Select employee")}</option>
                                        {employees.map((e) => (
                                            <option key={e.id} value={e.id}>
                                                {e.fullName} · {e.employeeCode}
                                            </option>
                                        ))}
                                    </select>
                                </Field>
                                <button type="submit" className={`w-full ${primaryBtnClass}`}>
                                    {t("Save custody")}
                                </button>
                            </form>
                        </Panel>
                    </div>
                )}

                <div className={showForm ? "xl:col-span-2" : "xl:col-span-3"}>
                    <Panel
                        title={t("Custody ledger")}
                        subtitle={t("{count} transactions", { count: custodyList.length })}
                        action={
                            canManage && <button
                                type="button"
                                onClick={() => setShowForm((prev) => !prev)}
                                className={`${primaryBtnClass} shrink-0 text-xs sm:text-sm`}
                            >
                                {showForm ? t("Close form") : t("+ Send custody")}
                            </button>
                        }
                    >
                        {/* Mobile Card View (< md) */}
                        <div className="space-y-3 md:hidden">
                            {custodyList.map((x) => {
                                const isDeposit =
                                    String(x.type || "").toUpperCase() === "DEPOSIT";
                                const imgSrc = x.invoiceImage || x.receiptUrl;
                                const remNum = Number(x.remainingBalance ?? x.amount);
                                const isOwedByOwner =
                                    isDeposit && !Number.isNaN(remNum) && remNum < 0;

                                return (
                                    <div
                                        key={x.id}
                                        className="rounded-xl border border-slate-200/90 bg-slate-50/40 p-3.5 space-y-3"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="font-semibold text-slate-900 break-words">
                                                    {x.title || x.description || t("Custody item")}
                                                </p>
                                                <p className="mt-0.5 text-xs text-slate-500">
                                                    {x.employee?.fullName || "—"}
                                                </p>
                                            </div>
                                            <div className="shrink-0">
                                                <StatusBadge status={x.status} />
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                                            {x.type && <span>{t(x.type)}</span>}
                                            {x.eInvoiceNumber && (
                                                <span>{t("· E-Inv:")} {x.eInvoiceNumber}</span>
                                            )}
                                            {x.invoiceDate && (
                                                <span>· {dateLabel(x.invoiceDate)}</span>
                                            )}
                                            {imgSrc && <ReceiptLink src={imgSrc} />}
                                        </div>

                                        <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200/70 bg-white p-2.5 text-center">
                                            <div>
                                                <p className="text-[10px] font-semibold uppercase text-slate-400">
                                                    {t("Amount")}
                                                </p>
                                                <p className="mt-0.5 text-xs font-bold tabular-nums text-slate-900">
                                                    {money(x.amount)}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-semibold uppercase text-slate-400">
                                                    {t("Invoiced")}
                                                </p>
                                                <p className="mt-0.5 text-xs font-semibold tabular-nums text-slate-600">
                                                    {isDeposit ? money(x.invoicedTotal ?? 0) : "—"}
                                                </p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-semibold uppercase text-slate-400">
                                                    {t("Remaining")}
                                                </p>
                                                <p
                                                    className={`mt-0.5 text-xs font-bold tabular-nums ${!isDeposit
                                                        ? "text-slate-400"
                                                        : isOwedByOwner
                                                            ? "text-rose-700"
                                                            : "text-emerald-700"
                                                        }`}
                                                >
                                                    {isDeposit ? money(remNum) : "—"}
                                                </p>
                                            </div>
                                        </div>

                                        {isDeposit && isOwedByOwner && (
                                            <p className="text-[11px] font-medium text-rose-600">
                                                {t("Owner owes")} {money(Math.abs(remNum))}
                                            </p>
                                        )}

                                        <div className="pt-1">{renderRowActions(x, isDeposit)}</div>
                                    </div>
                                );
                            })}

                            {!custodyList.length && (
                                <EmptyState
                                    title={t("No transactions found")}
                                    detail={t("Custody deposits and invoices will appear here.")}
                                />
                            )}
                        </div>

                        {/* Desktop Table View (>= md) */}
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full min-w-[820px] text-start text-sm">
                                <thead>
                                    <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                                        <th className="pb-3">{t("Custody / Invoice")}</th>
                                        <th className="pb-3">{t("Employee")}</th>
                                        <th className="pb-3">{t("Amount")}</th>
                                        <th className="pb-3">{t("Invoiced")}</th>
                                        <th className="pb-3">{t("Remaining")}</th>
                                        <th className="pb-3">{t("Status")}</th>
                                        <th className="pb-3 text-end">{t("Actions")}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {custodyList.map((x) => {
                                        const isDeposit =
                                            String(x.type || "").toUpperCase() === "DEPOSIT";
                                        const imgSrc = x.invoiceImage || x.receiptUrl;
                                        const remNum = Number(x.remainingBalance ?? x.amount);
                                        const isOwedByOwner =
                                            isDeposit && !Number.isNaN(remNum) && remNum < 0;

                                        return (
                                            <tr
                                                key={x.id}
                                                className="transition-colors duration-150 hover:bg-teal-50/35"
                                            >
                                                <td className="py-3.5">
                                                    <p className="font-semibold text-slate-800">
                                                        {x.title || x.description || t("Custody item")}
                                                    </p>
                                                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                                                        {x.type && <span>{t(x.type)}</span>}
                                                        {x.eInvoiceNumber && (
                                                            <span>{t("· E-Inv:")} {x.eInvoiceNumber}</span>
                                                        )}
                                                        {x.invoiceDate && (
                                                            <span>· {dateLabel(x.invoiceDate)}</span>
                                                        )}
                                                        {imgSrc && <ReceiptLink src={imgSrc} />}
                                                    </div>
                                                </td>
                                                <td className="py-3.5 text-slate-600">
                                                    {x.employee?.fullName || "—"}
                                                </td>
                                                <td className="py-3.5 font-medium tabular-nums text-slate-800">
                                                    {money(x.amount)}
                                                </td>
                                                <td className="py-3.5 font-medium tabular-nums text-slate-600">
                                                    {isDeposit ? money(x.invoicedTotal ?? 0) : "—"}
                                                </td>
                                                <td
                                                    className={`py-3.5 font-semibold tabular-nums ${!isDeposit
                                                        ? "text-slate-400"
                                                        : isOwedByOwner
                                                            ? "text-rose-700"
                                                            : "text-emerald-700"
                                                        }`}
                                                >
                                                    {isDeposit ? (
                                                        <>
                                                            <div>{money(remNum)}</div>
                                                            {isOwedByOwner && (
                                                                <div className="text-[11px] font-medium text-rose-600">
                                                                    {t("Owner owes")} {money(Math.abs(remNum))}
                                                                </div>
                                                            )}
                                                        </>
                                                    ) : (
                                                        "—"
                                                    )}
                                                </td>
                                                <td className="py-3.5">
                                                    <StatusBadge status={x.status} />
                                                </td>
                                                <td className="py-3.5">
                                                    {renderRowActions(x, isDeposit)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    {!custodyList.length && (
                                        <tr>
                                            <td colSpan={7}>
                                                <EmptyState
                                                    title={t("No transactions found")}
                                                    detail={t("Custody deposits and invoices will appear here.")}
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

            {/* Accountant Invoice Entry Modal */}
            {invoiceTargetCustody && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-4">
                    <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5 sm:gap-4 sm:pb-4">
                            <div className="min-w-0">
                                <h3 className="text-base font-bold text-slate-900">
                                    {t("Add employee invoice")}
                                </h3>
                                <p className="mt-1 text-xs text-slate-500 break-words">
                                    {t("Custody:")}{" "}
                                    <strong className="text-slate-800">
                                        {invoiceTargetCustody.description ||
                                            invoiceTargetCustody.title}
                                    </strong>{" "}
                                    {t("· Remaining balance:")}{" "}
                                    <strong
                                        className={
                                            Number(
                                                invoiceTargetCustody.remainingBalance ??
                                                invoiceTargetCustody.amount
                                            ) < 0
                                                ? "text-rose-700"
                                                : "text-emerald-700"
                                        }
                                    >
                                        {money(
                                            invoiceTargetCustody.remainingBalance ??
                                            invoiceTargetCustody.amount
                                        )}
                                    </strong>
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setInvoiceTargetCustody(null)}
                                className="shrink-0 cursor-pointer rounded-lg px-2 py-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                                ✕
                            </button>
                        </div>

                        <form
                            className="mt-4 space-y-3.5 sm:space-y-4"
                            onSubmit={async (e) => {
                                e.preventDefault();
                                const targetId =
                                    invoiceTargetCustody.employeeId ||
                                    invoiceTargetCustody.employee?.id ||
                                    custodyEmployeeId;
                                await onPostForm(
                                    "/api/custody",
                                    {
                                        employeeId: targetId,
                                        parentCustodyId: invoiceTargetCustody.id,
                                        type: "SETTLEMENT",
                                        amount: Number(invoiceAmount),
                                        invoiceDate,
                                        eInvoiceNumber: eInvoiceNumber.trim(),
                                        description: invoiceDescription.trim(),
                                        invoiceImage: invoiceImage || null,
                                        receiptUrl: invoiceImage || null,
                                    },
                                    "Invoice added and custody balance updated.",
                                    () => {
                                        setInvoiceTargetCustody(null);
                                        setInvoiceAmount("");
                                        setEInvoiceNumber("");
                                        setInvoiceDescription("");
                                        setInvoiceImage("");
                                        setInvoiceFileName("");
                                    }
                                );
                            }}
                        >
                            <div className="grid gap-3.5 sm:grid-cols-2 sm:gap-4">
                                <Field label={t("Invoice amount")}>
                                    <input
                                        required
                                        min="0.01"
                                        step=".01"
                                        type="number"
                                        className={inputClass}
                                        value={invoiceAmount}
                                        onChange={(e) => setInvoiceAmount(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Invoice date")}>
                                    <input
                                        required
                                        type="date"
                                        className={inputClass}
                                        value={invoiceDate}
                                        onChange={(e) => setInvoiceDate(e.target.value)}
                                    />
                                </Field>
                            </div>

                            <Field label={t("E-invoice number")}>
                                <input
                                    className={inputClass}
                                    value={eInvoiceNumber}
                                    onChange={(e) => setEInvoiceNumber(e.target.value)}
                                    placeholder="INV-2026-001"
                                />
                            </Field>

                            <Field label={t("Notes / description")}>
                                <input
                                    className={inputClass}
                                    value={invoiceDescription}
                                    onChange={(e) => setInvoiceDescription(e.target.value)}
                                    placeholder={t("Fuel, hotel, materials…")}
                                />
                            </Field>

                            <Field label={t("Invoice photo")}>
                                <input
                                    type="file"
                                    accept="image/*"
                                    className={inputClass}
                                    onChange={handleInvoiceImageSelect}
                                />
                                {invoiceFileName && (
                                    <p className="mt-1 truncate text-xs text-slate-500">
                                        {t("Attached:")} {invoiceFileName}
                                    </p>
                                )}
                            </Field>

                            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                                <button
                                    type="button"
                                    onClick={() => setInvoiceTargetCustody(null)}
                                    className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
                                >
                                    {t("Cancel")}
                                </button>
                                <button type="submit" className={primaryBtnClass}>
                                    {t("Save invoice")}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
