"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import { useTranslation } from "../erp/Language";

export type MapPoint = { latitude:number; longitude:number; label:string; radius?:number; event?:boolean };

export default function AttendanceMap({ points, onPick }: {
  points: MapPoint[]; onPick?: (latitude:number,longitude:number)=>void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const instance = useRef<{map:LeafletMap; layer:LayerGroup} | null>(null);
  const pick = useRef(onPick);
  const fitted = useRef(false);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState(false);
  const t=useTranslation();
  useEffect(()=>{pick.current=onPick;},[onPick]);
  useEffect(()=>{
    let alive=true;
    void import("leaflet").then(L=>{
      if(!alive||!container.current) return;
      const map=L.map(container.current,{scrollWheelZoom:false}).setView([24.7136,46.6753],11);
      const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
        // OSM requires the referring site. Send only the origin for tile requests.
        referrerPolicy: "strict-origin",
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19,
      }).addTo(map);
      tiles.on("tileerror",()=>setError(true));
      tiles.on("tileload",()=>setError(false));
      map.on("click",event=>pick.current?.(event.latlng.lat,event.latlng.wrap().lng));
      instance.current={map,layer:L.layerGroup().addTo(map)};
      setReady(true);
    }).catch(()=>{if(alive)setError(true);});
    return ()=>{alive=false;instance.current?.map.remove();instance.current=null;fitted.current=false;};
  },[]);
  useEffect(()=>{
    if(!ready) return;
    let alive=true;
    void import("leaflet").then(L=>{
      if(!alive||!instance.current) return;
      const {map,layer}=instance.current;
      layer.clearLayers();
      const bounds=L.latLngBounds([]);
      for(const point of points) {
        if(!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude)) continue;
        const center:L.LatLngTuple=[point.latitude,point.longitude];
        const color=point.event?"#1c56b0":"#087b72";
        const tooltip=document.createElement("span");
        tooltip.textContent=point.label;
        L.circleMarker(center,{radius:point.event?5:8,color,fillOpacity:.9}).bindTooltip(tooltip).addTo(layer);
        if(point.radius){
          const circle=L.circle(center,{radius:point.radius,color,fillOpacity:.14}).addTo(layer);
          bounds.extend(circle.getBounds());
        }else bounds.extend(center);
      }
      if(bounds.isValid()&&!fitted.current){map.fitBounds(bounds.pad(.15),{maxZoom:16,animate:false});fitted.current=true;}
      map.invalidateSize();
    }).catch(()=>{if(alive)setError(true);});
    return ()=>{alive=false;};
  },[points,ready]);
  return <div>
    <div ref={container} dir="ltr" className="relative isolate z-0 h-64 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 sm:h-80"
      aria-label={t("Attendance map")} />
    {error && <p role="status" className="fmic-muted mt-2">{t("Map tiles are unavailable. Location coordinates can still be entered manually.")}</p>}
    {!ready && !error && <p role="status" className="fmic-muted mt-2">{t("Loading map…")}</p>}
  </div>;
}
