/// <reference types="google.maps" />
"use client";

import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { useEffect, useRef, useState } from "react";
import { useLanguage, useTranslation } from "../erp/Language";
import type { MapPoint } from "./AttendanceMap";

let authenticationFailed = false;
let mapsPromise: Promise<google.maps.MapsLibrary> | undefined;
const authenticationListeners = new Set<() => void>();

function loadMaps(key: string, language: string) {
  if (authenticationFailed) return Promise.reject(new Error("Google Maps authorization failed"));
  if (!mapsPromise) {
    const host = window as Window & { gm_authFailure?: () => void };
    const previous = host.gm_authFailure;
    host.gm_authFailure = () => {
      authenticationFailed = true;
      previous?.();
      for (const listener of authenticationListeners) listener();
    };
    setOptions({ key, v: "quarterly", region: "SA", language, authReferrerPolicy: "origin" });
    mapsPromise = importLibrary("maps");
  }
  return mapsPromise;
}

export default function GoogleAttendanceMap({ apiKey, points, onPick, onUnavailable }: {
  apiKey: string;
  points: MapPoint[];
  onPick?: (latitude: number, longitude: number) => void;
  onUnavailable: () => void;
}) {
  const t = useTranslation();
  const language = useLanguage();
  const mapLanguage = useRef(language);
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<google.maps.Map | null>(null);
  const fitted = useRef(false);
  const callbacks = useRef({ onPick, onUnavailable });
  const [maps, setMaps] = useState<google.maps.MapsLibrary>();

  useEffect(() => {
    callbacks.current = { onPick, onUnavailable };
  }, [onPick, onUnavailable]);

  useEffect(() => {
    let active = true;
    const fail = () => { if (active) callbacks.current.onUnavailable(); };
    authenticationListeners.add(fail);
    let click: google.maps.MapsEventListener | undefined;
    void loadMaps(apiKey, mapLanguage.current).then(library => {
      if (!active || !container.current) return;
      const map = new library.Map(container.current, {
        center: { lat: 24.7136, lng: 46.6753 },
        zoom: 11,
        gestureHandling: "cooperative",
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
        clickableIcons: false,
        maxZoom: 19,
      });
      click = map.addListener("click", (event: google.maps.MapMouseEvent) => {
        if (event.latLng) callbacks.current.onPick?.(event.latLng.lat(), event.latLng.lng());
      });
      instance.current = map;
      setMaps(library);
    }).catch(fail);
    return () => {
      active = false;
      authenticationListeners.delete(fail);
      click?.remove();
      instance.current = null;
      fitted.current = false;
    };
  }, [apiKey]);

  useEffect(() => {
    const map = instance.current;
    if (!map || !maps) return;

    const bounds = new google.maps.LatLngBounds();
    const info = new maps.InfoWindow();
    const overlays: google.maps.Circle[] = [];
    const listeners: google.maps.MapsEventListener[] = [];
    for (const point of points) {
      if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) continue;
      const center = { lat: point.latitude, lng: point.longitude };
      const color = point.event ? "#1c56b0" : "#087b72";
      const circle = new maps.Circle({
        map, center, radius: point.radius ?? 12, strokeColor: color, fillColor: color,
        fillOpacity: point.radius ? 0.18 : 0.9, strokeWeight: 2,
        clickable: !onPick,
      });
      overlays.push(circle);
      const boundary = circle.getBounds();
      if (boundary) bounds.union(boundary);
      else bounds.extend(center);
      if (!onPick) listeners.push(circle.addListener("click", () => {
        const label = document.createElement("span");
        label.textContent = point.label;
        info.setContent(label);
        info.setPosition(center);
        info.open({ map });
      }));
    }
    if (!bounds.isEmpty() && !fitted.current) {
      map.fitBounds(bounds, 30);
      fitted.current = true;
    }
    return () => {
      info.close();
      for (const listener of listeners) listener.remove();
      for (const overlay of overlays) overlay.setMap(null);
    };
  }, [maps, points, onPick]);

  return <div>
    <div ref={container} dir="ltr" aria-label={t("Attendance map")}
      className="relative isolate z-0 h-64 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-80" />
    {!maps && <p role="status" className="fmic-muted mt-2">{t("Loading map…")}</p>}
  </div>;
}
