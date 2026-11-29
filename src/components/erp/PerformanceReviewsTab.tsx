"use client";

import { useLanguage, useTranslation } from "./Language";

import { useEffect, useRef, useState } from "react";
import type { SessionUser } from "@/src/lib/access-policy";
import { evaluationRatings, followUpFields, isReviewCadence, isReviewDate, periodStart, reviewCadences, reviewRatings, reviewTemplates, riyadhToday,
  type PerformanceReview, type ReviewCadence } from "@/src/lib/performance-reviews";
import AttendanceInsight from "../attendance/AttendanceInsight";
import EvaluationForm, { EvaluationTotal, type EvaluationDraft } from "./EvaluationForm";
import { EmptyState, Panel, type EmployeeItem } from "./types";

export default function PerformanceReviewsTab({ user, employees, notify }: {
  user: SessionUser;
  employees: EmployeeItem[];
  notify: (type: "success" | "error", message: string) => void;
}) {
  const t = useTranslation();
  const language = useLanguage();
  const dateFormat = new Intl.DateTimeFormat(language === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", { dateStyle: "medium", timeZone: "UTC" });
  const displayDate = (date: string) => dateFormat.format(new Date(date + "T00:00:00Z"));
  const [employeeId, setEmployeeId] = useState("");
  const [cadence, setCadence] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [results, setResults] = useState<{ reviews: PerformanceReview[]; hasMore: boolean }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState("");
  const [team, setTeam] = useState<{ key: string; rows: { employeeId: string; closed: boolean }[] }>();
  const [teamError, setTeamError] = useState("");
  const [acknowledging, setAcknowledging] = useState("");
  const form = useRef<HTMLDivElement>(null);
  const [formCadence, setFormCadence] = useState<ReviewCadence>("WEEKLY");
  const [end, setEnd] = useState(riyadhToday);
  const [saving, setSaving] = useState(false);

  const assigned = employees.filter(employee => employee.isActive && user.assignmentIds.includes(employee.id));
  const canFilterEmployee = employees.length > 1;
  const supervisor = user.role === "SUPERVISOR";
  const teamKey = `${formCadence}:${end}`;
  const currentTeam = team?.key === teamKey ? team.rows : null;
  const openEmployee = assigned.find(employee => employee.id === selected);
  const validEnd = isReviewDate(end) && end <= riyadhToday();
  const period = validEnd ? `${displayDate(periodStart(end, formCadence))} ${t("to")} ${displayDate(end)}` : "";

  useEffect(() => {
    if (!supervisor || !validEnd) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ team: "1", cadence: formCadence, periodEnd: end });
    setTeamError("");
    void fetch(`/api/performance-reviews?${params}`, { signal: controller.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to load performance reviews.");
      if (!controller.signal.aborted) setTeam({ key: teamKey, rows: body.team });
    }).catch(err => {
      if (!controller.signal.aborted) setTeamError(err instanceof Error ? err.message : "Unable to load performance reviews.");
    });
    return () => controller.abort();
  }, [end, formCadence, revision, supervisor, teamKey, validEnd]);

  useEffect(() => {
    if (selected) form.current?.focus();
  }, [selected]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page) });
    if (employeeId) params.set("employeeId", employeeId);
    if (cadence) params.set("cadence", cadence);
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/performance-reviews?${params}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Unable to load performance reviews.");
        if (!controller.signal.aborted) setResults(body);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load performance reviews.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [employeeId, cadence, page, revision]);

  async function submit(site: string, evaluation: EvaluationDraft) {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/performance-reviews", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: selected, cadence: formCadence, periodEnd: end, site, evaluation }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to submit the review.");
      setTeam(previous => previous?.key === teamKey
        ? { ...previous, rows: previous.rows.map(row => row.employeeId === selected ? { ...row, closed: true } : row) }
        : previous);
      setSelected("");
      setPage(1);
      setRevision(value => value + 1);
      notify("success", "Report signed and closed.");
      document.getElementById("team-review-queue")?.focus();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Unable to submit the review.");
      setRevision(value => value + 1);
    } finally {
      setSaving(false);
    }
  }

  async function acknowledge(id: string) {
    setAcknowledging(id);
    try {
      const response = await fetch("/api/performance-reviews", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Unable to acknowledge the report.");
      setRevision(value => value + 1);
      notify("success", "Report acknowledged.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Unable to acknowledge the report.");
    } finally {
      setAcknowledging("");
    }
  }

  return <div className="space-y-5">
    {supervisor && <div id="team-review-queue" tabIndex={-1}><Panel title={t("Team review queue")}>
      <div className="fmic-filter mb-4">
        <label className="flex flex-wrap items-center gap-2">{t("Review period")}
          <select aria-label={t("Review period")} value={formCadence} disabled={Boolean(selected)}
            onChange={event => {
              if (isReviewCadence(event.target.value)) setFormCadence(event.target.value);
            }}>
            {Object.entries(reviewCadences).map(([id, option]) => <option key={id} value={id}>{t(option.label)}</option>)}
          </select></label>
        <label className="flex flex-wrap items-center gap-2">{t("Period end")}<input type="date" min="1900-01-07" max={riyadhToday()}
          disabled={Boolean(selected)} value={end} onChange={event => setEnd(event.target.value)}
          className="min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2" /></label>
        {period && <p className="fmic-muted">{period}</p>}
      </div>
      {!validEnd ? <p className="fmic-error" role="alert">{t("Choose a valid review period.")}</p> :
        teamError ? <p className="fmic-error" role="alert">{t(teamError)} <button className="fmic-secondary"
          onClick={() => setRevision(value => value + 1)}>{t("Retry")}</button></p> :
        !currentTeam ? <p role="status">{t("Loading reviews")}</p> :
        !currentTeam.length ? <p className="fmic-muted">{t("Your administrator can assign employees to you from Accounts.")}</p> :
        <>
          <p className="mb-3 font-medium" role="status">{t("{closed} of {total} reports closed", {
            closed: currentTeam.filter(row => row.closed).length, total: currentTeam.length,
          })}</p>
          <ul className="divide-y divide-slate-200">
            {currentTeam.filter(row => !row.closed).concat(currentTeam.filter(row => row.closed)).map(row => {
              const employee = assigned.find(item => item.id === row.employeeId);
              if (!employee) return null;
              return <li key={row.employeeId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div><p dir="auto" className="font-semibold">{employee.fullName}</p>
                  <p className="fmic-muted">{employee.employeeCode} · {employee.jobTitle}</p></div>
                {row.closed ? <span className="rounded-md bg-teal-50 px-2 py-1 text-sm text-teal-800">{t("Closed")}</span> :
                  <button className="fmic-primary" disabled={Boolean(selected)} onClick={() => setSelected(row.employeeId)}>
                    {t("Start report")}
                  </button>}
              </li>;
            })}
          </ul>
        </>}
    </Panel></div>}

    {supervisor && openEmployee && <div ref={form} tabIndex={-1}>
      <div className="mb-4"><Panel title={t("Attendance context")}><AttendanceInsight employeeId={selected}
        from={validEnd?periodStart(end,formCadence):undefined} to={end} /></Panel></div>
      <EvaluationForm key={selected} name={openEmployee.fullName} code={openEmployee.employeeCode}
        jobTitle={openEmployee.jobTitle} supervisor={user.fullName} period={period}
        evaluationDate={displayDate(riyadhToday())} minimumDate={end} saving={saving}
        cancel={() => {
          setSelected("");
          document.getElementById("team-review-queue")?.focus();
        }} close={submit} />
    </div>}

    <Panel title={t("Review history")}
      subtitle={user.role === "SUPERVISOR" ? t("Feedback on your own work and reviews you submitted for current assignments.") : undefined}>
      <div className="fmic-filter mb-4">
        {canFilterEmployee && <label className="flex flex-wrap items-center gap-2">{t("Employee")}<select aria-label={t("Filter by employee")} value={employeeId}
          onChange={event => { setEmployeeId(event.target.value); setPage(1); }}>
          <option value="">{t("All visible employees")}</option>
          {employees.map(employee => <option value={employee.id} key={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}
        </select></label>}
        <label className="flex flex-wrap items-center gap-2">{t("Period")}<select aria-label={t("Filter by period")} value={cadence}
          onChange={event => { setCadence(event.target.value); setPage(1); }}>
          <option value="">{t("All periods")}</option>
          {Object.entries(reviewCadences).map(([id, option]) => <option key={id} value={id}>{t(option.label)}</option>)}
        </select></label>
      </div>
      {loading ? <div className="fmic-skeleton h-36" role="status" aria-label={t("Loading reviews")} /> :
        error ? <div className="fmic-error" role="alert">{t(error)} <button className="fmic-secondary ms-2"
          onClick={() => setRevision(value => value + 1)}>{t("Retry")}</button></div> :
        !results?.reviews.length ? <EmptyState title={t("No reviews found")} detail={t("Reviews will appear here when they match your filters.")} /> :
        <ul className="grid gap-4 xl:grid-cols-2">
          {results.reviews.map(review => <li key={review.id} className="min-w-0 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><h3 className="font-semibold">{review.employeeName}</h3>
                <p className="fmic-muted">{review.employeeCode} · {t(reviewCadences[review.cadence].label)}</p></div>
              <p className="rounded-lg bg-teal-50 px-2 py-1 text-sm font-semibold text-teal-800">
                {review.evaluation ? t("Closed") : review.rating === null ? "—" : `${review.rating}/5 · ${t(reviewRatings[review.rating - 1])}`}
              </p>
            </div>
            <p className="fmic-muted mt-2">{displayDate(periodStart(review.periodEnd, review.cadence))} {t("to")} {displayDate(review.periodEnd)} · {review.supervisorName}</p>
            {review.site && <p className="fmic-muted mt-1 break-words">{t("Site:")} {review.site}</p>}
            {review.evaluation ? <details className="mt-3 rounded-lg border border-slate-200">
              <summary className="cursor-pointer px-3 py-2 font-medium">{t(reviewTemplates[review.evaluation.template].title)}</summary>
              <div className="space-y-3 px-3 pb-3">
                <p className="fmic-muted">{t("Job title")} · <bdi>{review.evaluation.jobTitle || "—"}</bdi></p>
                <EvaluationTotal criteria={review.evaluation.criteria} />
                <details><summary className="cursor-pointer text-sm text-teal-800">{t("Attendance context")}</summary>
                  <AttendanceInsight employeeId={review.employeeId} from={periodStart(review.periodEnd,review.cadence)}
                    to={review.periodEnd}/></details>
                <dl className="grid gap-2">
                  {reviewTemplates[review.evaluation.template].criteria.map(([id, label]) => {
                    const item = review.evaluation!.criteria[id];
                    return <div key={id} className="rounded-lg bg-slate-50 p-2">
                      <dt className="font-semibold">{t(label)}</dt>
                      <dd className="text-sm">{item.score === null ? t("N/O · Not observed") : `${item.score} · ${t(evaluationRatings[item.score - 1])}`}</dd>
                      {item.example && <dd dir="auto" className="break-words text-sm">{item.example}</dd>}
                    </div>;
                  })}
                  {Object.entries(followUpFields).map(([key, label]) => {
                    const value = review.evaluation!.followUp[key as keyof typeof followUpFields];
                    return value && <div key={key}><dt className="fmic-muted">{t(label)}</dt>
                      <dd dir="auto" className="whitespace-pre-wrap break-words">{key === "reviewDate" ? displayDate(value) : value}</dd></div>;
                  })}
                </dl>
                <p className="fmic-muted">{t("Supervisor signature")} · <bdi>{review.supervisorName}</bdi> · {displayDate(review.evaluation.evaluationDate)}</p>
                <p className="fmic-muted">{review.evaluation.acknowledgedAt ? t("Employee acknowledged") : t("Awaiting employee acknowledgment")}</p>
                {review.employeeId === user.id && !review.evaluation.acknowledgedAt &&
                  <button className="fmic-secondary" disabled={Boolean(acknowledging)}
                    onClick={() => void acknowledge(review.id)}>{t("Acknowledge report")}</button>}
              </div>
            </details> : <p dir="auto" className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{review.feedback}</p>}
          </li>)}
        </ul>}
      {!loading && !error && (page > 1 || results?.hasMore) && <div className="mt-4 flex items-center justify-end gap-3">
        <button className="fmic-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>{t("Previous")}</button>
        <span className="fmic-muted">{t("Page")} {page}</span>
        <button className="fmic-secondary" disabled={!results?.hasMore} onClick={() => setPage(page + 1)}>{t("Next")}</button>
      </div>}
    </Panel>
  </div>;
}
