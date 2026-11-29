"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { SessionUser } from "@/src/lib/access-policy";
import { isReviewCadence, periodStart, reviewCadences, reviewRatings, riyadhToday,
  type PerformanceReview, type ReviewCadence } from "@/src/lib/performance-reviews";
import { EmptyState, Panel, type EmployeeItem } from "./types";

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const displayDate = (date: string) => dateFormat.format(new Date(date + "T00:00:00Z"));

export default function PerformanceReviewsTab({ user, employees, notify }: {
  user: SessionUser;
  employees: EmployeeItem[];
  notify: (type: "success" | "error", message: string) => void;
}) {
  const [employeeId, setEmployeeId] = useState("");
  const [cadence, setCadence] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [results, setResults] = useState<{ reviews: PerformanceReview[]; hasMore: boolean }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formCadence, setFormCadence] = useState<ReviewCadence>("WEEKLY");
  const [end, setEnd] = useState(riyadhToday);
  const [saving, setSaving] = useState(false);

  const assigned = employees.filter(employee => employee.isActive && user.assignmentIds.includes(employee.id));
  const canFilterEmployee = employees.length > 1;
  const canSubmit = user.role === "SUPERVISOR" && assigned.length > 0;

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const response = await fetch("/api/performance-reviews", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: fields.get("employeeId"), cadence: formCadence, periodEnd: end,
          rating: Number(fields.get("rating")), site: fields.get("site"), feedback: fields.get("feedback") }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to submit the review.");
      setShowForm(false);
      setEmployeeId("");
      setCadence("");
      setPage(1);
      setRevision(value => value + 1);
      notify("success", "Performance review submitted.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Unable to submit the review.");
    } finally {
      setSaving(false);
    }
  }

  return <div className="space-y-5">
    {showForm && canSubmit && <Panel title="New performance review"
      subtitle="The employee and authorized reviewers can read submitted feedback.">
      <form className="fmic-form max-w-2xl" onSubmit={submit}>
        <label>Employee<select aria-label="Employee" name="employeeId" defaultValue="" required>
          <option value="" disabled>Select an assigned employee</option>
          {assigned.map(employee => <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}
        </select></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label>Review period<select aria-label="Review period" value={formCadence} onChange={event => {
            if (isReviewCadence(event.target.value)) setFormCadence(event.target.value);
          }}>
            {Object.entries(reviewCadences).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
          </select></label>
          <label>Period end<input type="date" required min="1900-01-07" max={riyadhToday()} value={end}
            onChange={event => setEnd(event.target.value)} /></label>
        </div>
        {end && /^\d{4}-\d{2}-\d{2}$/.test(end) && <p className="fmic-muted">
          {displayDate(periodStart(end, formCadence))} to {displayDate(end)}
        </p>}
        <label>Project or site (optional)<input name="site" maxLength={191} /></label>
        <label>Overall performance<select aria-label="Overall performance" name="rating" required defaultValue="">
          <option value="" disabled>Select a rating</option>
          {reviewRatings.map((label, index) => <option key={label} value={index + 1}>{index + 1} · {label}</option>)}
        </select></label>
        <label>Supervisor feedback<textarea name="feedback" rows={5} maxLength={4000} required
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
          placeholder="Describe the work completed, its quality, and any follow-up needed." /></label>
        <div className="flex flex-wrap gap-3">
          <button className="fmic-primary" disabled={saving}>{saving ? "Submitting…" : "Submit review"}</button>
          <button type="button" className="fmic-secondary" disabled={saving} onClick={() => setShowForm(false)}>Cancel</button>
        </div>
      </form>
    </Panel>}

    <Panel title="Review history"
      subtitle={user.role === "SUPERVISOR" ? "Feedback on your own work and reviews you submitted for current assignments." : undefined}
      action={canSubmit && !showForm && <button className="fmic-primary" onClick={() => setShowForm(true)}>New review</button>}>
      <div className="fmic-filter mb-4">
        {canFilterEmployee && <label className="flex flex-wrap items-center gap-2">Employee<select aria-label="Filter by employee" value={employeeId}
          onChange={event => { setEmployeeId(event.target.value); setPage(1); }}>
          <option value="">All visible employees</option>
          {employees.map(employee => <option value={employee.id} key={employee.id}>{employee.fullName} · {employee.employeeCode}</option>)}
        </select></label>}
        <label className="flex flex-wrap items-center gap-2">Period<select aria-label="Filter by period" value={cadence}
          onChange={event => { setCadence(event.target.value); setPage(1); }}>
          <option value="">All periods</option>
          {Object.entries(reviewCadences).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
        </select></label>
      </div>
      {user.role === "SUPERVISOR" && !canSubmit && <p className="fmic-muted">Your administrator can assign employees to you from Accounts.</p>}
      {loading ? <div className="fmic-skeleton h-36" role="status" aria-label="Loading reviews" /> :
        error ? <div className="fmic-error" role="alert">{error} <button className="fmic-secondary ml-2"
          onClick={() => setRevision(value => value + 1)}>Retry</button></div> :
        !results?.reviews.length ? <EmptyState title="No reviews found" detail="Reviews will appear here when they match your filters." /> :
        <ul className="grid gap-4 xl:grid-cols-2">
          {results.reviews.map(review => <li key={review.id} className="min-w-0 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><h3 className="font-semibold">{review.employeeName}</h3>
                <p className="fmic-muted">{review.employeeCode} · {reviewCadences[review.cadence].label}</p></div>
              <p className="rounded-lg bg-teal-50 px-2 py-1 text-sm font-semibold text-teal-800">{review.rating}/5 · {reviewRatings[review.rating - 1]}</p>
            </div>
            <p className="fmic-muted mt-2">{displayDate(periodStart(review.periodEnd, review.cadence))} to {displayDate(review.periodEnd)} · {review.supervisorName}</p>
            {review.site && <p className="fmic-muted mt-1 break-words">Site: {review.site}</p>}
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{review.feedback}</p>
          </li>)}
        </ul>}
      {!loading && !error && (page > 1 || results?.hasMore) && <div className="mt-4 flex items-center justify-end gap-3">
        <button className="fmic-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span className="fmic-muted">Page {page}</span>
        <button className="fmic-secondary" disabled={!results?.hasMore} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </Panel>
  </div>;
}
