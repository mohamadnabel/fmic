"use client";

import { Crosshair, LocateFixed, Maximize, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { radiusPresets, validCoordinates, type Coordinates, type LocationResult } from "@/src/lib/location-picker";
import { useLanguage, useTranslation } from "../erp/Language";
import AttendanceMap from "./AttendanceMap";
import { request } from "./client";

type Props = {
  latitude: string; longitude: string; radius: number; name: string; address: string;
  onCoordinates: (latitude: string, longitude: string, suggestedAddress?: string) => void;
  onRadius: (radius: number) => void;
};

export default function LocationPicker({ latitude, longitude, radius, name, address, onCoordinates, onRadius }: Props) {
  const t = useTranslation(), language = useLanguage();
  const [pending, setPending] = useState("");
  const [issue, setIssue] = useState("");
  const [status, setStatus] = useState("");
  const [accuracy, setAccuracy] = useState<number>();
  const [query, setQuery] = useState("");
  const [link, setLink] = useState("");
  const [results, setResults] = useState<LocationResult[]>();
  const [recenter, setRecenter] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const valid = latitude !== "" && longitude !== "" && validCoordinates(Number(latitude), Number(longitude));
  const points = useMemo(() => valid ? [{
    latitude: Number(latitude), longitude: Number(longitude), radius, label: name || t("Work location"),
  }] : [], [valid, latitude, longitude, radius, name, t]);

  useEffect(() => {
    if (expanded && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [expanded]);

  function returnToInline() {
    setExpanded(false);
    expandButton.current?.focus();
  }

  function select(position: Coordinates, source: string, precision?: number, suggestedAddress?: string) {
    onCoordinates(position.latitude.toFixed(7), position.longitude.toFixed(7), suggestedAddress);
    setAccuracy(precision);
    setIssue("");
    setStatus(source);
    setRecenter(value => value + 1);
  }

  async function locate() {
    if (pending) return;
    setIssue(""); setStatus("");
    if (!navigator.geolocation) { setIssue("This browser does not provide GPS location."); return; }
    setPending("gps");
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }));
      if (!validCoordinates(position.coords.latitude, position.coords.longitude)) throw new Error("Invalid location reading.");
      select(position.coords, "Current location selected.", Math.ceil(position.coords.accuracy));
    } catch (error) {
      const failure = error as { code?: number; message?: string };
      setIssue(failure.code === 1 ? "Location permission was denied. Enable it in your browser or use another method." :
        failure.code === 2 ? "GPS is unavailable. Try again outdoors or use another selection method." :
        failure.code === 3 ? "GPS timed out. Try again or use another selection method." : failure.message || "Invalid location reading.");
    } finally {
      setPending("");
    }
  }

  async function submit(action: "search" | "import") {
    if (pending) return;
    const value = (action === "search" ? query : link).trim();
    if (action === "search" ? value.length < 3 : !value) return;
    setPending(action); setIssue(""); setStatus("");
    if (action === "search") setResults(undefined);
    try {
      const response = await request<Coordinates & { results?: LocationResult[] }>("/location-picker", {
        method: "POST", body: JSON.stringify({ action, value, language }),
      });
      if (action === "import") select(response, "Location imported.");
      else setResults(response.results ?? []);
    } catch (error) {
      setIssue((error as Error).message);
    } finally {
      setPending("");
    }
  }

  function enter(event: KeyboardEvent<HTMLInputElement>, action: "search" | "import") {
    if (event.key === "Enter") {
      event.preventDefault();
      void submit(action);
    }
  }

  function map(expand = false) {
    return <AttendanceMap points={points} recenter={recenter} expanded={expand}
      onPick={(lat, lng) => select({ latitude: lat, longitude: lng }, "Map location selected.")} />;
  }

  function radiusControls() {
    return <div className="grid min-w-0 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <label>{t("Geofence radius slider")}<input type="range" aria-label={t("Geofence radius slider")}
          min={10} max={5000} step={1} value={Math.max(10, Math.min(5000, radius || 10))}
          className="!border-0 !bg-transparent !px-0 accent-teal-700" onChange={e => onRadius(Number(e.target.value))} /></label>
        <label>{t("Geofence radius (m)")}<input type="number" required min={10} max={5000}
          value={radius || ""} onChange={e => onRadius(Number(e.target.value))} /></label>
      </div>
      <div className="flex flex-wrap gap-2" aria-label={t("Radius presets")}>
        {radiusPresets.map(meters => <button type="button" key={meters} className={radius === meters ? "fmic-primary" : "fmic-secondary"}
          aria-pressed={radius === meters} onClick={() => onRadius(meters)}>{meters} {t("m")}</button>)}
      </div>
    </div>;
  }

  return <section aria-label={t("Location picker")} className="min-w-0 space-y-4 rounded-2xl border border-teal-100 bg-teal-50/25 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-semibold">{t("Set the site location")}</h3>
        <p className="fmic-muted">{t("Search, import a pin, or place it directly on the map.")}</p></div>
      <button type="button" className="fmic-primary" disabled={Boolean(pending)} onClick={() => void locate()}>
        <LocateFixed size={17} aria-hidden="true" />{t(pending === "gps" ? "Locating…" : "Use my current location")}
      </button>
    </div>
    <div className="grid min-w-0 gap-3 md:grid-cols-2">
      <div className="min-w-0">
        <label>{t("Search for a location")}<input type="search" dir="auto" value={query} maxLength={160}
          placeholder={t("Street, district, city or site name")} onChange={e => setQuery(e.target.value)} onKeyDown={e => enter(e, "search")} /></label>
        <button type="button" className="fmic-secondary mt-2" disabled={Boolean(pending) || query.trim().length < 3}
          onClick={() => void submit("search")}>{t(pending === "search" ? "Searching…" : "Search location")}</button>
      </div>
      <div className="min-w-0">
        <label>{t("Google Maps link or coordinates")}<input type="text" dir="ltr" value={link} maxLength={2048}
          placeholder="https://maps.app.goo.gl/…  ·  24.7136, 46.6753" onChange={e => setLink(e.target.value)} onKeyDown={e => enter(e, "import")} /></label>
        <button type="button" className="fmic-secondary mt-2" disabled={Boolean(pending) || !link.trim()}
          onClick={() => void submit("import")}>{t(pending === "import" ? "Importing…" : "Import location")}</button>
      </div>
    </div>
    {results && <div className="rounded-xl border border-slate-200 bg-white p-3">
      {results.length ? <ul className="divide-y divide-slate-100">{results.map((result, index) =>
        <li key={`${result.latitude}:${result.longitude}:${index}`}>
          <button type="button" className="w-full break-words rounded-lg px-2 py-2 text-start text-sm text-teal-900 hover:bg-teal-50"
            onClick={() => {
              select(result, "Search result selected.", undefined, address.trim() ? undefined : result.label);
              setResults(undefined);
            }}>{result.label}</button>
        </li>)}</ul> : <p role="status">{t("No matching locations. Try a nearby street, district or city.")}</p>}
      <a className="fmic-muted underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        {t("Search data © OpenStreetMap contributors")}
      </a>
    </div>}
    {!expanded && map()}
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="fmic-secondary" onClick={() => setRecenter(value => value + 1)}>
        <Crosshair size={16} aria-hidden="true" />{t("Recenter map")}
      </button>
      <button ref={expandButton} type="button" className="fmic-secondary" onClick={() => setExpanded(true)}>
        <Maximize size={16} aria-hidden="true" />{t("Fullscreen map")}
      </button>
      {valid && <span dir="ltr" className="fmic-muted">{Number(latitude).toFixed(5)}, {Number(longitude).toFixed(5)}</span>}
    </div>
    {status && <p className="text-sm text-teal-800" role="status">{t(status)} {
      accuracy !== undefined && t("GPS accuracy: {meters} m", { meters: accuracy })}</p>}
    {issue && <p className="fmic-error" role="alert">{t(issue)}</p>}
    {!expanded && radiusControls()}
    <details className="rounded-xl border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer font-medium">{t("Advanced Settings")}</summary>
      <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
        <label>{t("Latitude")}<input type="number" min={-90} max={90} step="any" dir="ltr" value={latitude}
          onChange={e => { onCoordinates(e.target.value, longitude); setAccuracy(undefined); setStatus(""); }} /></label>
        <label>{t("Longitude")}<input type="number" min={-180} max={180} step="any" dir="ltr" value={longitude}
          onChange={e => { onCoordinates(latitude, e.target.value); setAccuracy(undefined); setStatus(""); }} /></label>
      </div>
    </details>
    {expanded && <dialog ref={dialog} className="fmic-dialog !max-h-[96dvh] !w-[min(96vw,80rem)] p-3 sm:p-4"
      aria-label={t("Fullscreen map")} onClose={returnToInline}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t("Set the site location")}</h3>
        <button type="button" className="fmic-secondary" onClick={() => dialog.current?.close()}>
          <X size={16} aria-hidden="true" />{t("Close map")}
        </button>
      </div>
      {map(true)}
      <div className="my-2 flex flex-wrap gap-2">
        <button type="button" className="fmic-secondary" onClick={() => setRecenter(value => value + 1)}>{t("Recenter map")}</button>
        <button type="button" className="fmic-secondary" disabled={Boolean(pending)} onClick={() => void locate()}>
          {t(pending === "gps" ? "Locating…" : "Use my current location")}
        </button>
      </div>
      {status && <p className="fmic-muted mb-2" role="status">{t(status)} {
        accuracy !== undefined && t("GPS accuracy: {meters} m", { meters: accuracy })}</p>}
      {issue && <p className="fmic-error mb-2" role="alert">{t(issue)}</p>}
      {radiusControls()}
    </dialog>}
  </section>;
}
