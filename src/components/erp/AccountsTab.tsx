"use client";

import { useTranslation } from "./Language";

import { useEffect, useState, type FormEvent } from "react";
import { roles, type AppRole } from "@/src/lib/access-policy";
import { EmptyState, Panel, StatusBadge, type EmployeeItem } from "./types";

type Account = { employeeId: string; role: AppRole; enabled: boolean; mustChangePassword: boolean; isActive: boolean };
type Assignment = { supervisorId: string; employeeId: string };

export default function AccountsTab({ employees, ownId, notify }: {
  employees: EmployeeItem[]; ownId: string; notify: (type: "success" | "error", message: string) => void;
}) {
  const t = useTranslation();
  const [data, setData] = useState<{ accounts: Account[]; assignments: Assignment[] }>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<Account | null>(null);
  const [creating, setCreating] = useState(false);
  const [assigned, setAssigned] = useState<string[]>([]);
  const [assignmentSearch, setAssignmentSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const byId = new Map(employees.map(employee => [employee.id, employee]));

  async function load(signal?: AbortSignal) {
    setError("");
    try {
      const response = await fetch("/api/accounts", { signal });
      if (!response.ok) throw new Error("Unable to load accounts.");
      setData(await response.json());
    } catch {
      if (!signal?.aborted) setError("Unable to load accounts.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  function open(account?: Account) {
    setCreating(!account);
    setDraft(account ?? { employeeId: "", role: "TECHNICIAN", enabled: true, mustChangePassword: true, isActive: true });
    setAssigned(account ? data?.assignments.filter(a => a.supervisorId === account.employeeId).map(a => a.employeeId) ?? [] : []);
    setAssignmentSearch("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    const password = new FormData(event.currentTarget).get("password");
    try {
      const response = await fetch("/api/accounts", {
        method: creating ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: draft.employeeId, role: draft.role, enabled: Boolean(draft.enabled),
          password: password || undefined, assignmentIds: draft.role === "SUPERVISOR" ? assigned : [] }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Unable to save account.");
      setDraft(null);
      notify("success", creating ? "Account created." : "Account updated. Previous sessions were revoked.");
      await load();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Unable to save account.");
    } finally {
      setBusy(false);
    }
  }

  const available = employees.filter(e => e.isActive && !data?.accounts.some(a => a.employeeId === e.id));
  const matching = data?.accounts.filter(account => {
    const e = byId.get(account.employeeId);
    return [e?.fullName, e?.employeeCode, account.role].join(" ").toLowerCase().includes(search.trim().toLowerCase());
  });

  return <div className="space-y-5">
    {draft && <Panel title={creating ? t("Create an account") : t("Manage {name}", { name: byId.get(draft.employeeId)?.fullName ?? "" })}>
      <form className="fmic-form max-w-2xl" onSubmit={save} key={creating ? "new" : draft.employeeId}>
        {creating && <label>{t("Employee")}<select required value={draft.employeeId} onChange={e => {
          setDraft({ ...draft, employeeId: e.target.value });
          setAssigned(ids => ids.filter(id => id !== e.target.value));
        }}>
          <option value="">{t("Select an employee")}</option>
          {available.map(e => <option key={e.id} value={e.id}>{e.fullName} · {e.employeeCode}</option>)}
        </select></label>}
        <label>{t("Role")}<select value={draft.role} onChange={e => setDraft({ ...draft, role: e.target.value as AppRole })}>
          {roles.map(role => <option key={role} value={role}>{t(role)}</option>)}
        </select></label>
        <label className="fmic-check"><input type="checkbox" checked={Boolean(draft.enabled)}
          disabled={!draft.isActive} onChange={e => setDraft({ ...draft, enabled: e.target.checked })} /> {t("Sign-in enabled")}</label>
        <label>{creating ? t("Temporary password") : t("Reset password (optional)")}<input name="password" type="password"
          required={creating} minLength={14} autoComplete="new-password" /></label>
        <p className="fmic-muted">{t("Share the temporary password privately. The employee must change it at sign-in.")}</p>
        {draft.role === "SUPERVISOR" && <fieldset className="fmic-assignment">
          <legend>{t("Assigned employees (")}{assigned.length})</legend>
          <input type="search" aria-label={t("Search assignment candidates")} placeholder={t("Find employees")} value={assignmentSearch}
            onChange={e => setAssignmentSearch(e.target.value)} />
          <div className="mt-3 max-h-52 overflow-auto">
            {employees.filter(e => e.id !== draft.employeeId && `${e.fullName} ${e.employeeCode}`.toLowerCase().includes(assignmentSearch.toLowerCase()))
              .map(e => <label className="fmic-check py-2" key={e.id}><input type="checkbox" checked={assigned.includes(e.id)}
                onChange={event => setAssigned(ids => event.target.checked ? [...ids, e.id] : ids.filter(id => id !== e.id))} />
                {e.fullName} · {e.employeeCode}</label>)}
          </div>
        </fieldset>}
        <div className="flex gap-3">
          <button className="fmic-primary" disabled={busy}>{busy ? t("Saving…") : t("Save account")}</button>
          <button type="button" className="fmic-secondary" disabled={busy} onClick={() => setDraft(null)}>{t("Cancel")}</button>
        </div>
      </form>
    </Panel>}
    <Panel title={t("Employee accounts")} subtitle={t("Manage sign-in access and supervisor assignments.")}
      action={<button className="fmic-primary" disabled={!available.length || busy} onClick={() => open()}>{t("Create account")}</button>}>
      <input className="fmic-input mb-4 w-full sm:w-auto" type="search" aria-label={t("Search accounts")} placeholder={t("Search accounts")}
        value={search} onChange={e => setSearch(e.target.value)} />
      {error ? <p role="alert">{t(error)} <button className="fmic-secondary" onClick={() => void load()}>{t("Retry")}</button></p> :
        !data ? <div className="fmic-skeleton h-36" role="status"><span className="sr-only">{t("Loading accounts")}</span></div> :
          !matching?.length ? <EmptyState title={t("No accounts found")} detail={t("Create an account or clear your search.")} /> :
            <div className="overflow-x-auto"><table className="fmic-table w-full min-w-[30rem]">
              <thead><tr><th>{t("Employee")}</th><th>{t("Role")}</th><th>{t("Sign-in status")}</th><th>{t("Action")}</th></tr></thead>
              <tbody>{matching.map(account => {
                const employee = byId.get(account.employeeId);
                return <tr key={account.employeeId}>
                  <td><strong>{employee?.fullName ?? account.employeeId}</strong><div className="fmic-muted">{employee?.employeeCode}</div></td>
                  <td>{t(account.role)}</td>
                  <td><StatusBadge status={account.enabled && account.isActive ? "ACTIVE" : "INACTIVE"} />
                    {Boolean(account.mustChangePassword) && <div className="fmic-muted">{t("Password change required")}</div>}</td>
                  <td>{account.employeeId === ownId ? t("Your account") : <button className="fmic-secondary"
                    disabled={busy} onClick={() => open({ ...account, enabled: Boolean(account.enabled && account.isActive) })}>{t("Manage")}</button>}</td>
                </tr>;
              })}</tbody>
            </table></div>}
    </Panel>
  </div>;
}
