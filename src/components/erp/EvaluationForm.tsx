"use client";

import { useState, type FormEvent } from "react";
import { evaluationRatings, evaluationScore, followUpFields, reviewTemplates, type Evaluation,
  type Observation, type ReviewTemplate } from "@/src/lib/performance-reviews";
import { useTranslation } from "./Language";
import { Panel } from "./types";

export type EvaluationDraft = Pick<Evaluation, "template" | "criteria" | "followUp">;

export function EvaluationTotal({ criteria }: { criteria: Record<string, Observation> }) {
  const t = useTranslation();
  const { total, count, average } = evaluationScore(criteria);
  return <dl className="grid grid-cols-3 gap-2 rounded-xl bg-teal-50 p-3 text-center text-sm text-teal-900">
    <div><dt>{t("Total score")}</dt><dd className="font-bold">{total}</dd></div>
    <div><dt>{t("Criteria scored")}</dt><dd className="font-bold">{count}</dd></div>
    <div><dt>{t("Average rating")}</dt><dd className="font-bold">{average?.toFixed(2) ?? "—"} / 5</dd></div>
  </dl>;
}

export default function EvaluationForm({ name, code, jobTitle, supervisor, period, evaluationDate, minimumDate, saving, cancel, close }: {
  name: string; code: string; jobTitle: string; supervisor: string; period: string;
  evaluationDate: string; minimumDate: string; saving: boolean; cancel: () => void;
  close: (site: string, evaluation: EvaluationDraft) => Promise<void>;
}) {
  const t = useTranslation();
  const [template, setTemplate] = useState<ReviewTemplate>("technician");
  const [scores, setScores] = useState<Record<string, string>>({});
  const { criteria, title } = reviewTemplates[template];
  const scored = Object.fromEntries(criteria.filter(([id]) => scores[id]).map(([id]) =>
    [id, { score: scores[id] === "NO" ? null : Number(scores[id]), example: "" }]));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const inputs = new FormData(event.currentTarget);
    const followUp = Object.fromEntries(Object.keys(followUpFields)
      .map(key => [key, String(inputs.get(key) ?? "")])) as Evaluation["followUp"];
    const observations = Object.fromEntries(Object.entries(scored)
      .map(([id, observation]) => [id, { ...observation, example: String(inputs.get(id + "-example") ?? "") }]));
    void close(String(inputs.get("site") ?? ""), { template, criteria: observations, followUp });
  }

  return <Panel title={t(title)} subtitle={t("Flooring and interior finishes")}>
    <form className="fmic-form" onSubmit={submit} aria-busy={saving}>
      <dl className="grid gap-3 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {[[t("Employee"), name], [t("Employee ID"), code], [t("Job title"), jobTitle || "—"],
          [t("Supervisor"), supervisor], [t("Review period"), period], [t("Evaluation date"), evaluationDate]].map(([label, value]) =>
          <div key={label}><dt className="fmic-muted">{label}</dt><dd dir="auto" className="break-words font-semibold">{value}</dd></div>)}
      </dl>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>{t("Evaluation form")}<select aria-label={t("Evaluation form")} value={template}
          onChange={e => setTemplate(e.target.value as ReviewTemplate)}>
          {Object.entries(reviewTemplates).map(([key, form]) => <option value={key} key={key}>{t(form.title)}</option>)}
        </select></label>
        <label>{t("Project / site")}<input required dir="auto" name="site" maxLength={191} /></label>
      </div>
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-2 font-semibold">{t("On-site performance")}</legend>
        <p className="fmic-muted">{t("Mark unobserved tasks N/O. Exclude them when calculating the average.")}</p>
        {criteria.map(([id, label, observation]) => <div key={id}
          className="grid min-w-0 gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h3 className="font-semibold">{t(label)}</h3>
            <p className="fmic-muted">{t(observation)}</p>
          </div>
          <div className="grid min-w-0 gap-2">
            <label>{t("Score")}<select required aria-label={t("Score for {criterion}", { criterion: t(label) })}
              value={scores[id] ?? ""} onChange={event => setScores({ ...scores, [id]: event.target.value })}>
              <option value="" disabled>{t("Select a rating")}</option>
              {evaluationRatings.map((rating, index) => <option key={rating} value={index + 1}>{index + 1} · {t(rating)}</option>)}
              <option value="NO">{t("N/O · Not observed")}</option>
            </select></label>
            <label>{t("Example from the site")}<input dir="auto" name={id + "-example"} maxLength={500}
              aria-label={t("Site example for {criterion}", { criterion: t(label) })} /></label>
          </div>
        </div>)}
      </fieldset>
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-2 font-semibold">{t("Overall rating and follow-up")}</legend>
        <EvaluationTotal criteria={scored} />
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {Object.entries(followUpFields).map(([key, label]) => <label key={key}>
            {t(label)}
            {key === "reviewDate" ? <input name={key} type="date" min={minimumDate} /> :
              key === "owner" ? <input name={key} dir="auto" maxLength={191} /> :
                <textarea name={key} dir="auto" rows={2} maxLength={1000}
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2" />}
          </label>)}
        </div>
      </fieldset>
      <p className="fmic-muted">{t("Closing signs the report as the supervisor. The employee can acknowledge it from their account.")}</p>
      <div className="flex flex-wrap gap-3">
        <button className="fmic-primary" disabled={saving}>{saving ? t("Submitting…") : t("Sign and close report")}</button>
        <button type="button" className="fmic-secondary" disabled={saving} onClick={cancel}>{t("Cancel")}</button>
      </div>
    </form>
  </Panel>;
}
