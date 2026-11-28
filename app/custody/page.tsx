"use client";

import React, { useMemo, useState } from "react";
import { calculateNetCustodyBalance, calculateVatFromInclusiveTotal } from "../../src/lib/custody"; import { CheckCircle2, XCircle, PlusCircle, Receipt, Wallet } from "lucide-react";

type TxType = "DEPOSIT" | "SETTLEMENT" | "RETURN";
type TxStatus = "PENDING" | "APPROVED" | "REJECTED";

interface LedgerItem {
    id: string;
    employeeName: string;
    type: TxType;
    amount: number;
    vatAmount: number;
    supplierName?: string;
    supplierTin?: string;
    description: string;
    status: TxStatus;
    date: string;
}

const INITIAL_ITEMS: LedgerItem[] = [
    {
        id: "TX-101",
        employeeName: "Tariq Al-Qahtani",
        type: "DEPOSIT",
        amount: 5000,
        vatAmount: 0,
        description: "Initial petty cash custody advance - Riyadh operations",
        status: "APPROVED",
        date: "2026-11-01",
    },
];

export default function CustodyPage() {
    const [items, setItems] = useState<LedgerItem[]>(INITIAL_ITEMS);
    const [employeeName, setEmployeeName] = useState("Tariq Al-Qahtani");
    const [mode, setMode] = useState<"SETTLEMENT" | "DEPOSIT">("SETTLEMENT");
    const [amountInput, setAmountInput] = useState("");
    const [vatInput, setVatInput] = useState("");
    const [supplierName, setSupplierName] = useState("");
    const [supplierTin, setSupplierTin] = useState("");
    const [description, setDescription] = useState("");

    const netBalance = useMemo(() => calculateNetCustodyBalance(items), [items]);

    const approvedSettlementsTotal = useMemo(
        () =>
            items
                .filter((i) => i.type === "SETTLEMENT" && i.status === "APPROVED")
                .reduce((sum, i) => sum + i.amount, 0),
        [items]
    );

    const pendingCount = useMemo(
        () => items.filter((i) => i.status === "PENDING").length,
        [items]
    );

    const handleAmountChange = (val: string) => {
        setAmountInput(val);
        const num = parseFloat(val);
        if (mode === "SETTLEMENT" && !Number.isNaN(num) && num > 0) {
            setVatInput(calculateVatFromInclusiveTotal(num).toFixed(2));
        } else {
            setVatInput("0.00");
        }
    };

    const handleAddEntry = (e: React.FormEvent) => {
        e.preventDefault();
        const numericAmount = parseFloat(amountInput);
        if (Number.isNaN(numericAmount) || numericAmount <= 0 || !description.trim()) return;

        const vatNum = mode === "SETTLEMENT" ? parseFloat(vatInput) || 0 : 0;

        const newItem: LedgerItem = {
            id: `TX-${Math.floor(100 + Math.random() * 900)}`,
            employeeName: employeeName.trim() || "Employee",
            type: mode,
            amount: Number(numericAmount.toFixed(2)),
            vatAmount: Number(vatNum.toFixed(2)),
            supplierName: mode === "SETTLEMENT" ? supplierName.trim() || undefined : undefined,
            supplierTin: mode === "SETTLEMENT" ? supplierTin.trim() || undefined : undefined,
            description: description.trim(),
            status: mode === "DEPOSIT" ? "APPROVED" : "PENDING",
            date: new Date().toISOString().slice(0, 10),
        };

        setItems((prev) => [newItem, ...prev]);
        setAmountInput("");
        setVatInput("");
        setSupplierName("");
        setSupplierTin("");
        setDescription("");
    };

    const updateStatus = (id: string, status: TxStatus) => {
        setItems((prev) =>
            prev.map((item) => (item.id === id ? { ...item, status } : item))
        );
    };

    const formatSignedBalance = (val: number) => {
        if (val < 0) return `-${Math.abs(val).toLocaleString("en-US", { minimumFractionDigits: 2 })} SAR`;
        return `${val.toLocaleString("en-US", { minimumFractionDigits: 2 })} SAR`;
    };

    return (
        <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
            <div className="max-w-6xl mx-auto space-y-8">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">Petty Cash & Custody Ledger</h1>
                    <p className="text-sm text-slate-400 mt-1">
                        Deposits start as negative custody balances (e.g., -5,000.00 SAR) and settle against approved VAT invoices until reaching 0.00 SAR.
                    </p>
                </div>

                {/* KPI Summary Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                        <div className="flex items-center justify-between text-slate-400 text-sm">
                            <span>Current Custody Balance</span>
                            <Wallet className="w-4 h-4 text-amber-400" />
                        </div>
                        <div
                            className={`text-2xl font-bold mt-2 ${netBalance === 0
                                    ? "text-emerald-400"
                                    : netBalance < 0
                                        ? "text-amber-400"
                                        : "text-rose-400"
                                }`}
                        >
                            {formatSignedBalance(netBalance)}
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                            {netBalance === 0
                                ? "Fully settled (0.00 SAR)"
                                : netBalance < 0
                                    ? "Outstanding custody to settle with VAT invoices"
                                    : "Over-settled—verify invoice amounts"}
                        </p>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                        <div className="flex items-center justify-between text-slate-400 text-sm">
                            <span>Approved Settlements</span>
                            <Receipt className="w-4 h-4 text-emerald-400" />
                        </div>
                        <div className="text-2xl font-bold text-emerald-400 mt-2">
                            {approvedSettlementsTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })} SAR
                        </div>
                        <p className="text-xs text-slate-400 mt-1">Applied toward custody settlement</p>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                        <div className="text-slate-400 text-sm">Pending VAT Invoices</div>
                        <div className="text-2xl font-bold text-slate-100 mt-2">{pendingCount}</div>
                        <p className="text-xs text-slate-400 mt-1">Awaiting finance approval</p>
                    </div>
                </div>

                {/* Form + Ledger Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <form
                        onSubmit={handleAddEntry}
                        className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-4 h-fit"
                    >
                        <div className="flex items-center gap-2 font-semibold">
                            <PlusCircle className="w-4 h-4 text-sky-400" />
                            <span>Record Custody Entry</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-950 p-1 border border-slate-800">
                            <button
                                type="button"
                                onClick={() => {
                                    setMode("SETTLEMENT");
                                    setVatInput(amountInput ? calculateVatFromInclusiveTotal(parseFloat(amountInput) || 0).toFixed(2) : "");
                                }}
                                className={`py-1.5 text-xs font-medium rounded-md ${mode === "SETTLEMENT" ? "bg-sky-600 text-white" : "text-slate-400"
                                    }`}
                            >
                                VAT Invoice Settlement
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setMode("DEPOSIT");
                                    setVatInput("0.00");
                                }}
                                className={`py-1.5 text-xs font-medium rounded-md ${mode === "DEPOSIT" ? "bg-amber-600 text-white" : "text-slate-400"
                                    }`}
                            >
                                Cash Deposit (-)
                            </button>
                        </div>

                        <div>
                            <label className="block text-xs text-slate-400 mb-1">Employee / Custodian</label>
                            <input
                                type="text"
                                value={employeeName}
                                onChange={(e) => setEmployeeName(e.target.value)}
                                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
                                required
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs text-slate-400 mb-1">
                                    {mode === "DEPOSIT" ? "Deposit Amount (SAR)" : "Invoice Total incl. VAT (SAR)"}
                                </label>
                                <input
                                    type="number"
                                    step="0.01"
                                    min="0.01"
                                    placeholder="5000.00"
                                    value={amountInput}
                                    onChange={(e) => handleAmountChange(e.target.value)}
                                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-xs text-slate-400 mb-1">15% VAT (SAR)</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    disabled={mode === "DEPOSIT"}
                                    value={vatInput}
                                    onChange={(e) => setVatInput(e.target.value)}
                                    className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm disabled:opacity-50"
                                />
                            </div>
                        </div>

                        {mode === "SETTLEMENT" && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Supplier Name</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Jarir Bookstore"
                                        value={supplierName}
                                        onChange={(e) => setSupplierName(e.target.value)}
                                        className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-slate-400 mb-1">Supplier VAT TIN (15 digits)</label>
                                    <input
                                        type="text"
                                        placeholder="3XXXXXXXXXXXX03"
                                        value={supplierTin}
                                        onChange={(e) => setSupplierTin(e.target.value)}
                                        className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
                                    />
                                </div>
                            </div>
                        )}

                        <div>
                            <label className="block text-xs text-slate-400 mb-1">Description / Memo</label>
                            <input
                                type="text"
                                placeholder="Office supplies or courier invoice"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                className="w-full rounded-lg bg-slate-950 border border-slate-800 px-3 py-2 text-sm"
                                required
                            />
                        </div>

                        <button
                            type="submit"
                            className="w-full rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium py-2.5 text-sm transition"
                        >
                            {mode === "DEPOSIT" ? "Add Custody Deposit" : "Submit VAT Invoice for Approval"}
                        </button>
                    </form>

                    {/* Ledger Table */}
                    <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-800 font-semibold">
                            Custody & Invoice Ledger
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-slate-950/60 text-slate-400 text-xs uppercase">
                                    <tr>
                                        <th className="px-4 py-3">Entry</th>
                                        <th className="px-4 py-3">Impact</th>
                                        <th className="px-4 py-3">VAT / TIN</th>
                                        <th className="px-4 py-3">Status</th>
                                        <th className="px-4 py-3 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800">
                                    {items.map((item) => {
                                        const signedImpact =
                                            item.type === "DEPOSIT"
                                                ? item.status === "APPROVED"
                                                    ? -item.amount
                                                    : 0
                                                : item.status === "APPROVED"
                                                    ? item.amount
                                                    : 0;

                                        return (
                                            <tr key={item.id} className="hover:bg-slate-800/40">
                                                <td className="px-4 py-3">
                                                    <div className="font-medium text-slate-100">{item.description}</div>
                                                    <div className="text-xs text-slate-400">
                                                        {item.id} · {item.date} · {item.employeeName}
                                                        {item.supplierName ? ` · ${item.supplierName}` : ""}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 font-mono font-medium">
                                                    <span
                                                        className={
                                                            item.type === "DEPOSIT"
                                                                ? "text-amber-400"
                                                                : "text-sky-400"
                                                        }
                                                    >
                                                        {item.type === "DEPOSIT" ? "-" : "+"}
                                                        {item.amount.toFixed(2)} SAR
                                                    </span>
                                                    {item.status !== "APPROVED" && (
                                                        <div className="text-[11px] text-slate-500">
                                                            Net impact: {signedImpact.toFixed(2)}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-xs text-slate-300">
                                                    {item.type === "SETTLEMENT" ? (
                                                        <>
                                                            <div>VAT: {item.vatAmount.toFixed(2)} SAR</div>
                                                            {item.supplierTin && (
                                                                <div className="text-slate-400 font-mono">{item.supplierTin}</div>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <span className="text-slate-500">—</span>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span
                                                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${item.status === "APPROVED"
                                                                ? "bg-emerald-500/15 text-emerald-400"
                                                                : item.status === "REJECTED"
                                                                    ? "bg-rose-500/15 text-rose-400"
                                                                    : "bg-amber-500/15 text-amber-400"
                                                            }`}
                                                    >
                                                        {item.status}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    {item.status === "PENDING" ? (
                                                        <div className="inline-flex items-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => updateStatus(item.id, "APPROVED")}
                                                                title="Approve Invoice"
                                                                className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25"
                                                            >
                                                                <CheckCircle2 className="w-4 h-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => updateStatus(item.id, "REJECTED")}
                                                                title="Reject Invoice"
                                                                className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25"
                                                            >
                                                                <XCircle className="w-4 h-4" />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-slate-500">Finalized</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}