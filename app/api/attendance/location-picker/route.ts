import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { leaders } from "@/src/lib/access-policy";
import { accessDb, jsonBody, problem, requireRole } from "@/src/lib/auth";
import { importCoordinates, LocationImportError, validCoordinates, type LocationResult } from "@/src/lib/location-picker";

const cache = new Map<string, { results: LocationResult[]; expires: number }>();
const searchTimeout = 6000;
const maxCacheSize = 500;
const cacheLife = 24 * 60 * 60 * 1000;
const rateDelay = 1100;

function searchEndpoint() {
  const url = new URL(process.env.ATTENDANCE_GEOCODING_URL ?? "https://nominatim.openstreetmap.org/search");
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error("Invalid geocoding configuration");
  return url;
}

async function search(query: string, language: "ar" | "en") {
  const cacheKey = language + ":" + query.toLocaleLowerCase(language);
  const stored = cache.get(cacheKey);
  if (stored && stored.expires > Date.now()) return NextResponse.json({ results: stored.results });

  // A MySQL advisory lock shares Nominatim's budget across Railway replicas.
  const db = await accessDb().getConnection();
  let locked = false;
  let requested = false;
  try {
    const [[result]] = await db.query<RowDataPacket[]>("SELECT GET_LOCK('fmic_nominatim_search', 0) acquired");
    locked = result?.acquired === 1;
    if (!locked) return problem("Location search is busy. Try again in a moment.", 429);

    const recent = cache.get(cacheKey);
    if (recent && recent.expires > Date.now()) return NextResponse.json({ results: recent.results });
    const url = searchEndpoint();
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("limit", "6");
    url.searchParams.set("viewbox", "34.4,32.2,56.0,15.8");
    url.searchParams.set("bounded", "0");
    url.searchParams.set("accept-language", language);
    requested = true;
    const response = await fetch(url, {
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(searchTimeout),
      headers: { "User-Agent": "FMIC Workforce Attendance (https://fmic.up.railway.app/attendance)", Accept: "application/json" },
    });
    if (response.status === 429) return problem("Location search is busy. Try again in a moment.", 429);
    if (!response.ok) return problem("Location search is unavailable. Try coordinates or another selection method.", 502);
    const body: unknown = await response.json();
    if (!Array.isArray(body)) return problem("Location search is unavailable. Try coordinates or another selection method.", 502);
    const results: LocationResult[] = body.slice(0, 6).flatMap(item => {
      if (typeof item?.lat !== "string" || typeof item.lon !== "string" || typeof item.display_name !== "string") return [];
      const latitude = Number(item.lat), longitude = Number(item.lon);
      return validCoordinates(latitude, longitude) ? [{ latitude, longitude, label: item.display_name.slice(0, 500) }] : [];
    });
    cache.delete(cacheKey);
    if (cache.size >= maxCacheSize) {
      const first = cache.keys().next();
      if (!first.done) cache.delete(first.value);
    }
    cache.set(cacheKey, { results, expires: Date.now() + cacheLife });
    return NextResponse.json({ results });
  } finally {
    try {
      if (locked) {
        if (requested) await new Promise(resolve => setTimeout(resolve, rateDelay));
        await db.query("SELECT RELEASE_LOCK('fmic_nominatim_search')");
      }
      db.release();
    } catch {
      db.destroy();
    }
  }
}

export async function POST(req: Request) {
  const auth = await requireRole(req, leaders);
  if (!auth.user) return auth.errorResponse;
  const body = await jsonBody(req);
  const value = typeof body?.value === "string" ? body.value.trim() : "";
  if (body?.action === "import" && value && value.length <= 2048) {
    try {
      return NextResponse.json(await importCoordinates(value));
    } catch (error) {
      return error instanceof LocationImportError ? problem(error.message, 422) :
        problem("The short link could not be resolved. Paste the full share link or coordinates.", 502);
    }
  }
  if (body?.action === "search" && value.length >= 3 && value.length <= 160) {
    try {
      return await search(value.replace(/\s+/g, " "), body.language === "ar" ? "ar" : "en");
    } catch {
      return problem("Location search is unavailable. Try coordinates or another selection method.", 502);
    }
  }
  return problem("Enter a Google Maps link or a search term of 3–160 characters.", 400);
}
