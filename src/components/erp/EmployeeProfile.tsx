"use client";

import { useTranslation } from "./Language";

import { useEffect, useRef } from "react";
import { initials, money, StatusBadge, type EmployeeItem } from "./types";

export default function EmployeeProfile({ employee, onClose }: { employee: EmployeeItem; onClose: () => void }) {
  const t = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const fields: [string, string | undefined][] = [
    ["Employee ID", employee.employeeCode], ["Department", employee.department], ["Work email", employee.email],
    ["Nationality", employee.nationality], ["National ID / Iqama", employee.iqamaOrNationalId], ["IBAN", employee.iban],
    ["Basic salary", employee.basicSalary == null ? undefined : money(employee.basicSalary)],
    ["Housing allowance", employee.housingAllowance == null ? undefined : money(employee.housingAllowance)],
    ["Transport allowance", employee.transportAllowance == null ? undefined : money(employee.transportAllowance)],
  ];

  return <dialog className="fmic-dialog" aria-labelledby="employee-profile-name" ref={dialog} onCancel={onClose}>
    <div className="fmic-profile-head">
      <div className="fmic-profile-avatar" aria-hidden="true">{initials(employee.fullName)}</div>
      <div><h2 id="employee-profile-name">{employee.fullName}</h2><p>{employee.jobTitle || employee.department}</p></div>
      <StatusBadge status={employee.isActive ? "ACTIVE" : "INACTIVE"} />
    </div>
    <dl className="fmic-profile-fields">{fields.filter(([, value]) => value).map(([label, value]) =>
      <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
    <button className="fmic-secondary m-5" onClick={onClose}>{t("Close profile")}</button>
  </dialog>;
}
