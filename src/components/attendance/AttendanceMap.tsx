"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import { validCoordinates } from "@/src/lib/location-picker";
import { useTranslation } from "../erp/Language";

export type MapPoint = { latitude: number; longitude: number; label: string; radius?: number; event?: boolean };
const defaultTiles = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';

export default function AttendanceMap({ points, onPick, recenter = 0, expanded = false }: {
  points: MapPoint[]; onPick?: (latitude: number, longitude: number) => void; recenter?: number; expanded?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<{ map: LeafletMap; layer: LayerGroup } | null>(null);
  const pick = useRef(onPick);
  const fitted = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const t = useTranslation();
  const markerLabel = t("Drag the selected location marker");
  const editable = Boolean(onPick);

  useEffect(() => { pick.current = onPick; }, [onPick]);

  useEffect(() => {
    let alive = true;
    let observer: ResizeObserver | undefined;
    void import("leaflet").then(L => {
      if (!alive || !container.current) return;
      const map = L.map(container.current, { scrollWheelZoom: false }).setView([24.7136, 46.6753], 11);
      const providerCredit = document.createElement("span");
      providerCredit.textContent = process.env.NEXT_PUBLIC_ATTENDANCE_TILE_CREDIT ?? "";
      const tiles = L.tileLayer(process.env.NEXT_PUBLIC_ATTENDANCE_TILE_URL || defaultTiles, {
        referrerPolicy: "strict-origin",
        attribution: [attribution, providerCredit.innerHTML].filter(Boolean).join(" · "),
        maxZoom: 19,
      }).addTo(map);
      tiles.on("tileerror", () => setError(true));
      tiles.on("tileload", () => setError(false));
      map.on("click", event => pick.current?.(event.latlng.lat, event.latlng.wrap().lng));
      instance.current = { map, layer: L.layerGroup().addTo(map) };
      observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
      observer.observe(container.current);
      setReady(true);
    }).catch(() => { if (alive) setError(true); });
    return () => {
      alive = false;
      observer?.disconnect();
      instance.current?.map.remove();
      instance.current = null;
      fitted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    let timer: number | undefined;
    void import("leaflet").then(L => {
      if (!alive || !instance.current) return;
      const { map, layer } = instance.current;
      layer.clearLayers();
      const bounds = L.latLngBounds([]);
      for (const point of points) {
        if (!validCoordinates(point.latitude, point.longitude)) continue;
        const center: L.LatLngTuple = [point.latitude, point.longitude];
        const color = point.event ? "#1c56b0" : "#087b72";
        const tooltip = document.createElement("span");
        tooltip.textContent = point.label;
        if (editable) {
          const marker = L.marker(center, {
            draggable: true,
            title: markerLabel,
            icon: L.divIcon({
              className: "fmic-location-marker",
              html: '<span style="display:block;width:26px;height:26px;border:3px solid white;border-radius:50%;background:#087b72;box-shadow:0 2px 9px #10253d9c"></span>',
              iconSize: [26, 26], iconAnchor: [13, 13],
            }),
          }).bindTooltip(tooltip).addTo(layer);
          marker.on("dragend", () => {
            const position = marker.getLatLng().wrap();
            pick.current?.(position.lat, position.lng);
          });
        } else {
          L.circleMarker(center, { radius: point.event ? 5 : 8, color, fillOpacity: 0.9 }).bindTooltip(tooltip).addTo(layer);
        }
        if (point.radius && Number.isFinite(point.radius) && point.radius > 0) {
          const circle = L.circle(center, { radius: point.radius, color, weight: 3, fillOpacity: 0.18, interactive: false }).addTo(layer);
          bounds.extend(circle.getBounds());
        } else bounds.extend(center);
      }

      if (bounds.isValid() && (editable || !fitted.current)) {
        timer = window.setTimeout(() => {
          const motion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          map.fitBounds(bounds, { padding: [28, 28], maxZoom: editable ? 18 : 16, animate: motion && fitted.current });
          fitted.current = true;
        }, editable ? 100 : 0);
      } else if (editable && recenter && !bounds.isValid()) {
        map.setView([24.7136, 46.6753], 11);
      }
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; window.clearTimeout(timer); };
  }, [points, ready, editable, markerLabel, recenter]);

  return <div>
    <div ref={container} dir="ltr"
      className={`relative isolate z-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${expanded ? "h-[65dvh]" : "h-64 sm:h-80"}`}
      aria-label={t("Attendance map")} />
    {error && <p role="status" className="fmic-muted mt-2">{t("Map tiles are unavailable. Location coordinates can still be entered manually.")}</p>}
    {!ready && !error && <p role="status" className="fmic-muted mt-2">{t("Loading map…")}</p>}
  </div>;
}
