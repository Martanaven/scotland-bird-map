// ebird.js — loads eBird hotspots for Scotland and caches them on the device.
// The API key is entered in Settings and stored only in this browser.

import { kv } from './store.js';

export const REGION = 'GB-SCT';
const HOTSPOT_URL = `https://api.ebird.org/v2/ref/hotspot/${REGION}?fmt=json`;
const CACHE_KEY = 'hotspots:' + REGION;
export const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function getKey() {
  try { return localStorage.getItem('ebirdKey') || ''; } catch { return ''; }
}

export function setKey(key) {
  try {
    if (key) localStorage.setItem('ebirdKey', key);
    else localStorage.removeItem('ebirdKey');
  } catch { /* storage blocked: key just won't persist */ }
}

export class EbirdError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

// { fetchedAt: ms, hotspots: [...] } or undefined
export function getCached() {
  return kv.get(CACHE_KEY).catch(() => undefined);
}

export function isStale(cached) {
  return !cached || Date.now() - cached.fetchedAt > MAX_AGE_MS;
}

function tidy(h) {
  const lat = Number(h.lat);
  const lng = Number(h.lng);
  if (!h.locId || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    id: String(h.locId),
    name: String(h.locName || 'Unnamed hotspot'),
    lat,
    lng,
    latestObsDt: h.latestObsDt || null,
    species: Number.isFinite(Number(h.numSpeciesAllTime)) ? Number(h.numSpeciesAllTime) : null,
  };
}

export async function fetchHotspots(key = getKey()) {
  if (!key) throw new EbirdError('nokey', 'Add your eBird API key in Settings to show hotspots.');
  let res;
  try {
    res = await fetch(HOTSPOT_URL, { headers: { 'X-eBirdApiToken': key } });
  } catch {
    throw new EbirdError('network', navigator.onLine === false
      ? 'You\'re offline, so eBird hotspots couldn\'t be updated.'
      : 'Couldn\'t reach eBird. Check your connection and try again.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new EbirdError('badkey', 'eBird didn\'t accept the API key. Check it in Settings.');
  }
  if (!res.ok) throw new EbirdError('http', `eBird returned an error (${res.status}). Try again later.`);

  let data;
  try { data = await res.json(); } catch { throw new EbirdError('http', 'eBird sent a response the app couldn\'t read.'); }
  if (!Array.isArray(data)) throw new EbirdError('http', 'eBird sent a response the app couldn\'t read.');

  const cached = { fetchedAt: Date.now(), hotspots: data.map(tidy).filter(Boolean) };
  await kv.set(CACHE_KEY, cached).catch(() => {});
  return cached;
}
