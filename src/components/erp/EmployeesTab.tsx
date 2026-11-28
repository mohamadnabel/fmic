"use client";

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

interface EmployeesTabProps {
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
    showForm,
    setShowForm,
    onPostForm,
    onRefresh,
    onNotify,
}: EmployeesTabProps) {
    const [search, setSearch] = useState("");

    // Edit employee state
    const [editingEmployee, setEditingEmployee] = useState<EmployeeItem | null>(
        null
    );
    const [editName, setEditName] = useState("");
    const [editEmail, setEditEmail] = useState("");
    const [editRole, setEditRole] = useState("EMPLOYEE");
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
    const [empPassword, setEmpPassword] = useState("");
    const [empRole, setEmpRole] = useState("EMPLOYEE");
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
        setEditRole(emp.role || "EMPLOYEE");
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
                    role: editRole,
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
            `Delete ${emp.fullName} (${emp.employeeCode})? This cannot be undone.`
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

    return (
        <div className="space-y-6">
            {(showForm || editingEmployee) && (
                <div className="animate-drawer-slide">
                    <Panel
                        title={
                            editingEmployee
                                ? `Adjust employee (${editingEmployee.employeeCode})`
                                : "Add employee"
                        }
                        subtitle={
                            editingEmployee
                                ? "Update employee profile, role, department, and compensation"
                                : "Create a new employee record"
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
                                Close
                            </button>
                        }
                    >
                        {editingEmployee ? (
                            <form
                                onSubmit={handleSaveEmployeeEdit}
                                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                            >
                                <Field label="Full name">
                                    <input
                                        required
                                        className={inputClass}
                                        value={editName}
                                        onChange={(e) => setEditName(e.target.value)}
                                    />
                                </Field>
                                <Field label="Email">
                                    <input
                                        required
                                        type="email"
                                        className={inputClass}
                                        value={editEmail}
                                        onChange={(e) => setEditEmail(e.target.value)}
                                    />
                                </Field>
                                <Field label="Role">
                                    <select
                                        className={inputClass}
                                        value={editRole}
                                        onChange={(e) => setEditRole(e.target.value)}
                                    >
                                        <option value="EMPLOYEE">EMPLOYEE</option>
                                        <option value="MANAGER">MANAGER</option>
                                        <option value="ACCOUNTANT">ACCOUNTANT</option>
                                        <option value="ADMIN">ADMIN</option>
                                    </select>
                                </Field>
                                <Field label="Nationality">
                                    <input
                                        className={inputClass}
                                        value={editNationality}
                                        onChange={(e) => setEditNationality(e.target.value)}
                                    />
                                </Field>
                                <Field label="Iqama / National ID">
                                    <input
                                        className={inputClass}
                                        value={editIdNumber}
                                        onChange={(e) => setEditIdNumber(e.target.value)}
                                    />
                                </Field>
                                <Field label="Job title">
                                    <input
                                        className={inputClass}
                                        value={editJobTitle}
                                        onChange={(e) => setEditJobTitle(e.target.value)}
                                    />
                                </Field>
                                <Field label="Department">
                                    <input
                                        className={inputClass}
                                        value={editDepartment}
                                        onChange={(e) => setEditDepartment(e.target.value)}
                                    />
                                </Field>
                                <Field label="IBAN">
                                    <input
                                        className={inputClass}
                                        value={editIban}
                                        onChange={(e) => setEditIban(e.target.value)}
                                    />
                                </Field>
                                <Field label="Basic salary (SAR)">
                                    <input
                                        required
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={editBasicSalary}
                                        onChange={(e) => setEditBasicSalary(e.target.value)}
                                    />
                                </Field>
                                <Field label="Housing allowance (SAR)">
                                    <input
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={editHousing}
                                        onChange={(e) => setEditHousing(e.target.value)}
                                    />
                                </Field>
                                <Field label="Transport allowance (SAR)">
                                    <input
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={editTransport}
                                        onChange={(e) => setEditTransport(e.target.value)}
                                    />
                                </Field>
                                <Field label="Status">
                                    <select
                                        className={inputClass}
                                        value={editIsActive ? "ACTIVE" : "INACTIVE"}
                                        onChange={(e) =>
                                            setEditIsActive(e.target.value === "ACTIVE")
                                        }
                                    >
                                        <option value="ACTIVE">ACTIVE</option>
                                        <option value="INACTIVE">INACTIVE</option>
                                    </select>
                                </Field>
                                <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                                    <button
                                        type="submit"
                                        disabled={savingEdit}
                                        className={primaryBtnClass}
                                    >
                                        {savingEdit ? "Saving..." : "Save changes"}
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
                                            password: empPassword || undefined,
                                            role: empRole,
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
                                            setEmpPassword("");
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
                                <Field label="Employee code">
                                    <input
                                        required
                                        className={inputClass}
                                        value={empCode}
                                        onChange={(e) => setEmpCode(e.target.value)}
                                        placeholder="EMP-001"
                                    />
                                </Field>
                                <Field label="Full name">
                                    <input
                                        required
                                        className={inputClass}
                                        value={empName}
                                        onChange={(e) => setEmpName(e.target.value)}
                                    />
                                </Field>
                                <Field label="Email">
                                    <input
                                        required
                                        type="email"
                                        className={inputClass}
                                        value={empEmail}
                                        onChange={(e) => setEmpEmail(e.target.value)}
                                    />
                                </Field>
                                <Field label="Initial password">
                                    <input
                                        type="password"
                                        className={inputClass}
                                        value={empPassword}
                                        onChange={(e) => setEmpPassword(e.target.value)}
                                        placeholder="Optional"
                                    />
                                </Field>
                                <Field label="Role">
                                    <select
                                        className={inputClass}
                                        value={empRole}
                                        onChange={(e) => setEmpRole(e.target.value)}
                                    >
                                        <option value="EMPLOYEE">EMPLOYEE</option>
                                        <option value="MANAGER">MANAGER</option>
                                        <option value="ACCOUNTANT">ACCOUNTANT</option>
                                        <option value="ADMIN">ADMIN</option>
                                    </select>
                                </Field>
                                <Field label="Nationality">
                                    <input
                                        className={inputClass}
                                        value={empNationality}
                                        onChange={(e) => setEmpNationality(e.target.value)}
                                    />
                                </Field>
                                <Field label="Iqama / National ID">
                                    <input
                                        className={inputClass}
                                        value={empIdNumber}
                                        onChange={(e) => setEmpIdNumber(e.target.value)}
                                    />
                                </Field>
                                <Field label="Job title">
                                    <input
                                        className={inputClass}
                                        value={empJobTitle}
                                        onChange={(e) => setEmpJobTitle(e.target.value)}
                                    />
                                </Field>
                                <Field label="Department">
                                    <input
                                        className={inputClass}
                                        value={empDepartment}
                                        onChange={(e) => setEmpDepartment(e.target.value)}
                                    />
                                </Field>
                                <Field label="IBAN">
                                    <input
                                        className={inputClass}
                                        value={empIban}
                                        onChange={(e) => setEmpIban(e.target.value)}
                                    />
                                </Field>
                                <Field label="Basic salary (SAR)">
                                    <input
                                        required
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={empBasicSalary}
                                        onChange={(e) => setEmpBasicSalary(e.target.value)}
                                    />
                                </Field>
                                <Field label="Housing allowance (SAR)">
                                    <input
                                        type="number"
                                        step="0.01"
                                        className={inputClass}
                                        value={empHousing}
                                        onChange={(e) => setEmpHousing(e.target.value)}
                                    />
                                </Field>
                                <Field label="Transport allowance (SAR)">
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
                                        Create employee
                                    </button>
                                </div>
                            </form>
                        )}
                    </Panel>
                </div>
            )}

            <Panel
                title="Employees"
                subtitle={`${filteredEmployees.length} records`}
                action={
                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search employees..."
                            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-teal-500"
                        />
                        <button
                            type="button"
                            onClick={() => {
                                setEditingEmployee(null);
                                setShowForm((prev) => !prev);
                            }}
                            className={primaryBtnClass}
                        >
                            {showForm ? "Close form" : "+ Add employee"}
                        </button>
                    </div>
                }
            >
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400">
                                <th className="pb-3">Employee</th>
                                <th className="pb-3">Role / Dept</th>
                                <th className="pb-3">Basic salary</th>
                                <th className="pb-3">Status</th>
                                <th className="pb-3 text-right">Actions</th>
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
                                                <p className="font-semibold text-slate-800">
                                                    {emp.fullName}
                                                </p>
                                                <p className="text-xs text-slate-400">
                                                    {emp.employeeCode} · {emp.email}
                                                </p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="py-3.5 text-slate-600">
                                        <p className="font-medium text-slate-700">
                                            {emp.jobTitle || emp.role}
                                        </p>
                                        <p className="text-xs text-slate-400">
                                            {emp.department || "—"}
                                        </p>
                                    </td>
                                    <td className="py-3.5 font-medium tabular-nums text-slate-800">
                                        {money(emp.basicSalary)}
                                    </td>
                                    <td className="py-3.5">
                                        <StatusBadge
                                            status={emp.isActive !== false ? "ACTIVE" : "INACTIVE"}
                                        />
                                    </td>
                                    <td className="py-3.5 text-right">
                                        <div className="flex justify-end gap-2">
                                            <button
                                                type="button"
                                                onClick={() => openEditEmployee(emp)}
                                                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                            >
                                                Adjust
                                            </button>
                                            <button
                                                type="button"
                                                disabled={deletingEmployeeId === emp.id}
                                                onClick={() => handleDeleteEmployee(emp)}
                                                className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                            >
                                                {deletingEmployeeId === emp.id
                                                    ? "Deleting..."
                                                    : "Delete"}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {!filteredEmployees.length && (
                                <tr>
                                    <td colSpan={5}>
                                        <EmptyState
                                            title="No employees found"
                                            detail="Add an employee or adjust your search."
                                        />
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </Panel>
        </div>
    );
}