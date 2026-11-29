"use client";

import { useTranslation } from "./Language";

import React, { useMemo, useState } from "react";
import {
    EmployeeItem,
    EmptyState,
    Field,
    Panel,
    StatusBadge,
    initials,
    inputClass,
    money,
    parseJsonSafe,
    primaryBtnClass,
} from "./types";

import EmployeeProfile from "./EmployeeProfile";
import EmployeePicker from "./EmployeePicker";
import { departments, employeeOptions, jobTitles, nationalities } from "./employee-options";

interface EmployeesTabProps {
    canManage: boolean;
    employees: EmployeeItem[];
    showForm: boolean;
    setShowForm: React.Dispatch<React.SetStateAction<boolean>>;
    onPostForm: (
        url: string,
        body: unknown,
        success: string,
        reset: () => void
    ) => Promise<void>;
    onRefresh: () => Promise<void>;
    onNotify: (type: "success" | "error", message: string) => void;
}

export default function EmployeesTab({
    employees,
    canManage,
    showForm,
    setShowForm,
    onPostForm,
    onRefresh,
    onNotify,
}: EmployeesTabProps) {
    const t = useTranslation();
    const [profile, setProfile] = useState<EmployeeItem | null>(null);
    const [search, setSearch] = useState("");
    const options = useMemo(() => ({
        nationality: employeeOptions(nationalities, employees.map(employee => employee.nationality)),
        department: employeeOptions(departments, employees.map(employee => employee.department)),
        jobTitle: employeeOptions(jobTitles, employees.map(employee => employee.jobTitle)),
    }), [employees]);

    // Edit employee state
    const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(
        null
    );
    const [editName, setEditName] = useState("");
    const [editEmail, setEditEmail] = useState("");
    const [editNationality, setEditNationality] = useState("");
    const [editIdNumber, setEditIdNumber] = useState("");
    const [editJobTitle, setEditJobTitle] = useState("");
    const [editDepartment, setEditDepartment] = useState("");
    const [editIban, setEditIban] = useState("");
    const [editBasicSalary, setEditBasicSalary] = useState("");
    const [editHousing, setEditHousing] = useState("0");
    const [editTransport, setEditTransport] = useState("0");
    const [editIsActive, setEditIsActive] = useState(true);
    const [savingEdit, setSavingEdit] = useState(false);
    const [deletingEmployeeId, setDeletingEmployeeId] = useState<string | null>(
        null
    );

    // Create employee state
    const [empCode, setEmpCode] = useState("");
    const [empName, setEmpName] = useState("");
    const [empEmail, setEmpEmail] = useState("");
    const [empNationality, setEmpNationality] = useState("Saudi");
    const [empIdNumber, setEmpIdNumber] = useState("");
    const [empJobTitle, setEmpJobTitle] = useState("");
    const [empDepartment, setEmpDepartment] = useState("");
    const [empIban, setEmpIban] = useState("");
    const [empBasicSalary, setEmpBasicSalary] = useState("");
    const [empHousing, setEmpHousing] = useState("0");
    const [empTransport, setEmpTransport] = useState("0");

    const filteredEmployees = useMemo(
        () =>
            employees.filter((e) =>
                `${e.fullName} ${e.employeeCode} ${e.email} ${e.department} ${e.jobTitle}`
                    .toLowerCase()
                    .includes(search.toLowerCase())
            ),
        [employees, search]
    );

    function openEditEmployee(emp: EmployeeItem) {
        setShowForm(false);
        setEditingEmployee(emp);
        setEditName(emp.fullName || "");
        setEditEmail(emp.email || "");
        setEditNationality(emp.nationality || "");
        setEditIdNumber(emp.iqamaOrNationalId || "");
        setEditJobTitle(emp.jobTitle || "");
        setEditDepartment(emp.department || "");
        setEditIban(emp.iban || "");
        setEditBasicSalary(String(emp.basicSalary ?? ""));
        setEditHousing(String(emp.housingAllowance ?? "0"));
        setEditTransport(String(emp.transportAllowance ?? "0"));
        setEditIsActive(emp.isActive !== false);
    }

    async function handleSaveEmployeeEdit(e: React.FormEvent) {
        e.preventDefault();
        if (!editingEmployee) return;
        setSavingEdit(true);
        try {
            const res = await fetch(`/api/employees/${editingEmployee.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    fullName: editName,
                    email: editEmail,
                    nationality: editNationality,
                    iqamaOrNationalId: editIdNumber,
                    jobTitle: editJobTitle,
                    department: editDepartment,
                    iban: editIban,
                    basicSalary: Number(editBasicSalary),
                    housingAllowance: Number(editHousing || 0),
                    transportAllowance: Number(editTransport || 0),
                    isActive: editIsActive,
                }),
            });
            const data = await parseJsonSafe<{ error?: string }>(res, {});
            if (!res.ok) throw new Error(data.error || "Failed to update employee");
            onNotify("success", "Employee profile updated.");
            setEditingEmployee(null);
            await onRefresh();
        } catch (err) {
            onNotify(
                "error",
                err instanceof Error ? err.message : "Failed to update employee"
            );
        } finally {
            setSavingEdit(false);
        }
    }

    async function handleDeleteEmployee(emp: EmployeeItem) {
        const confirmed = window.confirm(
            t("Delete {name} ({code})? This cannot be undone.", { name: emp.fullName, code: emp.employeeCode })
        );
        if (!confirmed) return;

        setDeletingEmployeeId(emp.id);
        try {
            const res = await fetch(`/api/employees/${emp.id}`, {
                method: "DELETE",
            });
            const data = await parseJsonSafe<{ error?: string }>(res, {});
            if (!res.ok) throw new Error(data.error || "Failed to delete employee");
            if (editingEmployee?.id === emp.id) {
                setEditingEmployee(null);
            }
            onNotify("success", "Employee profile deleted.");
            await onRefresh();
        } catch (err) {
            onNotify(
                "error",
                err instanceof Error ? err.message : "Failed to delete employee"
            );
        } finally {
            setDeletingEmployeeId(null);
        }
    }

    function employeeActions(employee: EmployeeItem) {
        if (!canManage) return null;
        return <div className="flex justify-end gap-2">
            <button type="button" className="fmic-secondary" onClick={() => openEditEmployee(employee)}>{t("Edit")}</button>
            <button type="button" disabled={deletingEmployeeId === employee.id}
                onClick={() => void handleDeleteEmployee(employee)}
                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100">
                {deletingEmployeeId === employee.id ? t("Deleting…") : t("Delete")}
            </button>
        </div>;
    }

    return (
        <div className="space-y-6">
            {canManage && (showForm || editingEmployee) && (
                <div className="animate-drawer-slide">
                    <Panel
                        title={
                            editingEmployee
                                ? `Adjust employee (${editingEmployee.employeeCode})`
                                : t("Add employee")
                        }
                        subtitle={
                            editingEmployee
                                ? t("Update employee profile, department, and compensation")
                                : t("Create a new employee record")
                        }
                        action={
                            <button
                                type="button"
                                onClick={() => {
                                    setShowForm(false);
                                    setEditingEmployee(null);
                                }}
                                className="cursor-pointer rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                            >
                                {t("Close")}
                            </button>
                        }
                    >
                        {editingEmployee ? (
                            <form
                                onSubmit={handleSaveEmployeeEdit}
                                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                            >
                                <Field label={t("Full name")}>
                                    <input
                                        required
                                        className={inputClass}
                                        value={editName}
                                        onChange={(e) => setEditName(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Email")}>
                                    <input
                                        required
                                        type="email"
                                        className={inputClass}
                                        value={editEmail}
                                        onChange={(e) => setEditEmail(e.target.value)}
                                    />
                                </Field>
                                <EmployeePicker label={t("Nationality")} value={editNationality} onChange={setEditNationality} options={options.nationality} />
                                <Field label={t("Iqama / National ID")}>
                                    <input
                                        className={inputClass}
                                        value={editIdNumber}
                                        onChange={(e) => setEditIdNumber(e.target.value)}
                                    />
                                </Field>
                                <EmployeePicker label={t("Job title")} value={editJobTitle} onChange={setEditJobTitle} options={options.jobTitle} />
                                <EmployeePicker label={t("Department")} value={editDepartment} onChange={setEditDepartment} options={options.department} />
                                <Field label={t("IBAN")}>
                                    <input
                                        className={inputClass}
                                        value={editIban}
                                        onChange={(e) => setEditIban(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Basic salary (SAR)")}>
                                    <input
                                        required
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={editBasicSalary}
                                        onChange={(e) => setEditBasicSalary(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Housing allowance (SAR)")}>
                                    <input
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={editHousing}
                                        onChange={(e) => setEditHousing(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Transport allowance (SAR)")}>
                                    <input
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={editTransport}
                                        onChange={(e) => setEditTransport(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Status")}>
                                    <select
                                        className={inputClass}
                                        value={editIsActive ? "ACTIVE" : "INACTIVE"}
                                        onChange={(e) =>
                                            setEditIsActive(e.target.value === "ACTIVE")
                                        }
                                    >
                                        <option value="ACTIVE">{t("ACTIVE")}</option>
                                        <option value="INACTIVE">{t("INACTIVE")}</option>
                                    </select>
                                </Field>
                                <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                                    <button
                                        type="submit"
                                        disabled={savingEdit}
                                        className={primaryBtnClass}
                                    >
                                        {savingEdit ? t("Saving...") : t("Save changes")}
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    onPostForm(
                                        "/api/employees",
                                        {
                                            employeeCode: empCode,
                                            fullName: empName,
                                            email: empEmail,
                                            nationality: empNationality,
                                            iqamaOrNationalId: empIdNumber,
                                            jobTitle: empJobTitle,
                                            department: empDepartment,
                                            iban: empIban,
                                            basicSalary: Number(empBasicSalary),
                                            housingAllowance: Number(empHousing || 0),
                                            transportAllowance: Number(empTransport || 0),
                                        },
                                        "Employee created.",
                                        () => {
                                            setEmpCode("");
                                            setEmpName("");
                                            setEmpEmail("");
                                            setEmpIdNumber("");
                                            setEmpJobTitle("");
                                            setEmpDepartment("");
                                            setEmpIban("");
                                            setEmpBasicSalary("");
                                            setEmpHousing("0");
                                            setEmpTransport("0");
                                        }
                                    );
                                }}
                                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                            >
                                <Field label={t("Employee code")}>
                                    <input
                                        required
                                        className={inputClass}
                                        value={empCode}
                                        onChange={(e) => setEmpCode(e.target.value)}
                                        placeholder="EMP-001"
                                    />
                                </Field>
                                <Field label={t("Full name")}>
                                    <input
                                        required
                                        className={inputClass}
                                        value={empName}
                                        onChange={(e) => setEmpName(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Email")}>
                                    <input
                                        required
                                        type="email"
                                        className={inputClass}
                                        value={empEmail}
                                        onChange={(e) => setEmpEmail(e.target.value)}
                                    />
                                </Field>
                                <EmployeePicker label={t("Nationality")} value={empNationality} onChange={setEmpNationality} options={options.nationality} />
                                <Field label={t("Iqama / National ID")}>
                                    <input
                                        className={inputClass}
                                        value={empIdNumber}
                                        onChange={(e) => setEmpIdNumber(e.target.value)}
                                    />
                                </Field>
                                <EmployeePicker label={t("Job title")} value={empJobTitle} onChange={setEmpJobTitle} options={options.jobTitle} />
                                <EmployeePicker label={t("Department")} value={empDepartment} onChange={setEmpDepartment} options={options.department} />
                                <Field label={t("IBAN")}>
                                    <input
                                        className={inputClass}
                                        value={empIban}
                                        onChange={(e) => setEmpIban(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Basic salary (SAR)")}>
                                    <input
                                        required
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={empBasicSalary}
                                        onChange={(e) => setEmpBasicSalary(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Housing allowance (SAR)")}>
                                    <input
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={empHousing}
                                        onChange={(e) => setEmpHousing(e.target.value)}
                                    />
                                </Field>
                                <Field label={t("Transport allowance (SAR)")}>
                                    <input
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={empTransport}
                                        onChange={(e) => setEmpTransport(e.target.value)}
                                    />
                                </Field>
                                <div className="flex items-end justify-end sm:col-span-2">
                                    <button type="submit" className={primaryBtnClass}>
                                        {t("Create employee")}
                                    </button>
                                </div>
                            </form>
                        )}
                    </Panel>
                </div>
            )}

            <Panel
                title={t("Employees")}
                subtitle={t("{count} records", { count: filteredEmployees.length })}
                action={
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            type="search"
                            aria-label={t("Search employees")}
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t("Search employees...")}
                            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-teal-500"
                        />
                        {canManage && <button
                            type="button"
                            onClick={() => {
                                setEditingEmployee(null);
                                setShowForm((prev) => !prev);
                            }}
                            className={primaryBtnClass}
                        >
                            {showForm ? t("Close form") : t("+ Add employee")}
                        </button>}
                    </div>
                }
            >
                <ul className="divide-y divide-slate-100 md:hidden">
                    {filteredEmployees.map(emp => <li key={emp.id} className="space-y-3 py-3">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <button className="text-start font-semibold text-teal-800 hover:underline" onClick={() => setProfile(emp)}>{emp.fullName}</button>
                                <p className="fmic-muted break-all">{emp.employeeCode}</p>
                                <p className="fmic-muted">{[emp.jobTitle, emp.department].filter(Boolean).join(" · ")}</p>
                            </div>
                            <StatusBadge status={emp.isActive ? "ACTIVE" : "INACTIVE"} />
                        </div>
                        {employeeActions(emp)}
                    </li>)}
                </ul>
                {!filteredEmployees.length && <EmptyState title={t("No employees found")} detail={t("Adjust your search to find an employee.")} />}
                {filteredEmployees.length > 0 && <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[760px] text-start text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                                <th className="pb-3">{t("Employee")}</th>
                                <th className="pb-3">{t("Job title / Department")}</th>
                                <th className="pb-3">{t("Basic salary")}</th>
                                <th className="pb-3">{t("Status")}</th>
                                {canManage && <th className="pb-3 text-end">{t("Actions")}</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {filteredEmployees.map((emp) => (
                                <tr
                                    key={emp.id}
                                    className="transition-colors duration-150 hover:bg-teal-50/35"
                                >
                                    <td className="py-3.5">
                                        <div className="flex items-center gap-3">
                                            <div className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                                                {initials(emp.fullName)}
                                            </div>
                                            <div>
                                                <button className="font-semibold text-teal-800 underline-offset-4 hover:underline" onClick={() => setProfile(emp)}>{emp.fullName}</button>
                                                <p className="text-xs text-slate-400">
                                                    {emp.employeeCode}{emp.email ? ` · ${emp.email}` : ""}
                                                </p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="py-3.5 text-slate-600">
                                        <p className="font-medium text-slate-700">
                                            {emp.jobTitle || "—"}
                                        </p>
                                        <p className="text-xs text-slate-400">
                                            {emp.department || "—"}
                                        </p>
                                    </td>
                                    <td className="py-3.5 font-medium tabular-nums text-slate-800">
                                        {emp.basicSalary == null ? "—" : money(emp.basicSalary)}
                                    </td>
                                    <td className="py-3.5">
                                        <StatusBadge
                                            status={emp.isActive !== false ? "ACTIVE" : "INACTIVE"}
                                        />
                                    </td>
                                    {canManage && <td className="py-3.5 text-end">{employeeActions(emp)}</td>}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>}
            </Panel>
            {profile && <EmployeeProfile employee={profile} onClose={() => setProfile(null)} />}
        </div>
    );
}