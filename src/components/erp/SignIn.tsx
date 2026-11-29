"use client";

import { LanguageSwitch, useTranslation } from "./Language";

import { Eye, EyeOff, Fingerprint, LoaderCircle } from "lucide-react";
import Image from "next/image";
import CompanyLogo from "./CompanyLogo";
import { useState, type FormEvent } from "react";
import type { SessionUser } from "@/src/lib/access-policy";

const signInArtworkStyles = `
.fmic-building-panel {
  position: relative;
  overflow: hidden;
  min-width: 0;
  background: var(--navy);
}
.fmic-building-art {
  --sign-x: 50%;
  --sign-y: 36.1%;
  position: absolute;
  inset: 0;
  container-type: size;
}
.fmic-building-photo { object-fit: cover; object-position: var(--sign-x) var(--sign-y); }
.fmic-building-art .fmic-building-sign {
  position: absolute;
  left: var(--sign-x);
  top: var(--sign-y);
  transform: translate(-50%, -50%);
  width: max(36cqw, 24cqh);
  mix-blend-mode: multiply;
  padding: 0;
  border-radius: 0;
}

.fmic-sign-in-heading { font-weight: 750; letter-spacing: -.038em; font-size: clamp(1.7rem, 4vw, 2.2rem); margin: 1rem 0 .4rem; }

@media (max-width: 640px) {
  .fmic-building-panel { height: clamp(11rem, 52vw, 17rem); }
}
`;

export function PasswordForm({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  const t = useTranslation();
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

  return <form className="fmic-form" onSubmit={submit} aria-busy={busy}>
    <label>{t("Current password")}<input required type="password" name="current" autoComplete="current-password" /></label>
    <label>{t("New password")}<input required type="password" name="password" autoComplete="new-password" minLength={14} /></label>
    <label>{t("Confirm new password")}<input required type="password" name="confirm" autoComplete="new-password" minLength={14} /></label>
    <p className="fmic-muted">{t("Use at least 14 characters and sign in again after saving.")}</p>
    {feedback && <p className="fmic-error" role="alert">{feedback}</p>}
    <div className="flex flex-wrap gap-3">
      <button className="fmic-primary" disabled={busy}>{busy && <LoaderCircle size={17} aria-hidden="true" className="fmic-motion-spinner" />}{busy ? t("Saving…") : t("Update password")}</button>
      {onCancel && <button type="button" className="fmic-secondary" onClick={onCancel}>{t("Cancel")}</button>}
    </div>
  </form>;
}

export default function SignIn({ user, onLogin, onLogout, onPasswordChanged, notice, onRetry }:
  { user: SessionUser | null; onLogin: (user: SessionUser) => void; onLogout: () => Promise<void>;
    onPasswordChanged: () => void; notice: string; onRetry?: () => void }) {
  const t = useTranslation();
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
    <style>{signInArtworkStyles}</style>
    <div className="fmic-building-panel">
      <div className="fmic-building-art" data-sign-in-artwork>
        <Image src="/fmic-building.webp" alt="" fill unoptimized
          sizes="(max-width: 640px) 100vw, 50vw" preload className="fmic-building-photo" />
        <CompanyLogo className="fmic-building-sign" />
      </div>
    </div>
    <section className="fmic-login-panel" aria-labelledby="sign-in-title">
      <div className="fmic-login-content">
        <LanguageSwitch className="mb-5" />
        <div className="fmic-login-icon"><Fingerprint size={25} aria-hidden="true" /></div>
        <h1 id="sign-in-title" className="fmic-sign-in-heading">{user ? t("Choose a new password") : t("Sign in to FMIC")}</h1>
        <p className="fmic-muted">{user ? t("Update your temporary password to open your workspace.") : t("Use the employee ID assigned by your administrator.")}</p>
        {notice && <p role="status" className="fmic-notice">{t(notice)}</p>}
        {onRetry && <button type="button" className="fmic-secondary" onClick={onRetry}>{t("Retry connection")}</button>}
        {user ? <>
          <PasswordForm onDone={onPasswordChanged} />
          {error && <p className="fmic-error" role="alert">{t(error)}</p>}
          <button type="button" className="fmic-secondary mt-4" onClick={() => void onLogout().catch(() => setError("Unable to sign out. Try again."))}>{t("Sign out")}</button>
        </> : <>
          <form className="fmic-form" onSubmit={submit} aria-busy={busy}>
            <label>{t("Employee ID")}<input required name="employeeCode" autoComplete="username" maxLength={191} autoCapitalize="none" spellCheck={false} /></label>
            <div><label htmlFor="sign-in-password">{t("Password")}</label>
              <div className="fmic-password">
                <input required id="sign-in-password" name="password" type={show ? "text" : "password"} autoComplete="current-password" />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? t("Hide password") : t("Show password")}>{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
              </div>
            </div>
            {error && <p className="fmic-error" role="alert">{t(error)}</p>}
            <button className="fmic-primary" disabled={busy}>{busy && <LoaderCircle size={17} aria-hidden="true" className="fmic-motion-spinner" />}{busy ? t("Signing in…") : t("Sign in")}</button>
          </form>
          <p className="fmic-muted mt-6">{t("Forgot your password? Contact your administrator for a temporary password.")}</p>
        </>}
      </div>
    </section>
  </main>;
}
