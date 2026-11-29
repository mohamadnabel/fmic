"use client";

import { Building2, Eye, EyeOff, Fingerprint, LockKeyhole } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SessionUser } from "@/src/lib/access-policy";

export function PasswordForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (values.get("password") !== values.get("confirm")) {
      setFeedback("The new passwords do not match.");
      return;
    }
    setBusy(true);
    setFeedback("");
    try {
      const response = await fetch("/api/auth/password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: values.get("current"), password: values.get("password") }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Password update failed.");
      onDone();
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Password update failed.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="fmic-form" onSubmit={submit}>
    <label>Current password<input required type="password" name="current" autoComplete="current-password" /></label>
    <label>New password<input required type="password" name="password" autoComplete="new-password" minLength={14} /></label>
    <label>Confirm new password<input required type="password" name="confirm" autoComplete="new-password" minLength={14} /></label>
    <p className="fmic-muted">Use at least 14 characters and sign in again after saving.</p>
    {feedback && <p className="fmic-error" role="alert">{feedback}</p>}
    <div className="flex flex-wrap gap-3">
      <button className="fmic-primary" disabled={busy}>{busy ? "Saving…" : "Update password"}</button>
      {onCancel && <button type="button" className="fmic-secondary" onClick={onCancel}>Cancel</button>}
    </div>
  </form>;
}

export default function SignIn({ user, onLogin, onLogout, onPasswordChanged, notice, onRetry }:
  { user: SessionUser | null; onLogin: (user: SessionUser) => void; onLogout: () => Promise<void>;
    onPasswordChanged: () => void; notice: string; onRetry?: () => void }) {
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeCode: values.get("employeeCode"), password: values.get("password") }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.user) throw new Error(result?.error ?? "Sign-in is unavailable. Please try again.");
      onLogin(result.user);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Sign-in is unavailable.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="fmic-login">
    <div className="fmic-login-brand">
      <div className="fmic-brand"><span><Building2 size={21} /></span> FMIC <small>Workforce</small></div>
      <div>
        <h1>Workforce<br />operations.</h1>
        <p>Employee records, custody, overtime and leave in one workspace.</p>
      </div>
      <p className="fmic-brand-footer"><LockKeyhole size={16} /> Employee access</p>
    </div>
    <section className="fmic-login-panel" aria-labelledby="sign-in-title">
      <div className="fmic-login-content">
        <div className="fmic-login-icon"><Fingerprint size={25} aria-hidden="true" /></div>
        <h2 id="sign-in-title">{user ? "Choose a new password" : "Sign in to FMIC"}</h2>
        <p className="fmic-muted">{user ? "Update your temporary password to open your workspace." : "Use the employee ID assigned by your administrator."}</p>
        {notice && <p role="status" className="fmic-notice">{notice}</p>}
        {onRetry && <button type="button" className="fmic-secondary" onClick={onRetry}>Retry connection</button>}
        {user ? <>
          <PasswordForm onDone={onPasswordChanged} />
          {error && <p className="fmic-error" role="alert">{error}</p>}
          <button type="button" className="fmic-secondary mt-4" onClick={() => void onLogout().catch(() => setError("Unable to sign out. Try again."))}>Sign out</button>
        </> : <>
          <form className="fmic-form" onSubmit={submit}>
            <label>Employee ID<input required name="employeeCode" autoComplete="username" maxLength={191} autoCapitalize="none" spellCheck={false} /></label>
            <div><label htmlFor="sign-in-password">Password</label>
              <div className="fmic-password">
                <input required id="sign-in-password" name="password" type={show ? "text" : "password"} autoComplete="current-password" />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
              </div>
            </div>
            {error && <p className="fmic-error" role="alert">{error}</p>}
            <button className="fmic-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          </form>
          <p className="fmic-muted mt-6">Forgot your password? Contact your administrator for a temporary password.</p>
        </>}
      </div>
    </section>
  </main>;
}
