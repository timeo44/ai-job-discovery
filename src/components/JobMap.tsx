"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Map as MlMap, Marker, NavigationControl, Popup, LngLatBounds, AttributionControl, setWorkerUrl, type GeoJSONSource } from "maplibre-gl";
import { Laptop, LocateFixed, Search } from "lucide-react";
import { scoreBand } from "@core/matching.ts";
import { useStore } from "@/lib/store";
import { BASE_PATH } from "@/lib/repo";
import type { Scored } from "@/lib/jobs";
import { PopupCard } from "./JobCard";

export interface Bounds { west: number; south: number; east: number; north: number }

const STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const CH_BOUNDS: [[number, number], [number, number]] = [[5.9, 45.8], [10.5, 47.85]];

/** Stellen desselben Orts liegen auf identischen Koordinaten (Ortszentrum) – leicht auffächern. */
function spread(items: Scored[]): { s: Scored; lng: number; lat: number }[] {
  const seen = new Map<string, number>();
  return items.filter((s) => s.job.lat !== undefined && s.job.lng !== undefined).map((s) => {
    const key = `${s.job.lat},${s.job.lng}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    if (n === 0) return { s, lng: s.job.lng!, lat: s.job.lat! };
    const angle = n * 2.4, r = 0.0016 * Math.sqrt(n);
    return { s, lng: s.job.lng! + Math.cos(angle) * r * 1.45, lat: s.job.lat! + Math.sin(angle) * r };
  });
}

function circle(center: { lat: number; lng: number }, km: number): GeoJSON.Feature<GeoJSON.Polygon> {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * 2 * Math.PI;
    pts.push([center.lng + (km / (111.32 * Math.cos((center.lat * Math.PI) / 180))) * Math.cos(a), center.lat + (km / 110.57) * Math.sin(a)]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [pts] } };
}

function useTheme(): "light" | "dark" {
  const [t, setT] = useState<"light" | "dark">("light");
  useEffect(() => {
    const read = () => setT(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return t;
}

interface Props {
  items: Scored[];
  home?: { lat: number; lng: number };
  radiusKm?: number;
  selectedId?: string;
  hoveredId?: string;
  onSelect: (id?: string) => void;
  onBounds?: (b: Bounds) => void;
  /** Ändert sich dieser Schlüssel, wird der Ausschnitt an die Treffer angepasst. */
  fitKey?: string;
  remoteCount?: number;
  onRemoteClick?: () => void;
  remoteActive?: boolean;
}

export default function JobMap({ items, home, radiusKm, selectedId, hoveredId, onSelect, onBounds, fitKey, remoteCount = 0, onRemoteClick, remoteActive }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef(new Map<string, Marker>());
  const homeMarker = useRef<Marker | null>(null);
  const popup = useRef<Popup | null>(null);
  const popupNode = useRef<HTMLDivElement | null>(null);
  const [popupJob, setPopupJob] = useState<Scored | undefined>();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [place, setPlace] = useState("");
  const [geoBusy, setGeoBusy] = useState(false);
  const theme = useTheme();
  const toast = useStore((s) => s.toast);
  const points = useMemo(() => spread(items), [items]);
  const latest = useRef({ points, selectedId, hoveredId, onSelect, onBounds });
  latest.current = { points, selectedId, hoveredId, onSelect, onBounds };

  const draw = useCallback(() => {
    const m = map.current;
    if (!m) return;
    const { points, selectedId, hoveredId } = latest.current;
    const b = m.getBounds();
    const visible = points.filter((p) => b.contains([p.lng, p.lat]));
    // Gruppierung: Punkte, die näher als 40 px beieinander liegen, werden zusammengefasst.
    const clusters: { x: number; y: number; members: typeof points }[] = [];
    const canCluster = m.getZoom() < 14.5;
    for (const p of visible) {
      const { x, y } = m.project([p.lng, p.lat]);
      const hit = canCluster && p.s.job.id !== selectedId ? clusters.find((c) => c.members[0].s.job.id !== selectedId && Math.hypot(c.x - x, c.y - y) < 40) : undefined;
      if (hit) hit.members.push(p); else clusters.push({ x, y, members: [p] });
    }
    const next = new Set<string>();
    for (const c of clusters) {
      const single = c.members.length === 1;
      const first = c.members[0];
      const key = single ? `j:${first.s.job.id}` : `c:${c.members.map((x) => x.s.job.id).sort().join(",").slice(0, 400)}`;
      next.add(key);
      let mk = markers.current.get(key);
      if (!mk) {
        const node = document.createElement("button");
        node.type = "button";
        if (single) {
          node.className = "job-marker";
          node.dataset.band = scoreBand(first.s.match.score);
          node.textContent = String(first.s.match.score);
          node.setAttribute("aria-label", `${first.s.job.title}, ${first.s.match.score} Prozent Match`);
          node.onclick = (e) => { e.stopPropagation(); latest.current.onSelect(first.s.job.id); };
          mk = new Marker({ element: node }).setLngLat([first.lng, first.lat]);
        } else {
          const n = c.members.length, size = n < 10 ? 34 : n < 50 ? 40 : 46;
          const best = Math.max(...c.members.map((x) => x.s.match.score));
          node.className = "cluster-marker";
          node.style.width = node.style.height = `${size}px`;
          node.style.borderColor = `var(--score-${scoreBand(best)})`;
          node.textContent = String(n);
          node.setAttribute("aria-label", `${n} Stellen, bester Match ${best} Prozent`);
          const bounds = c.members.reduce((bb, x) => bb.extend([x.lng, x.lat]), new LngLatBounds());
          node.onclick = (e) => { e.stopPropagation(); m.fitBounds(bounds, { padding: 90, maxZoom: 15.5, duration: 450 }); };
          const center = bounds.getCenter();
          mk = new Marker({ element: node }).setLngLat(center);
        }
        mk.addTo(m);
        markers.current.set(key, mk);
      }
      if (single) {
        const id = first.s.job.id, node = mk.getElement();
        node.dataset.selected = String(id === selectedId || id === hoveredId);
      }
    }
    for (const [key, mk] of markers.current) if (!next.has(key)) { mk.remove(); markers.current.delete(key); }
  }, []);

  // Karte initialisieren
  useEffect(() => {
    if (!el.current || map.current) return;
    let m: MlMap;
    try {
      setWorkerUrl(`${BASE_PATH}/maplibre-gl-worker.mjs`);
      m = new MlMap({ container: el.current, style: STYLE[document.documentElement.dataset.theme === "dark" ? "dark" : "light"], bounds: CH_BOUNDS, fitBoundsOptions: { padding: 20 }, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 17 });
    } catch { setFailed(true); return; }
    map.current = m;
    m.addControl(new NavigationControl({ showCompass: false }), "bottom-right");
    m.addControl(new AttributionControl({ compact: true }), "bottom-left");
    m.touchZoomRotate.disableRotation();
    const emit = () => { const b = m.getBounds(); latest.current.onBounds?.({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }); };
    m.on("load", () => { setReady(true); emit(); });
    m.on("move", draw);
    m.on("moveend", () => { draw(); emit(); });
    m.on("click", () => latest.current.onSelect(undefined));
    m.on("error", (e) => { if (!m.isStyleLoaded() && /style|fetch/i.test(String(e.error?.message))) setFailed(true); });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el.current);
    const store = markers.current;
    return () => { ro.disconnect(); store.forEach((x) => x.remove()); store.clear(); m.remove(); map.current = null; };
  }, [draw]);

  // Stil bei Theme-Wechsel
  const firstTheme = useRef(true);
  useEffect(() => {
    if (firstTheme.current) { firstTheme.current = false; return; }
    map.current?.setStyle(STYLE[theme]);
  }, [theme]);

  useEffect(() => { if (ready) draw(); }, [ready, points, selectedId, hoveredId, draw]);

  // Wohnort, Suchradius und Pendellinie
  const selected = useMemo(() => points.find((p) => p.s.job.id === selectedId), [points, selectedId]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const apply = () => {
      const data: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
      if (home && radiusKm) data.features.push(circle(home, radiusKm));
      if (home && selected) data.features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[home.lng, home.lat], [selected.lng, selected.lat]] } });
      const src = m.getSource("overlay") as GeoJSONSource | undefined;
      if (src) src.setData(data);
      else {
        const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#1f4fd8";
        m.addSource("overlay", { type: "geojson", data });
        m.addLayer({ id: "radius-fill", type: "fill", source: "overlay", filter: ["==", "$type", "Polygon"], paint: { "fill-color": accent, "fill-opacity": 0.06 } });
        m.addLayer({ id: "radius-line", type: "line", source: "overlay", filter: ["==", "$type", "Polygon"], paint: { "line-color": accent, "line-width": 1.5, "line-dasharray": [3, 2] } });
        m.addLayer({ id: "commute-line", type: "line", source: "overlay", filter: ["==", "$type", "LineString"], paint: { "line-color": accent, "line-width": 2, "line-dasharray": [1, 1.5] } });
      }
    };
    if (m.isStyleLoaded()) apply(); else m.once("idle", apply);
    m.on("style.load", apply);
    homeMarker.current?.remove();
    if (home) {
      const node = document.createElement("div");
      node.className = "home-marker"; node.title = "Dein Wohnort";
      homeMarker.current = new Marker({ element: node }).setLngLat([home.lng, home.lat]).addTo(m);
    }
    return () => { m.off("style.load", apply); };
  }, [ready, home, radiusKm, selected, theme]);

  // Ausschnitt an Suchregion anpassen
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !fitKey) return;
    const pts = latest.current.points;
    if (!pts.length) return;
    const b = pts.reduce((bb, p) => bb.extend([p.lng, p.lat]), new LngLatBounds());
    if (home) b.extend([home.lng, home.lat]);
    m.fitBounds(b, { padding: 60, maxZoom: 12, duration: 500 });
  }, [fitKey, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auswahl: Popup öffnen und Marker in den Ausschnitt holen
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    popup.current?.remove(); popup.current = null;
    if (!selected) { setPopupJob(undefined); return; }
    if (!m.getBounds().contains([selected.lng, selected.lat])) m.easeTo({ center: [selected.lng, selected.lat], duration: 450 });
    popupNode.current = document.createElement("div");
    setPopupJob(selected.s);
    const p = new Popup({ offset: 18, closeButton: true, maxWidth: "none", closeOnClick: false }).setLngLat([selected.lng, selected.lat]).setDOMContent(popupNode.current).addTo(m);
    p.on("close", () => { if (latest.current.selectedId === selected.s.job.id) latest.current.onSelect(undefined); });
    popup.current = p;
  }, [selected, ready]);

  const searchPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!place.trim()) return;
    setGeoBusy(true);
    try {
      // Öffentlicher Geokodierdienst von OpenStreetMap (Nominatim). Es wird nur der Suchbegriff übertragen.
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ch,li&q=${encodeURIComponent(place)}`);
      const hit = (await res.json())[0];
      if (!hit) { toast(`«${place}» wurde nicht gefunden.`); return; }
      const [s, n, w, ea] = hit.boundingbox.map(Number);
      map.current?.fitBounds([[w, s], [ea, n]], { padding: 40, maxZoom: 13, duration: 600 });
    } catch { toast("Ortssuche ist momentan nicht erreichbar.", "error"); } finally { setGeoBusy(false); }
  };

  const locate = () => {
    if (!navigator.geolocation) { toast("Dein Browser unterstützt keine Standortfreigabe."); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => map.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 11.5 }),
      () => toast("Standort konnte nicht ermittelt werden (Freigabe verweigert?)."),
      { timeout: 8000 },
    );
  };

  return (
    <div className="relative h-full w-full bg-surface-2">
      <div className="absolute inset-0"><div ref={el} className="h-full w-full" /></div>
      {!ready && !failed && <div className="skeleton absolute inset-0 !rounded-none" aria-label="Karte lädt" />}
      {failed && <div className="absolute inset-0 grid place-items-center p-6 text-center text-[13px] text-muted">Die Kartenkacheln konnten nicht geladen werden. Die Jobliste funktioniert weiterhin.</div>}
      <div className="absolute left-3 top-3 right-3 lg:right-56 flex flex-wrap items-start gap-2 pointer-events-none">
        <form onSubmit={searchPlace} className="pointer-events-auto flex h-9 items-center rounded-ctl border border-border bg-surface shadow-float">
          <Search size={14} className="ml-2.5 text-faint" />
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Ort auf der Karte suchen" aria-label="Ort auf der Karte suchen" className="h-full w-36 xl:w-44 bg-transparent px-2 text-[13px] outline-none placeholder:text-faint" disabled={geoBusy} />
        </form>
        <button type="button" onClick={locate} className="btn btn-icon !h-9 !w-9 pointer-events-auto shadow-float" aria-label="Meinen Standort anzeigen" title="Meinen Standort anzeigen"><LocateFixed size={15} /></button>
        {remoteCount > 0 && (
          <button type="button" onClick={onRemoteClick} aria-pressed={remoteActive} className={`btn !h-9 pointer-events-auto shadow-float ${remoteActive ? "!bg-accent-soft !text-accent !border-transparent" : ""}`} title="Remote-Stellen haben keinen Ort auf der Karte">
            <Laptop size={14} /> <span className="num">{remoteCount}</span> Remote
          </button>
        )}
      </div>
      <div className="absolute right-3 top-3 hidden lg:flex items-center gap-2.5 rounded-ctl border border-border bg-surface px-2.5 py-1.5 text-[11px] text-muted shadow-float">
        {[["top", "90+"], ["high", "80"], ["mid", "65"], ["low", "50"], ["none", "<50"]].map(([band, label]) => (
          <span key={band} className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--score-${band})` }} /><span className="num">{label}</span></span>
        ))}
      </div>
      {popupJob && popupNode.current && createPortal(<PopupCard scored={popupJob} />, popupNode.current)}
    </div>
  );
}
