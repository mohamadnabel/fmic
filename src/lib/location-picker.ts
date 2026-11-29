export interface Coordinates { latitude: number; longitude: number }
export interface LocationResult extends Coordinates { label: string }
export const radiusPresets = [50, 100, 150, 200, 300, 500];

export function validCoordinates(latitude: number, longitude: number) {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

const numberPattern = "[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const pairPattern = new RegExp(`^\\s*(${numberPattern})\\s*[,،]\\s*(${numberPattern})\\s*$`);
const placePattern = new RegExp(`!3d(${numberPattern})!4d(${numberPattern})(?=!|/|$)`, "g");
const shortHost = "maps.app.goo.gl";
const mapsHosts = new Set([
  "google.com", "www.google.com", "maps.google.com", "google.com.sa", "www.google.com.sa", "maps.google.com.sa",
]);

function pair(match: RegExpMatchArray | null): Coordinates | null {
  if (!match) return null;
  const latitude = Number(match[1]), longitude = Number(match[2]);
  return validCoordinates(latitude, longitude) ? { latitude, longitude } : null;
}

function coordinatePair(value: string) {
  return pair(value.match(pairPattern));
}

function mapsUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
      (!mapsHosts.has(url.hostname) && url.hostname !== shortHost)) return null;
    return url;
  } catch {
    return null;
  }
}

function selectedCoordinates(url: URL): Coordinates | null {
  if (!mapsHosts.has(url.hostname)) return null;
  if (!/^\/maps(?:\/|$)/.test(url.pathname) && !(url.hostname.startsWith("maps.") && url.pathname === "/")) return null;

  // !3d / !4d identifies the selected place. The @ segment is only the camera center.
  try {
    const path = decodeURIComponent(url.pathname);
    const candidates = [...new Set([...path.matchAll(placePattern)].map(match => `${match[1]},${match[2]}`))];
    if (candidates.length === 1) return coordinatePair(candidates[0]);
    if (candidates.length > 1) return null;
    const place = path.match(/^\/maps\/place\/([^/]+)/)?.[1];
    if (place) {
      const coordinates = coordinatePair(place.replaceAll("+", " "));
      if (coordinates) return coordinates;
    }
  } catch {
    return null;
  }

  for (const key of ["query", "q"]) {
    const value = url.searchParams.get(key);
    if (value) {
      const coordinates = coordinatePair(value.replace(/^loc:/, ""));
      if (coordinates) return coordinates;
    }
  }
  return null;
}

export class LocationImportError extends Error {}
const invalidLink = "Paste a Google Maps share link or a latitude and longitude pair.";
const missingPin = "This link does not identify one selected pin. Open the pin and use Share, or copy its coordinates.";

export async function importCoordinates(value: string, fetchRedirect: typeof fetch = fetch): Promise<Coordinates> {
  const direct = coordinatePair(value);
  if (direct) return direct;
  let url = mapsUrl(value);
  if (!url) throw new LocationImportError(invalidLink);

  const timeout = AbortSignal.timeout(5000);
  // Only canonical Google short-link paths can make a network request. Long links are parsed locally.
  for (let redirects = 0; url.hostname === shortHost; redirects++) {
    if (redirects >= 4 || !/^\/[a-z0-9_-]{3,120}\/?$/i.test(url.pathname)) {
      throw new LocationImportError("The short link could not be resolved safely. Paste the full share link or coordinates.");
    }
    const canonical = new URL(url.pathname, "https://maps.app.goo.gl");
    const response = await fetchRedirect(canonical, { method: "GET", redirect: "manual", cache: "no-store", signal: timeout });
    const next = response.headers.get("location");
    await response.body?.cancel();
    if (response.status < 300 || response.status >= 400 || !next) {
      throw new LocationImportError("The short link could not be resolved safely. Paste the full share link or coordinates.");
    }
    url = mapsUrl(new URL(next, canonical).href);
    if (!url) throw new LocationImportError("The short link could not be resolved safely. Paste the full share link or coordinates.");
  }

  const selected = selectedCoordinates(url);
  if (!selected) throw new LocationImportError(missingPin);
  return selected;
}
