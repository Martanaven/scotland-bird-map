// app.js — Scotland Bird Map
import * as spots from './store.js';
import * as ebird from './ebird.js';
import { getPhotos, wikiUrl } from './photos.js';
import * as inat from './inat.js';
import * as gbif from './gbif.js';
import * as nbn from './nbn.js';
import * as areas from './area.js';
import { BirdIndex } from './birdsearch.js';
import { photoStripHtml, loadPhotoStrip, openViewer } from './sitephotos.js';
import { getBirdInfo, GROUPS as ID_GROUPS } from './birdinfo.js';

const APP_VERSION = '1.0.0';
const SCOTLAND_CENTER = [57.0, -4.2];
const SCOTLAND_ZOOM = 7;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SEASONS = [
  { name: 'Spring', months: [3, 4, 5] },
  { name: 'Summer', months: [6, 7, 8] },
  { name: 'Autumn', months: [9, 10, 11] },
  { name: 'Winter', months: [12, 1, 2] },
];
const LIGHT_LABEL = { morning: 'Morning', evening: 'Evening', both: 'Morning & evening', any: 'Any time' };
const RATING_COLOURS = { 0: '#80868b', 1: '#9aa0a6', 2: '#f9ab00', 3: '#fa7b17', 4: '#ea4335', 5: '#a142f4' };
const RATING_TEXT = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Outstanding' };

const $ = (sel) => document.querySelector(sel);
const isPhone = () => window.matchMedia('(max-width: 720px)').matches;

// ---------- small helpers ----------
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage blocked */ }
  return undefined;
}

function timeAgo(ms) {
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function formatDate(s) {
  const d = new Date(String(s).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? String(s) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// "Apr–Jun, Oct" style summary; handles wrap-around (Nov–Feb).
function monthsSummary(months) {
  if (!months?.length) return '';
  if (months.length === 12) return 'All year';
  const set = new Set(months);
  const runs = [];
  let start = null;
  // start scanning after a gap so runs that wrap the year stay together
  let offset = 1;
  while (set.has(offset) && offset <= 12) offset++;
  for (let i = 0; i < 12; i++) {
    const m = ((offset - 1 + i) % 12) + 1;
    if (set.has(m) && start === null) start = m;
    const next = (m % 12) + 1;
    if (set.has(m) && !set.has(next)) { runs.push([start, m]); start = null; }
  }
  return runs.map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]}–${MONTHS[b - 1]}`)).join(', ');
}

const starsHtml = (n) => (n ? `<span class="stars" aria-label="${n} out of 5">${'★'.repeat(n)}<span class="off">${'★'.repeat(5 - n)}</span></span>` : '<span class="muted">Not rated</span>');
const directionsUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
const fmtCoords = (lat, lng) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

const ICON = {
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  bird: '<svg viewBox="0 0 24 24"><path d="M3 13c3-4 6-4 9 0 3-4 6-4 9 0"/><path d="M8 17c1.5-1.5 2.5-1.5 4 0 1.5-1.5 2.5-1.5 4 0"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  hide: '<svg viewBox="0 0 24 24"><path d="M3 11l9-6 9 6v9H3z"/><path d="M8 14h8"/></svg>',
  car: '<svg viewBox="0 0 24 24"><path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3z"/><circle cx="7.5" cy="16" r="1"/><circle cx="16.5" cy="16" r="1"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  dir: '<svg viewBox="0 0 24 24"><path d="M12 2l10 10-10 10L2 12z"/><path d="M9 13v-2h5l-2-2m2 2l-2 2"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>',
};

// ---------- toast ----------
let toastTimer;
function toast(message, action) {
  const el = $('#toast');
  $('#toast-text').textContent = message;
  const btn = $('#toast-action');
  if (action) {
    btn.textContent = action.label;
    btn.hidden = false;
    btn.onclick = () => { el.hidden = true; action.run(); };
  } else {
    btn.hidden = true;
    btn.onclick = null;
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, action ? 7000 : 4000);
}

// ---------- map ----------
const map = L.map('map', {
  zoomControl: false,
  center: SCOTLAND_CENTER,
  zoom: SCOTLAND_ZOOM,
  minZoom: 5,
  maxBounds: L.latLngBounds([52.5, -14], [62.5, 3.5]),
  maxBoundsViscosity: 0.7,
  tapHold: true,
});
map.attributionControl.setPrefix(false);

const BASEMAPS = {
  map: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    className: 'osm-tiles', // darkened by CSS in dark mode
    crossOrigin: '',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  }),
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    maxNativeZoom: 18,
    crossOrigin: '',
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community',
  }),
};
const THUMBS = {
  map: 'https://tile.openstreetmap.org/7/62/39.png',
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/7/39/62',
};
let basemap = store('basemap') === 'satellite' ? 'satellite' : 'map';
function setBasemap(name) {
  Object.values(BASEMAPS).forEach((l) => map.removeLayer(l));
  BASEMAPS[name].addTo(map);
  basemap = name;
  store('basemap', name);
  const other = name === 'map' ? 'satellite' : 'map';
  $('#basemap-label').textContent = other === 'map' ? 'Map' : 'Satellite';
  $('#basemap-thumb').style.backgroundImage = `url("${THUMBS[other]}")`;
  $('#basemap-btn').setAttribute('aria-label', `Switch to ${other === 'map' ? 'map' : 'satellite'} view`);
}
setBasemap(basemap);
$('#basemap-btn').addEventListener('click', () => setBasemap(basemap === 'map' ? 'satellite' : 'map'));
$('#zoom-in').addEventListener('click', () => map.zoomIn());
$('#zoom-out').addEventListener('click', () => map.zoomOut());

// ---------- state ----------
let hotspots = [];             // from eBird cache
const hotspotMarkers = new Map();
let mySpots = [];
const spotMarkers = new Map();
let selected = null;           // { type: 'hotspot'|'spot', id }
let listMode = false;          // panel is showing the list of what's in view
let birdView = null;           // { bird, back } while browsing one bird's sightings
let birdIndex = null;          // forgiving bird-name search
const sightingsLayer = L.layerGroup();
let draftMarker = null;
let placeMarker = null;

// ---------- layers ----------
const hotspotLayer = L.markerClusterGroup({
  chunkedLoading: true,
  showCoverageOnHover: false,
  maxClusterRadius: 56,
  disableClusteringAtZoom: 10,
  spiderfyOnMaxZoom: false,
  iconCreateFunction(cluster) {
    const n = cluster.getChildCount();
    const size = n < 10 ? 30 : n < 100 ? 36 : n < 1000 ? 44 : 52;
    return L.divIcon({ html: `<div class="hs-cluster" style="width:${size}px;height:${size}px">${n}</div>`, className: '', iconSize: [size, size] });
  },
});
const spotLayer = L.layerGroup();

// Rightmove-style label pins: each hotspot shows its species count.
// Viewed hotspots fade, reviewed ones turn gold with your star rating.
const viewed = new Set(store('viewed') || []);
function markViewed(id) {
  if (viewed.has(id)) return;
  viewed.add(id);
  store('viewed', [...viewed].slice(-5000));
}
const reviewFor = (hotspotId) => mySpots.find((s) => s.ebirdLocId === hotspotId) || null;

function hotspotIcon(h, state = '') {
  const review = reviewFor(h.id);
  const cls = ['pill', review ? 'reviewed' : '', viewed.has(h.id) ? 'viewed' : '', state].filter(Boolean).join(' ');
  const label = review
    ? `<b>★${review.rating || '–'}</b>${h.species ?? '?'}`
    : `${h.species ?? '?'}<small> sp</small>`;
  return L.divIcon({ className: 'pill-anchor', iconSize: [0, 0], html: `<div class="${cls}">${label}</div>` });
}

function pinIcon(rating, extraClass = '') {
  const colour = extraClass.includes('draft') ? '#1a73e8' : RATING_COLOURS[rating || 0];
  return L.divIcon({
    className: `spot-pin ${extraClass}`,
    iconSize: [32, 42],
    iconAnchor: [16, 42],
    html: `<svg viewBox="0 0 32 42" aria-hidden="true"><path fill="${colour}" d="M16 41C16 41 2 25.5 2 15.5a14 14 0 0 1 28 0C30 25.5 16 41 16 41z" stroke="#fff" stroke-width="1.5"/>`
      + '<g fill="#fff"><rect x="8.5" y="11" width="15" height="10" rx="2"/><rect x="12.5" y="8.5" width="7" height="3.5" rx="1"/></g>'
      + `<circle cx="16" cy="16" r="3.2" fill="${colour}"/><circle cx="16" cy="16" r="1.6" fill="#fff"/></svg>`,
  });
}

const layerState = { ebird: store('layer:ebird') !== false, spots: store('layer:spots') !== false };
function setLayer(name, on) {
  layerState[name] = on;
  store('layer:' + name, on);
  const layer = name === 'ebird' ? hotspotLayer : spotLayer;
  if (on) layer.addTo(map); else map.removeLayer(layer);
  $(`#chip-${name}`).setAttribute('aria-pressed', String(on));
  if (name === 'ebird' && typeof renderSpots === 'function' && mySpots) renderSpots();
  if (listMode) renderList();
}
setLayer('ebird', layerState.ebird);
setLayer('spots', layerState.spots);
$('#chip-ebird').addEventListener('click', () => setLayer('ebird', !layerState.ebird));
$('#chip-spots').addEventListener('click', () => setLayer('spots', !layerState.spots));


// ---------- filters ----------
const filters = Object.assign({ rating: 0, month: 0, light: '', hide: '' }, store('filters') || {});
const fMonth = $('#f-month');
MONTHS_LONG.forEach((m, i) => fMonth.insertAdjacentHTML('beforeend', `<option value="${i + 1}">${m}</option>`));

function syncFilterUi() {
  $('#f-rating').value = String(filters.rating);
  $('#f-month').value = String(filters.month);
  $('#f-light').value = filters.light;
  $('#f-hide').value = filters.hide;
  const n = (filters.rating ? 1 : 0) + (filters.month ? 1 : 0) + (filters.light ? 1 : 0) + (filters.hide ? 1 : 0);
  $('#filters-label').textContent = n ? `Filters · ${n}` : 'Filters';
  $('#chip-filters').classList.toggle('active', n > 0);
}
function passesFilters(s) {
  if (filters.rating && (s.rating || 0) < filters.rating) return false;
  if (filters.month && s.months.length && !s.months.includes(filters.month)) return false;
  if (filters.month && !s.months.length) return false;
  if (filters.light && !(s.light === filters.light || s.light === 'both' || s.light === 'any')) return false;
  if (filters.hide === 'yes' && !s.hide) return false;
  if (filters.hide === 'no' && s.hide) return false;
  return true;
}
['rating', 'month', 'light', 'hide'].forEach((k) => {
  $(`#f-${k}`).addEventListener('change', (e) => {
    filters[k] = k === 'rating' || k === 'month' ? Number(e.target.value) : e.target.value;
    store('filters', filters);
    syncFilterUi();
    renderSpots();
  });
});
$('#filters-reset').addEventListener('click', () => {
  Object.assign(filters, { rating: 0, month: 0, light: '', hide: '' });
  store('filters', filters);
  syncFilterUi();
  renderSpots();
});
$('#chip-filters').addEventListener('click', (e) => {
  e.stopPropagation();
  const open = $('#filters').hidden;
  $('#filters').hidden = !open;
  $('#chip-filters').setAttribute('aria-expanded', String(open));
});
document.addEventListener('click', (e) => {
  if (!$('#filters').hidden && !e.target.closest('#filters, #chip-filters')) {
    $('#filters').hidden = true;
    $('#chip-filters').setAttribute('aria-expanded', 'false');
  }
});
syncFilterUi();

// ---------- rendering ----------
function renderHotspots() {
  hotspotLayer.clearLayers();
  hotspotMarkers.clear();
  const markers = hotspots.map((h) => {
    const isSel = selected?.type === 'hotspot' && selected.id === h.id;
    const review = reviewFor(h.id);
    const m = L.marker([h.lat, h.lng], {
      icon: hotspotIcon(h, isSel ? 'selected' : ''),
      title: h.name,
      keyboard: false,
      riseOnHover: true,
      zIndexOffset: review ? 500 : 0,
    });
    m.on('click', () => showHotspot(h.id, { back: currentBack() }));
    hotspotMarkers.set(h.id, m);
    return m;
  });
  hotspotLayer.addLayers(markers);
}

function refreshHotspotIcon(id) {
  const h = hotspots.find((x) => x.id === id);
  const m = hotspotMarkers.get(id);
  if (!h || !m) return;
  m.setIcon(hotspotIcon(h, selected?.type === 'hotspot' && selected.id === id ? 'selected' : ''));
}

function highlightHotspot(id, on) {
  hotspotMarkers.get(id)?.getElement()?.querySelector('.pill')?.classList.toggle('hover', on);
}

function renderSpots() {
  spotLayer.clearLayers();
  spotMarkers.clear();
  const hotspotIds = new Set(hotspots.map((h) => h.id));
  for (const s of mySpots) {
    if (!passesFilters(s)) continue;
    if (layerState.ebird && s.ebirdLocId && hotspotIds.has(s.ebirdLocId)) continue; // shown as a gold pill
    const isSel = selected?.type === 'spot' && selected.id === s.id;
    const m = L.marker([s.lat, s.lng], { icon: pinIcon(s.rating, isSel ? 'selected' : ''), title: s.name, riseOnHover: true, zIndexOffset: 1000 });
    m.on('click', () => showSpot(s.id, { back: currentBack() }));
    spotMarkers.set(s.id, m);
    spotLayer.addLayer(m);
  }
  updateSpotsStatus();
}

async function reloadSpots() {
  try {
    mySpots = (await spots.list()).sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    console.error(err);
    toast('Couldn\'t open the on-device database. Spots can\'t be saved in this browser mode.');
    mySpots = [];
  }
  renderSpots();
  if (hotspots.length) renderHotspots();
  if (listMode) renderList();
}

function updateSpotsStatus() {
  const n = mySpots.length;
  $('#spots-status').textContent = n ? `${n} spot${n === 1 ? '' : 's'} saved on this device.` : 'No spots yet. Use "Add spot" or right-click / long-press the map.';
}

function setSelected(next) {
  // un-highlight previous
  const prevHotspot = selected?.type === 'hotspot' ? selected.id : null;
  if (selected?.type === 'spot') {
    const prev = mySpots.find((s) => s.id === selected.id);
    if (prev) spotMarkers.get(prev.id)?.setIcon(pinIcon(prev.rating));
  }
  selected = next;
  if (prevHotspot) refreshHotspotIcon(prevHotspot);
  if (next?.type === 'hotspot') { markViewed(next.id); refreshHotspotIcon(next.id); }
  if (next?.type === 'spot') {
    const s = mySpots.find((x) => x.id === next.id);
    if (s) spotMarkers.get(s.id)?.setIcon(pinIcon(s.rating, 'selected'));
  }
}

// ---------- panel ----------
const panel = $('#panel');
const panelBody = $('#panel-body');
let onPanelClose = null;

function openPanel(html, { full = false, list = false } = {}) {
  if (onPanelClose) { const fn = onPanelClose; onPanelClose = null; fn(); }
  listMode = list;
  $('#chip-list').setAttribute('aria-pressed', String(list));
  panelBody.innerHTML = `<div class="panel-bar"><button type="button" class="icon-btn" data-close aria-label="Close">
    <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>${html}`;
  panelBody.querySelector('[data-close]').addEventListener('click', closePanel);
  panelBody.scrollTop = 0;
  panel.classList.add('open');
  panel.classList.toggle('full', full);
  panel.style.removeProperty('--sheet-offset');
  panel.setAttribute('aria-hidden', 'false');
  document.body.classList.add('panel-open');
}
function closePanel() {
  clearBirdView();
  clearAreaView();
  listMode = false;
  $('#chip-list').setAttribute('aria-pressed', 'false');
  panel.classList.remove('open', 'full');
  panel.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('panel-open');
  setSelected(null);
  removeDraft();
  if (onPanelClose) { const fn = onPanelClose; onPanelClose = null; fn(); }
}

// Bring a point into view, keeping clear of the panel / sheet.
function focusOn(lat, lng, minZoom = 12) {
  const zoom = Math.max(map.getZoom(), minZoom);
  if (isPhone()) {
    const pt = map.project([lat, lng], zoom).add([0, window.innerHeight * 0.22]);
    map.flyTo(map.unproject(pt, zoom), zoom, { duration: 0.6 });
  } else {
    const pt = map.project([lat, lng], zoom).subtract([204, 0]);
    map.flyTo(map.unproject(pt, zoom), zoom, { duration: 0.6 });
  }
}

// Bottom-sheet dragging (phones)
(() => {
  const handle = $('#sheet-handle');
  let startY = 0; let startOffset = 0; let moved = false;
  handle.addEventListener('pointerdown', (e) => {
    if (!isPhone()) return;
    handle.setPointerCapture(e.pointerId);
    startY = e.clientY;
    const h = panel.getBoundingClientRect().height;
    startOffset = panel.classList.contains('full') ? 0 : h * 0.45;
    moved = false;
    panel.classList.add('dragging');
  });
  handle.addEventListener('pointermove', (e) => {
    if (!panel.classList.contains('dragging')) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) > 4) moved = true;
    panel.style.setProperty('--sheet-offset', `${Math.max(0, startOffset + dy)}px`);
    panel.classList.remove('full');
  });
  const end = (e) => {
    if (!panel.classList.contains('dragging')) return;
    panel.classList.remove('dragging');
    const h = panel.getBoundingClientRect().height;
    const offset = moved ? startOffset + (e.clientY - startY) : (startOffset === 0 ? h * 0.45 : 0);
    panel.style.removeProperty('--sheet-offset');
    if (offset > h * 0.7) closePanel();
    else if (offset < h * 0.25) panel.classList.add('full');
    else panel.classList.remove('full');
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
})();

// ---------- shared detail blocks ----------
function reviewDetailsHtml(s) {
  const monthStrip = `<div class="month-strip">${MONTHS.map((m, i) => `<span class="${s.months.includes(i + 1) ? 'on' : ''}">${m[0]}</span>`).join('')}</div>`;
  return `
      <li>${ICON.bird}<div style="flex:1"><span class="label">Species to photograph</span>${s.species.length ? `<div class="tags">${s.species.map((x) => `<span class="tag">${escapeHtml(x)}</span>`).join('')}</div>` : '<span class="value muted">None listed</span>'}</div></li>
      <li>${ICON.cal}<div style="flex:1"><span class="label">Best time</span><span class="value">${s.months.length ? escapeHtml(monthsSummary(s.months)) : '<span class="muted">Not set</span>'}</span>${s.months.length ? monthStrip : ''}</div></li>
      <li>${ICON.sun}<div><span class="label">Best light</span><span class="value">${LIGHT_LABEL[s.light]}</span></div></li>
      <li>${ICON.hide}<div><span class="label">Hide</span><span class="value">${s.hide ? 'Yes' : 'No'}</span></div></li>
      <li>${ICON.car}<div><span class="label">Access & parking</span><span class="value">${s.access ? escapeHtml(s.access) : '<span class="muted">No notes</span>'}</span></div></li>`;
}
// "Back" link: to the list, or to a bird's sightings.
const LIST_BACK = { label: 'Back to list', run: () => openList() };
function resolveBack(opts) {
  if (opts.back) return opts.back;
  if (opts.fromList) return LIST_BACK;
  return null;
}
const backLinkHtml = (back) => (back ? `<button type="button" class="link-btn back-link" data-act="back">‹ ${escapeHtml(back.label)}</button>` : '');
function bindBack(back) {
  if (back) panelBody.querySelector('[data-act="back"]')?.addEventListener('click', back.run);
}
// Where a click on a map pin should offer to go "back" to.
const currentBack = () => (listMode ? LIST_BACK : birdView ? birdView.back : areaView ? areaView.back : null);

const SRC_LABEL = { ebird: 'eBird', inat: 'iNaturalist', nbn: 'NBN' };
const srcBadge = (src) => `<span class="src src-${src}">${SRC_LABEL[src]}</span>`;
const toTime = (d) => { const t = Date.parse(String(d || '').replace(' ', 'T')); return Number.isNaN(t) ? 0 : t; };
const shortDate = (d) => (d ? formatDate(d).replace(/ \d{4}$/, '') : '');

// ---------- hotspot view (with your review) ----------
function showHotspot(id, opts = {}) {
  const h = hotspots.find((x) => x.id === id);
  if (!h) return;
  const back = resolveBack(opts);
  const review = reviewFor(h.id);
  openPanel(`
    ${backLinkHtml(back)}
    <h1>${escapeHtml(h.name)}</h1>
    <div class="kicker">eBird hotspot · ${h.species ?? '?'} species recorded</div>
    ${photoStripHtml()}
    <div class="panel-actions">
      ${review
        ? `<button type="button" class="btn" data-act="edit">${ICON.edit}Edit review</button>`
        : `<button type="button" class="btn primary" data-act="save">${ICON.star}Review this spot</button>`}
      <a class="btn${review ? ' primary' : ''}" href="${directionsUrl(h.lat, h.lng)}" target="_blank" rel="noopener">${ICON.dir}Directions</a>
      <a class="btn" href="https://ebird.org/hotspot/${encodeURIComponent(h.id)}" target="_blank" rel="noopener">${ICON.ext}eBird</a>
    </div>
    ${review ? `
    <section class="review-card">
      <div class="review-head"><strong>Your review</strong>${starsHtml(review.rating)}${review.rating ? ` <span class="muted">${RATING_TEXT[review.rating]}</span>` : ''}</div>
      <ul class="info-list">${reviewDetailsHtml(review)}</ul>
      <div class="review-foot"><span class="small muted">Reviewed ${escapeHtml(formatDate(review.updatedAt))}</span>
        <button type="button" class="link-btn danger-link" data-act="delete">Delete review</button></div>
    </section>` : ''}
    <section class="birds" id="birds">
      <h2>Birds here</h2>
      <div class="bird-tabs" role="tablist">
        <button type="button" role="tab" data-tab="recent" aria-selected="${birdTab === 'recent'}">Last ${ebird.RECENT_DAYS} days</button>
        <button type="button" role="tab" data-tab="all" aria-selected="${birdTab === 'all'}">All recorded</button>
      </div>
      <input type="search" class="bird-filter" id="bird-filter" placeholder="Filter birds" aria-label="Filter birds" hidden>
      <div id="bird-list" class="bird-list"></div>
    </section>
    <ul class="info-list">
      <li>${ICON.cal}<div><span class="label">Latest eBird checklist</span><span class="value">${h.latestObsDt ? escapeHtml(formatDate(h.latestObsDt)) : 'None recorded'}</span></div></li>
      <li>${ICON.pin}<div><span class="label">Location</span><span class="value coords">${fmtCoords(h.lat, h.lng)}</span></div></li>
    </ul>`);
  setSelected({ type: 'hotspot', id });
  loadPhotoStrip(panelBody, { site: 'h:' + h.id, lat: h.lat, lng: h.lng, name: h.name, stillHere: () => selected?.type === 'hotspot' && selected.id === h.id, toast });
  loadBirds(h, { back });
  bindBack(back);
  panelBody.querySelector('[data-act="save"]')?.addEventListener('click', () => openSpotForm({ name: h.name, lat: h.lat, lng: h.lng, ebirdLocId: h.id }));
  panelBody.querySelector('[data-act="edit"]')?.addEventListener('click', () => openSpotForm(review));
  panelBody.querySelector('[data-act="delete"]')?.addEventListener('click', () => deleteSpot(review));
  if (opts.fly) focusOn(h.lat, h.lng);
}

// ---------- birds at a hotspot (eBird + iNaturalist) ----------
let birdTab = store('birdTab') === 'all' ? 'all' : 'recent';
const birdCache = new Map(); // hotspot id -> { recent, all } for quick tab switching

// Merge per-species rows from both sources, matched by scientific name.
function mergeBirds(ebirdRows, extra) {
  const bySci = new Map();
  const key = (sci, com) => (sci || com || '').toLowerCase();
  for (const r of ebirdRows) {
    bySci.set(key(r.sci, r.com), { code: r.code, com: r.com, sci: r.sci, order: r.order ?? 1e9, photo: null, sources: [{ src: 'ebird', count: r.count ?? null, n: null, date: r.date || null }] });
  }
  for (const { src, rows: srcRows } of extra) {
    for (const r of srcRows) {
      const k = key(r.sci, r.com);
      const known = birdIndex?.birds.find((b) => b.sci.toLowerCase() === (r.sci || '').toLowerCase());
      const row = bySci.get(k) || { code: known?.code || null, com: known?.com || r.com || r.sci, sci: r.sci, order: 1e9, photo: null, sources: [] };
      row.sources.push({ src, count: null, n: r.n, date: r.date || null, url: r.url || null });
      if (r.photo && !row.photo) row.photo = { ...r.photo, url: r.url };
      bySci.set(k, row);
    }
  }
  const rows = [...bySci.values()];
  rows.forEach((r) => { r.latest = Math.max(...r.sources.map((x) => toTime(x.date))); });
  return rows;
}

function groupRecent(obs) {
  const by = new Map();
  for (const o of obs) {
    const g = by.get(o.sci) || { sci: o.sci, com: o.com, n: 0, date: null, url: null, photo: null };
    g.n++;
    if (!g.date || toTime(o.date) > toTime(g.date)) { g.date = o.date; g.url = o.url; }
    if (!g.photo && o.photo) g.photo = { ...o.photo, url: o.url };
    by.set(o.sci, g);
  }
  return [...by.values()];
}

function sourceLineHtml(x, tab) {
  let detail;
  if (tab === 'area') {
    const noun = x.src === 'nbn' ? 'record' : x.src === 'inat' ? 'sighting' : '';
    const last = x.date ? `last ${escapeHtml(seenText(x.date))}` : '';
    detail = x.src === 'ebird' ? (x.date ? `last seen ${escapeHtml(seenText(x.date))}` : 'recorded at a hotspot here') : [`${x.n} ${noun}${x.n === 1 ? '' : 's'}`, last].filter(Boolean).join(' · ');
    const inner = `${srcBadge(x.src)}<span>${detail}</span>`;
    return x.url ? `<a class="src-line" href="${escapeHtml(x.url)}" target="_blank" rel="noopener">${inner}</a>` : `<span class="src-line">${inner}</span>`;
  }
  if (x.src === 'ebird') detail = tab === 'recent' ? `${x.count === null ? 'seen' : `×${x.count}`} · ${escapeHtml(shortDate(x.date))}` : '<span class="last-seen" data-last-ebird>last seen <span class="dots">…</span></span>';
  else {
    const noun = x.src === 'nbn' ? 'record' : 'sighting';
    if (tab === 'recent') detail = `${x.n} ${noun}${x.n === 1 ? '' : 's'} · ${escapeHtml(shortDate(x.date))}`;
    else detail = `${x.n} ${noun}${x.n === 1 ? '' : 's'}<span class="last-seen" data-last-${x.src}></span>`;
  }
  const inner = `${srcBadge(x.src)}<span>${detail}</span>`;
  return x.url ? `<a class="src-line" href="${escapeHtml(x.url)}" target="_blank" rel="noopener">${inner}</a>` : `<span class="src-line">${inner}</span>`;
}

function birdRowHtml(b, tab) {
  const nameHref = b.code ? `https://ebird.org/species/${encodeURIComponent(b.code)}` : `https://www.inaturalist.org/taxa/search?q=${encodeURIComponent(b.sci || b.com)}`;
  const own = b.photo; // iNaturalist photo taken here
  return `<div class="bird" data-sci="${escapeHtml(b.sci)}" data-code="${escapeHtml(b.code || '')}" data-name="${escapeHtml((b.com + ' ' + b.sci).toLowerCase())}"${own ? ' data-own-photo' : ''}>
      <a class="bird-photo${own ? ' loaded' : ''}" target="_blank" rel="noopener" ${own ? `href="${escapeHtml(own.url)}" title="${escapeHtml(own.attribution)} · iNaturalist"` : ''} aria-label="Photo of ${escapeHtml(b.com)}">${own ? `<img src="${escapeHtml(own.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">${'<span class="photo-src">iNat</span>'}` : ICON.bird}</a>
      <div class="bird-body">
        <a class="bird-text" href="${nameHref}" data-open-bird="${escapeHtml(b.sci)}" data-code="${escapeHtml(b.code || '')}" data-com="${escapeHtml(b.com)}">
          <span class="bird-name">${escapeHtml(b.com)}</span><span class="bird-sci">${escapeHtml(b.sci)}</span>
        </a>
        <div class="src-lines">${b.sources.map((x) => sourceLineHtml(x, tab)).join('')}</div>
        <div class="bird-size" data-size></div>
        <button type="button" class="id-toggle" data-id-toggle aria-expanded="false">ID notes <span aria-hidden="true">▾</span></button>
        <div class="bird-idnotes" data-idnotes hidden></div>
      </div>
    </div>`;
}

async function fillPhotos(listEl) {
  const rows = [...listEl.querySelectorAll('.bird[data-sci]:not([data-own-photo])')];
  if (!rows.length) return;
  const photos = await getPhotos(rows.map((r) => r.dataset.sci));
  for (const row of rows) {
    const p = photos[row.dataset.sci];
    const a = row.querySelector('.bird-photo');
    if (p?.title) { a.href = wikiUrl(p.title); a.title = 'Photo from Wikipedia'; }
    if (p?.thumb && !a.querySelector('img')) {
      const img = new Image();
      img.loading = 'lazy';
      img.decoding = 'async';
      img.crossOrigin = 'anonymous';
      img.alt = '';
      img.onload = () => a.classList.add('loaded');
      img.onerror = () => img.remove();
      img.src = p.thumb;
      a.prepend(img);
    }
  }
}

// ---- last recorded date per bird (All recorded tab) ----
function seenText(date) {
  const t = toTime(date);
  if (!t) return '';
  const days = Math.floor((Date.now() - t) / 864e5);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

function fillLastSeen(listEl, h, rows, cancelled) {
  const note = listEl.querySelector('[data-lastseen-note]');
  // iNaturalist: latest of its 200 most recent bird observations nearby
  inat.recentNear(h.lat, h.lng, null).then(({ obs }) => {
    const latest = {};
    for (const o of obs) if (!latest[o.sci] || toTime(o.date) > toTime(latest[o.sci])) latest[o.sci] = o.date;
    listEl.querySelectorAll('.bird').forEach((row) => {
      const el = row.querySelector('[data-last-inat]');
      const d = latest[row.dataset.sci];
      if (el && d) el.textContent = ` · last ${seenText(d)}`;
    });
  }).catch(() => {});

  // NBN: latest of its 500 most recent bird records nearby
  nbn.recentNear(h.lat, h.lng, null).then(({ obs }) => {
    const latest = {};
    for (const o of obs) if (!latest[o.sci] || toTime(o.date) > toTime(latest[o.sci].date)) latest[o.sci] = o;
    listEl.querySelectorAll('.bird').forEach((row) => {
      const el = row.querySelector('[data-last-nbn]');
      const o = latest[row.dataset.sci];
      if (el && o) el.textContent = ` · last ${o.dateIsMonth ? new Date(toTime(o.date)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : seenText(o.date)}`;
    });
  }).catch(() => {});

  // eBird: read recent checklists until every species has a date
  const codes = rows.filter((r) => r.code && r.sources.some((x) => x.src === 'ebird')).map((r) => r.code);
  if (!codes.length) { note?.remove(); return; }
  const update = (st) => {
    if (cancelled()) return;
    listEl.querySelectorAll('.bird[data-code]').forEach((row) => {
      const el = row.querySelector('[data-last-ebird]');
      if (!el || !row.dataset.code) return;
      const d = st.dates[row.dataset.code];
      if (d) { el.textContent = `last seen ${seenText(d)}`; el.classList.add('known'); el.dataset.t = String(toTime(d)); }
      else if (st.done) el.textContent = st.complete ? 'not seen recently' : `not seen since ${seenText(st.oldest) || 'a while'}`;
    });
    if (note) {
      const found = codes.filter((c) => st.dates[c]).length;
      note.textContent = st.done
        ? `Last-seen dates from the ${st.checked} most recent eBird checklists here (back to ${seenText(st.oldest) || '—'}).`
        : `Finding last-seen dates… checked ${st.checked} of up to ${st.total} recent checklists (${found}/${codes.length} species dated).`;
    }
  };
  // Then, for species still without a date, look in eBird's full archive on GBIF.
  const archive = async (st) => {
    const undated = [...listEl.querySelectorAll('.bird[data-code]')].filter((row) => row.dataset.code && !st.dates[row.dataset.code] && row.querySelector('[data-last-ebird]'));
    if (!undated.length || cancelled()) return;
    const todo = undated.slice(0, gbif.MAX_ARCHIVE_LOOKUPS);
    todo.forEach((row) => { row.querySelector('[data-last-ebird]').textContent = 'checking archive…'; });
    let i = 0;
    const worker = async () => {
      while (i < todo.length && !cancelled()) {
        const row = todo[i++];
        const el = row.querySelector('[data-last-ebird]');
        let a = null;
        try { a = await gbif.archiveLastSeen(h.id, row.dataset.sci); } catch { /* leave as is */ }
        if (a) {
          const when = a.month ? new Date(a.year, a.month - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : String(a.year);
          el.textContent = `last seen ${when}`;
          el.classList.add('known', 'archive');
          el.title = 'From eBird\'s archive on GBIF (updated yearly)';
        } else {
          el.textContent = 'no dated record found';
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    undated.slice(gbif.MAX_ARCHIVE_LOOKUPS).forEach((row) => { row.querySelector('[data-last-ebird]').textContent = `not seen since ${seenText(st.oldest) || 'a while'}`; });
    if (note && !cancelled()) note.textContent += ' Older dates come from eBird\'s yearly archive on GBIF.';
  };
  ebird.lastSeenAtHotspot(h.id, codes, update, cancelled).then((st) => { if (st.done) return archive(st); return null; }).catch((err) => {
    if (note && !cancelled()) note.textContent = `Couldn't get last-seen dates: ${err.message}`;
    listEl.querySelectorAll('[data-last-ebird]:not(.known)').forEach((el) => { el.textContent = 'recorded'; });
  });
}

// ---- identification inside bird lists ----
// Each row shows length/wingspan once it scrolls into view (one Wikipedia
// request per species, two at a time, cached for 30 days), and an
// "ID notes" button expands the notes in place.
const idQueue = [];
let idActive = 0;
function queueIdInfo(sci) {
  return new Promise((resolve) => {
    idQueue.push({ sci, resolve });
    pumpIdQueue();
  });
}
function pumpIdQueue() {
  while (idActive < 2 && idQueue.length) {
    const { sci, resolve } = idQueue.shift();
    idActive++;
    getBirdInfo(sci).then(resolve, () => resolve(null)).finally(() => { idActive--; pumpIdQueue(); });
  }
}
function sizeLine(info) {
  if (!info?.title) return '';
  const bits = [];
  if (info.facts.length) bits.push(`<b>${escapeHtml(info.facts.length)}</b> long`);
  if (info.facts.wingspan) bits.push(`<b>${escapeHtml(info.facts.wingspan)}</b> wingspan`);
  if (info.facts.weight) bits.push(`<b>${escapeHtml(info.facts.weight)}</b>`);
  return bits.join(' · ');
}
function wireIdNotes(listEl) {
  const loadRow = async (row) => {
    if (row.dataset.idLoaded) return row._info;
    row.dataset.idLoaded = '1';
    const info = await queueIdInfo(row.dataset.sci);
    row._info = info;
    const slot = row.querySelector('[data-size]');
    if (slot) slot.innerHTML = sizeLine(info);
    return info;
  };
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); loadRow(e.target); } });
  }, { root: panelBody, rootMargin: '200px' }) : null;
  listEl.querySelectorAll('.bird[data-sci]').forEach((row) => {
    if (!row.dataset.sci) return;
    if (io) io.observe(row); else loadRow(row);
    const btn = row.querySelector('[data-id-toggle]');
    const box = row.querySelector('[data-idnotes]');
    btn.addEventListener('click', async () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      box.hidden = !open;
      if (!open || box.dataset.filled) return;
      box.innerHTML = '<div class="bird-loading"><span class="spinner"></span>Loading…</div>';
      const info = await loadRow(row);
      box.dataset.filled = '1';
      box.innerHTML = info?.title ? idNotesHtml(info, { compact: true, sci: row.dataset.sci }) : `<div class="sexage compact" data-sexage="${escapeHtml(row.dataset.sci)}"></div><p class="muted small">No identification notes found for this species.</p>`;
      fillSexAge(box, row.querySelector('.bird-name')?.textContent || row.dataset.sci);
    });
  });
}

async function loadBirds(h, hotspotOpts = {}) {
  const listEl = $('#bird-list');
  const filterEl = $('#bird-filter');
  if (!listEl) return;
  const stillHere = () => selected?.type === 'hotspot' && selected.id === h.id && document.body.contains(listEl);

  panelBody.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
    birdTab = b.dataset.tab;
    store('birdTab', birdTab);
    panelBody.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    show();
  }));
  filterEl.addEventListener('input', () => {
    const q = filterEl.value.trim().toLowerCase();
    listEl.querySelectorAll('.bird').forEach((r) => { r.hidden = Boolean(q) && !r.dataset.name.includes(q); });
  });

  async function fetchTab(tab) {
    const [e, i, nb] = await Promise.allSettled(tab === 'recent'
      ? [ebird.getRecent(h.id), inat.recentNear(h.lat, h.lng, ebird.RECENT_DAYS), nbn.recentNear(h.lat, h.lng, ebird.RECENT_DAYS)]
      : [ebird.getAllSpecies(h.id), inat.speciesNear(h.lat, h.lng), nbn.speciesNear(h.lat, h.lng)]);
    const ebirdRows = e.status === 'fulfilled' ? e.value.birds : [];
    let inatRows = [];
    if (i.status === 'fulfilled') {
      inatRows = tab === 'recent' ? groupRecent(i.value.obs) : i.value.species.map((x) => ({ sci: x.sci, com: x.com, n: x.count }));
    }
    let nbnRows = [];
    if (nb.status === 'fulfilled') {
      nbnRows = tab === 'recent' ? groupRecent(nb.value.obs) : nb.value.species.map((x) => ({ sci: x.sci, com: '', n: x.count }));
    }
    const rows = mergeBirds(ebirdRows, [{ src: 'inat', rows: inatRows }, { src: 'nbn', rows: nbnRows }]);
    rows.sort(tab === 'recent' ? (a, b) => b.latest - a.latest : (a, b) => a.order - b.order || a.com.localeCompare(b.com));
    return {
      rows,
      ebirdError: e.status === 'rejected' ? e.reason : null,
      inatError: i.status === 'rejected' ? i.reason : null,
      nbnError: nb.status === 'rejected' ? nb.reason : null,
      stale: (e.value?.stale || i.value?.stale || nb.value?.stale) || false,
      shownAt: Date.now(),
    };
  }

  async function show() {
    const tab = birdTab;
    const memo = birdCache.get(h.id)?.[tab];
    let res = memo && Date.now() - memo.shownAt < 60 * 60 * 1000 ? memo : null;
    if (!res) listEl.innerHTML = '<div class="bird-loading"><span class="spinner"></span>Loading birds from eBird and iNaturalist…</div>';
    filterEl.hidden = true;
    if (!res) {
      res = await fetchTab(tab);
      if (!res.ebirdError && !res.inatError && !res.nbnError) birdCache.set(h.id, { ...birdCache.get(h.id), [tab]: res });
    }
    if (!stillHere() || birdTab !== tab) return;

    const problems = [];
    if (res.ebirdError) problems.push(`eBird: ${res.ebirdError.message}`);
    if (res.inatError) problems.push(`iNaturalist: ${res.inatError.message}`);
    if (res.nbnError) problems.push(`NBN Atlas: ${res.nbnError.message}`);
    const problemHtml = problems.length ? `<p class="small warn">${problems.map(escapeHtml).join('<br>')}</p>` : '';
    const { rows } = res;
    if (!rows.length) {
      listEl.innerHTML = problemHtml + `<p class="muted">${tab === 'recent' ? `No sightings reported here in the last ${ebird.RECENT_DAYS} days. Try "All recorded".` : 'No species recorded here yet.'}</p>`;
      if (res.ebirdError?.kind === 'nokey' || res.ebirdError?.kind === 'badkey') {
        listEl.insertAdjacentHTML('beforeend', '<button type="button" class="btn" data-open-settings>Open settings</button>');
        listEl.querySelector('[data-open-settings]').addEventListener('click', openDrawer);
      }
      return;
    }
    const nE = rows.filter((r) => r.sources.some((x) => x.src === 'ebird')).length;
    const nI = rows.filter((r) => r.sources.some((x) => x.src === 'inat')).length;
    const nN = rows.filter((r) => r.sources.some((x) => x.src === 'nbn')).length;
    const counts = `${nE} on eBird, ${nI} on iNaturalist, ${nN} on NBN (within ${inat.NEAR_RADIUS_KM} km)`;
    const note = tab === 'recent'
      ? `${rows.length} species in the last ${ebird.RECENT_DAYS} days · ${counts} · newest first`
      : `${rows.length} species · ${counts} · field-guide order`;
    listEl.innerHTML = problemHtml + `<p class="small muted bird-note">${note}${res.stale ? ' · offline copy' : ''}</p>`
      + (tab === 'all' ? '<p class="small muted lastseen-note" data-lastseen-note></p>' : '')
      + rows.map((b) => birdRowHtml(b, tab)).join('')
      + '<p class="small muted bird-credit">Tap <b>ID notes</b> for what to look for (plumage, juveniles, similar species), or a bird\'s name for its full page and recent sightings. Labels show where each sighting came from. Photos marked "iNat" were taken here; others are from Wikipedia.</p>';
    filterEl.hidden = rows.length < 15;
    filterEl.value = '';
    wireIdNotes(listEl);
    if (tab === 'all') fillLastSeen(listEl, h, rows, () => !stillHere() || birdTab !== 'all');
    listEl.querySelectorAll('[data-open-bird]').forEach((a) => a.addEventListener('click', (ev) => {
      ev.preventDefault();
      const { openBird: sci, code, com } = a.dataset;
      const bird = (code && birdIndex?.birds.find((x) => x.code === code)) || { code: code || null, com, sci };
      const backOpts = { ...hotspotOpts };
      showBird(bird, { tab: 'about', back: { label: `Back to ${h.name}`, run: () => { clearBirdView(); showHotspot(h.id, backOpts); } } });
    }));
    fillPhotos(listEl).catch(() => {});
  }
  show();
}

// ---------- my own spot view ----------
function showSpot(id, opts = {}) {
  const s = mySpots.find((x) => x.id === id);
  if (!s) return;
  if (s.ebirdLocId && hotspots.some((h) => h.id === s.ebirdLocId)) { showHotspot(s.ebirdLocId, opts); return; }
  const back = resolveBack(opts);
  const fly = opts.fly;
  openPanel(`
    ${backLinkHtml(back)}
    <h1>${escapeHtml(s.name)}</h1>
    <div class="kicker">${starsHtml(s.rating)}${s.rating ? ` <span class="muted">${RATING_TEXT[s.rating]}</span>` : ''} · My spot</div>
    ${photoStripHtml()}
    <div class="panel-actions">
      <a class="btn primary" href="${directionsUrl(s.lat, s.lng)}" target="_blank" rel="noopener">${ICON.dir}Directions</a>
      <button type="button" class="btn" data-act="edit">${ICON.edit}Edit</button>
      <button type="button" class="btn danger" data-act="delete">${ICON.trash}Delete</button>
    </div>
    <ul class="info-list">
      ${reviewDetailsHtml(s)}
      <li>${ICON.pin}<div><span class="label">Location</span><span class="value coords">${fmtCoords(s.lat, s.lng)}</span></div></li>
    </ul>
    <p class="small muted">Added ${escapeHtml(formatDate(s.createdAt))}${s.updatedAt !== s.createdAt ? ` · edited ${escapeHtml(formatDate(s.updatedAt))}` : ''}</p>`);
  setSelected({ type: 'spot', id });
  loadPhotoStrip(panelBody, { site: 's:' + s.id, lat: s.lat, lng: s.lng, name: s.name, stillHere: () => selected?.type === 'spot' && selected.id === s.id, toast });
  bindBack(back);
  panelBody.querySelector('[data-act="edit"]').addEventListener('click', () => openSpotForm(s));
  panelBody.querySelector('[data-act="delete"]').addEventListener('click', () => deleteSpot(s));
  if (fly) focusOn(s.lat, s.lng);
}

async function deleteSpot(s) {
  const isReview = Boolean(s.ebirdLocId && hotspots.some((h) => h.id === s.ebirdLocId));
  if (!window.confirm(isReview ? `Delete your review of "${s.name}"?` : `Delete "${s.name}"?`)) return;
  try {
    await spots.remove(s.id);
  } catch (err) {
    console.error(err);
    toast('Couldn\'t delete that.');
    return;
  }
  await reloadSpots();
  if (isReview) showHotspot(s.ebirdLocId); else closePanel();
  toast(isReview ? 'Review deleted' : `Deleted "${s.name}"`, {
    label: 'Undo',
    run: async () => {
      await spots.put({ ...s });
      await reloadSpots();
      showSpot(s.id);
    },
  });
}

// ---------- list of what's in view (like a property list) ----------
const SORTS = {
  species: { label: 'Most species', fn: (a, b) => (b.species ?? -1) - (a.species ?? -1) },
  rating: { label: 'My rating', fn: (a, b) => (b.rating || 0) - (a.rating || 0) || (b.species ?? -1) - (a.species ?? -1) },
  recent: { label: 'Recently birded', fn: (a, b) => String(b.latestObsDt || '').localeCompare(String(a.latestObsDt || '')) },
  name: { label: 'Name', fn: (a, b) => a.name.localeCompare(b.name) },
};
let listSort = SORTS[store('listSort')] ? store('listSort') : 'species';
const LIST_LIMIT = 150;

function listItems() {
  const b = map.getBounds();
  const items = [];
  if (layerState.ebird) {
    for (const h of hotspots) {
      if (!b.contains([h.lat, h.lng])) continue;
      const r = reviewFor(h.id);
      items.push({ kind: 'hotspot', id: h.id, name: h.name, species: h.species, latestObsDt: h.latestObsDt, rating: r?.rating || 0, reviewed: Boolean(r), review: r });
    }
  }
  if (layerState.spots) {
    const ids = new Set(hotspots.map((h) => h.id));
    for (const s of mySpots) {
      if (!passesFilters(s) || !b.contains([s.lat, s.lng])) continue;
      if (layerState.ebird && s.ebirdLocId && ids.has(s.ebirdLocId)) continue;
      items.push({ kind: 'spot', id: s.id, name: s.name, species: null, latestObsDt: s.updatedAt, rating: s.rating || 0, reviewed: true, review: s });
    }
  }
  return items.sort(SORTS[listSort].fn);
}

function listRowHtml(it) {
  const r = it.review;
  const meta = [];
  if (it.kind === 'hotspot') meta.push(`${it.species ?? '?'} species`);
  else meta.push('My spot');
  if (it.kind === 'hotspot' && it.latestObsDt) meta.push(`last checklist ${escapeHtml(formatDate(it.latestObsDt))}`);
  const extra = r ? [r.months.length ? monthsSummary(r.months) : '', r.light !== 'any' ? LIGHT_LABEL[r.light] : '', r.hide ? 'Hide' : ''].filter(Boolean) : [];
  return `<button type="button" class="list-row${it.reviewed ? ' reviewed' : ''}${it.kind === 'hotspot' && viewed.has(it.id) && !it.reviewed ? ' viewed' : ''}" data-kind="${it.kind}" data-id="${escapeHtml(it.id)}">
      <span class="lr-badge ${it.kind}">${it.kind === 'hotspot' ? (it.species ?? '?') : ICON.star}</span>
      <span class="lr-text">
        <span class="lr-title">${escapeHtml(it.name)}</span>
        <span class="lr-sub">${meta.join(' · ')}</span>
        ${r ? `<span class="lr-review">${starsHtml(r.rating)}${extra.length ? ` <span class="muted">${escapeHtml(extra.join(' · '))}</span>` : ''}</span>` : '<span class="lr-review muted small">Not reviewed yet</span>'}
      </span>
    </button>`;
}

function renderList() {
  if (!listMode) return;
  const items = listItems();
  const reviewed = items.filter((i) => i.reviewed).length;
  const shown = items.slice(0, LIST_LIMIT);
  const scroll = panelBody.scrollTop;
  const head = `
    <h1>${items.length.toLocaleString('en-GB')} spot${items.length === 1 ? '' : 's'} in this area</h1>
    <div class="kicker">${reviewed} reviewed · move or zoom the map to update</div>
    <div class="list-tools"><label>Sort by <select id="list-sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}"${k === listSort ? ' selected' : ''}>${v.label}</option>`).join('')}</select></label></div>`;
  const body = items.length
    ? `<div class="list">${shown.map(listRowHtml).join('')}</div>${items.length > LIST_LIMIT ? `<p class="small muted">Showing the first ${LIST_LIMIT}. Zoom in to narrow it down.</p>` : ''}`
    : `<p class="muted">${hotspots.length || mySpots.length ? 'Nothing here. Zoom out or move the map.' : 'No hotspots loaded yet. Add your eBird API key in Settings.'}</p>`;
  const container = panelBody.querySelector('#list-root');
  if (container) { container.innerHTML = head + body; panelBody.scrollTop = scroll; }
  else openPanel(`<div id="list-root">${head}${body}</div>`, { list: true });

  panelBody.querySelector('#list-sort').addEventListener('change', (e) => { listSort = e.target.value; store('listSort', listSort); renderList(); });
  panelBody.querySelectorAll('.list-row').forEach((row) => {
    const { kind, id } = row.dataset;
    row.addEventListener('click', () => (kind === 'hotspot' ? showHotspot(id, { fly: true, fromList: true }) : showSpot(id, { fly: true, fromList: true })));
    if (kind === 'hotspot') {
      row.addEventListener('mouseenter', () => highlightHotspot(id, true));
      row.addEventListener('mouseleave', () => highlightHotspot(id, false));
    }
  });
}

function openList() {
  clearBirdView();
  clearAreaView();
  listMode = true;
  setSelected(null);
  removeDraft();
  openPanel('<div id="list-root"></div>', { list: true });
  renderList();
}
let listTimer;
map.on('moveend', () => {
  if (!listMode) return;
  clearTimeout(listTimer);
  listTimer = setTimeout(renderList, 150);
});
$('#chip-list').addEventListener('click', () => (listMode ? closePanel() : openList()));

// ---------- spot form ----------
function removeDraft() {
  if (draftMarker) { map.removeLayer(draftMarker); draftMarker = null; }
}

function openSpotForm(initial) {
  exitAddMode();
  map.closePopup();
  const editing = Boolean(initial.id);
  const data = {
    id: initial.id,
    name: initial.name || '',
    species: [...(initial.species || [])],
    months: [...(initial.months || [])],
    light: initial.light || 'any',
    hide: initial.hide === true,
    access: initial.access || '',
    rating: initial.rating || null,
    lat: initial.lat,
    lng: initial.lng,
    ebirdLocId: initial.ebirdLocId || null,
  };

  openPanel(`
    <form class="form" novalidate>
      <h1>${data.ebirdLocId ? (editing ? 'Edit review' : 'Review this spot') : (editing ? 'Edit spot' : 'New photo spot')}</h1>
      <label class="field"><span class="label">Name <span class="req">*</span></span>
        <input name="name" maxlength="120" required value="${escapeHtml(data.name)}" placeholder="e.g. Loch Garten viewpoint"></label>

      <div class="field"><span class="label">Species</span>
        <div class="tag-input" id="species-box"><input id="species-input" list="species-suggest" placeholder="Type a species, press Enter" enterkeyhint="enter"></div>
        <datalist id="species-suggest"></datalist>
        <span class="hint">Separate several with commas.</span></div>

      <div class="field"><span class="label">Best months</span>
        <div class="seasons">${SEASONS.map((s, i) => `<button type="button" data-season="${i}">${s.name}</button>`).join('')}</div>
        <div class="months">${MONTHS.map((m, i) => `<button type="button" data-month="${i + 1}" aria-pressed="false">${m}</button>`).join('')}</div></div>

      <div class="field"><span class="label">Best light</span>
        <div class="seg" id="light-seg">${spots.LIGHT_OPTIONS.map((l) => `<button type="button" data-light="${l}" aria-pressed="false">${{ morning: 'Morning', evening: 'Evening', both: 'Both', any: 'Any' }[l]}</button>`).join('')}</div></div>

      <div class="field"><span class="label">Hide</span>
        <div class="seg" id="hide-seg"><button type="button" data-hide="yes">Yes</button><button type="button" data-hide="no">No</button></div></div>

      <label class="field"><span class="label">Access & parking notes</span>
        <textarea name="access" maxlength="2000" placeholder="Where to park, paths, permits, tides…">${escapeHtml(data.access)}</textarea></label>

      <div class="field"><span class="label">Rating</span>
        <div class="rating-input" id="rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-rate="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}<span class="rating-text"></span></div></div>

      <div class="field"><span class="label">Location</span>
        <span class="coords" id="form-coords"></span>
        <span class="hint">Drag the blue pin on the map to adjust.</span></div>

      <p class="error" id="form-error" hidden></p>
      <div class="form-actions">
        <button type="button" class="btn" data-act="cancel">Cancel</button>
        <button type="submit" class="btn primary">Save</button>
      </div>
    </form>`, { full: true });

  const form = panelBody.querySelector('form');
  const nameInput = form.querySelector('[name="name"]');
  const accessInput = form.querySelector('[name="access"]');
  if (initial.id) setSelected({ type: 'spot', id: initial.id }); else setSelected(null);

  // Draft pin (hide the real marker while editing)
  const realMarker = editing ? spotMarkers.get(data.id) : null;
  if (realMarker) spotLayer.removeLayer(realMarker);
  removeDraft();
  draftMarker = L.marker([data.lat, data.lng], { icon: pinIcon(null, 'draft'), draggable: true, zIndexOffset: 2000, autoPan: true }).addTo(map);
  const updateCoords = () => { $('#form-coords').textContent = fmtCoords(data.lat, data.lng); };
  draftMarker.on('dragend', () => {
    const p = draftMarker.getLatLng();
    data.lat = p.lat; data.lng = p.lng;
    updateCoords();
  });
  updateCoords();
  onPanelClose = () => { removeDraft(); if (realMarker && layerState.spots) renderSpots(); };
  if (!map.getBounds().pad(-0.1).contains([data.lat, data.lng])) focusOn(data.lat, data.lng, map.getZoom());

  // Species tags (suggestions from this hotspot's eBird list, when known)
  if (data.ebirdLocId) {
    const known = birdCache.get(data.ebirdLocId);
    const fill = (birds) => { $('#species-suggest').innerHTML = birds.map((b) => `<option value="${escapeHtml(b.com)}">`).join(''); };
    if (known?.all?.rows) fill(known.all.rows);
    else ebird.getAllSpecies(data.ebirdLocId).then((r) => { if (document.body.contains($('#species-suggest'))) fill(r.birds); }).catch(() => {});
  }
  const box = $('#species-box');
  const speciesInput = $('#species-input');
  const renderTags = () => {
    box.querySelectorAll('.tag').forEach((t) => t.remove());
    data.species.forEach((sp, i) => {
      const t = document.createElement('span');
      t.className = 'tag';
      t.innerHTML = `${escapeHtml(sp)}<button type="button" aria-label="Remove ${escapeHtml(sp)}">×</button>`;
      t.querySelector('button').addEventListener('click', () => { data.species.splice(i, 1); renderTags(); });
      box.insertBefore(t, speciesInput);
    });
  };
  const addSpecies = () => {
    speciesInput.value.split(',').map((x) => x.trim()).filter(Boolean).forEach((sp) => {
      if (!data.species.some((e) => e.toLowerCase() === sp.toLowerCase())) data.species.push(sp.slice(0, 60));
    });
    speciesInput.value = '';
    renderTags();
  };
  speciesInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addSpecies(); }
    if (e.key === 'Backspace' && !speciesInput.value && data.species.length) { data.species.pop(); renderTags(); }
  });
  speciesInput.addEventListener('blur', addSpecies);
  box.addEventListener('click', (e) => { if (e.target === box) speciesInput.focus(); });
  renderTags();

  // Months & seasons
  const renderMonths = () => {
    form.querySelectorAll('[data-month]').forEach((b) => b.setAttribute('aria-pressed', String(data.months.includes(Number(b.dataset.month)))));
    form.querySelectorAll('[data-season]').forEach((b) => b.classList.toggle('full', SEASONS[b.dataset.season].months.every((m) => data.months.includes(m))));
  };
  form.querySelectorAll('[data-month]').forEach((b) => b.addEventListener('click', () => {
    const m = Number(b.dataset.month);
    data.months = data.months.includes(m) ? data.months.filter((x) => x !== m) : [...data.months, m];
    renderMonths();
  }));
  form.querySelectorAll('[data-season]').forEach((b) => b.addEventListener('click', () => {
    const ms = SEASONS[b.dataset.season].months;
    const all = ms.every((m) => data.months.includes(m));
    data.months = all ? data.months.filter((m) => !ms.includes(m)) : [...new Set([...data.months, ...ms])];
    renderMonths();
  }));
  renderMonths();

  // Light, hide, rating
  const renderSeg = () => {
    form.querySelectorAll('[data-light]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.light === data.light)));
    form.querySelectorAll('[data-hide]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.hide === 'yes') === data.hide)));
    form.querySelectorAll('[data-rate]').forEach((b) => b.classList.toggle('on', Number(b.dataset.rate) <= (data.rating || 0)));
    form.querySelector('.rating-text').textContent = data.rating ? RATING_TEXT[data.rating] : 'Tap to rate';
  };
  form.querySelectorAll('[data-light]').forEach((b) => b.addEventListener('click', () => { data.light = b.dataset.light; renderSeg(); }));
  form.querySelectorAll('[data-hide]').forEach((b) => b.addEventListener('click', () => { data.hide = b.dataset.hide === 'yes'; renderSeg(); }));
  form.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => {
    const n = Number(b.dataset.rate);
    data.rating = data.rating === n ? null : n;
    renderSeg();
  }));
  renderSeg();

  form.querySelector('[data-act="cancel"]').addEventListener('click', () => {
    if (editing) showSpot(data.id); else closePanel();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    addSpecies();
    data.name = nameInput.value.trim();
    data.access = accessInput.value;
    const err = $('#form-error');
    if (!data.name) {
      err.textContent = 'Give the spot a name.';
      err.hidden = false;
      nameInput.focus();
      return;
    }
    try {
      const saved = await spots.put(data);
      onPanelClose = null;
      removeDraft();
      await reloadSpots();
      if (!layerState.spots) setLayer('spots', true);
      if (!passesFilters(saved)) toast('Saved. It\'s hidden by your current filters.');
      else toast(saved.ebirdLocId ? 'Review saved' : (editing ? 'Spot updated' : 'Spot saved'));
      showSpot(saved.id);
    } catch (ex) {
      console.error(ex);
      err.textContent = ex.message || 'Couldn\'t save the spot.';
      err.hidden = false;
    }
  });

  if (!editing && !isPhone()) nameInput.focus();
}

// ---------- adding spots ----------
let addMode = false;
function enterAddMode() {
  closePanel();
  addMode = true;
  document.body.classList.add('add-mode');
  $('#add-banner').hidden = false;
}
function exitAddMode() {
  addMode = false;
  document.body.classList.remove('add-mode');
  $('#add-banner').hidden = true;
}
$('#add-btn').addEventListener('click', enterAddMode);
$('#add-cancel').addEventListener('click', exitAddMode);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (addMode) exitAddMode();
  else if (!$('#search-results').hidden) hideResults();
  else if ($('#drawer').classList.contains('open')) closeDrawer();
  else if (panel.classList.contains('open')) closePanel();
});

map.on('click', (e) => {
  if (addMode) { openSpotForm({ lat: e.latlng.lat, lng: e.latlng.lng }); return; }
  hideResults();
});

// Right-click (desktop) / long-press (phone): small menu
map.on('contextmenu', (e) => {
  const { lat, lng } = e.latlng;
  const el = document.createElement('div');
  el.className = 'ctx-menu';
  el.innerHTML = `<button type="button" class="btn primary">${ICON.plus}Add photo spot here</button>
    <button type="button" class="btn">${ICON.bird}Birds within 1 km of here</button>
    <button type="button" class="btn">${ICON.copy}Copy coordinates</button>
    <span class="coords">${fmtCoords(lat, lng)}</span>`;
  const [addB, areaB, copyB] = el.querySelectorAll('button');
  areaB.addEventListener('click', () => { map.closePopup(); showArea(areas.circleArea('Around this point', [lat, lng], 1)); });
  addB.addEventListener('click', () => openSpotForm({ lat, lng }));
  copyB.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(fmtCoords(lat, lng)); toast('Coordinates copied'); } catch { toast(fmtCoords(lat, lng)); }
    map.closePopup();
  });
  L.popup({ closeButton: false, offset: [0, -4] }).setLatLng(e.latlng).setContent(el).openOn(map);
});

// ---------- locate ----------
let meMarker = null; let meCircle = null;
$('#locate-btn').addEventListener('click', () => {
  if (!navigator.geolocation) { toast('Location isn\'t available on this device.'); return; }
  $('#locate-btn').classList.add('active');
  map.locate({ setView: false, enableHighAccuracy: true, timeout: 15000 });
});
map.on('locationfound', (e) => {
  if (!meMarker) {
    meMarker = L.marker(e.latlng, { icon: L.divIcon({ className: '', html: '<div class="me-dot"></div>', iconSize: [18, 18] }), interactive: false, zIndexOffset: 3000 }).addTo(map);
    meCircle = L.circle(e.latlng, { radius: e.accuracy, color: '#1a73e8', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map);
  } else {
    meMarker.setLatLng(e.latlng);
    meCircle.setLatLng(e.latlng).setRadius(e.accuracy);
  }
  map.flyTo(e.latlng, Math.max(map.getZoom(), 13), { duration: 0.8 });
});
map.on('locationerror', (e) => {
  $('#locate-btn').classList.remove('active');
  toast(e.code === 1 ? 'Location permission was denied.' : 'Couldn\'t find your location.');
});

// ---------- search ----------
const searchInput = $('#search-input');
const results = $('#search-results');
let placeResults = [];
let lastPlaceQuery = '';
let lastNominatim = 0;

function hideResults() { results.hidden = true; }

function parseCoords(q) {
  const m = q.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]); const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

function renderResults() {
  const q = searchInput.value.trim().toLowerCase();
  $('#search-clear').hidden = !q;
  if (!q) { hideResults(); return; }
  const mine = mySpots.filter((s) => s.name.toLowerCase().includes(q) || s.species.some((x) => x.toLowerCase().includes(q))).slice(0, 5);
  const hs = hotspots.filter((h) => h.name.toLowerCase().includes(q)).slice(0, 6);
  const coords = parseCoords(q);
  const places = q === lastPlaceQuery ? placeResults : [];
  let html = '';
  const birdHits = birdIndex && !coords ? birdIndex.search(q, 10) : { matches: [] };
  const birdHtml = birdHits.matches.length
    ? `<h3>${birdHits.fuzzy ? 'Did you mean…' : 'Birds'}</h3>${birdHits.matches.map(({ bird }) => `<button type="button" class="result" data-kind="bird" data-code="${escapeHtml(bird.code)}">${resIcon('bird', ICON.bird)}<span class="r-text"><span class="r-title">${escapeHtml(bird.com)}</span><span class="r-sub"><i>${escapeHtml(bird.sci)}</i>${bird.records !== null && bird.records < 200 ? ' · <b class="rare">rare in Scotland</b>' : ''}</span></span></button>`).join('')}`
    : '';
  if (birdHtml && !birdHits.fuzzy) html += birdHtml;
  if (coords) html += `<h3>Coordinates</h3><button type="button" class="result" data-kind="coords">${resIcon('', ICON.pin)}<span class="r-text"><span class="r-title">${fmtCoords(coords.lat, coords.lng)}</span></span></button>`;
  if (mine.length) html += `<h3>My spots</h3>${mine.map((s) => `<button type="button" class="result" data-kind="spot" data-id="${escapeHtml(s.id)}">${resIcon('spot', ICON.star)}<span class="r-text"><span class="r-title">${escapeHtml(s.name)}</span><span class="r-sub">${escapeHtml(s.species.slice(0, 4).join(', ') || monthsSummary(s.months) || '')}</span></span></button>`).join('')}`;
  if (hs.length) html += `<h3>eBird hotspots</h3>${hs.map((h) => `<button type="button" class="result" data-kind="hotspot" data-id="${escapeHtml(h.id)}">${resIcon('hotspot', ICON.bird)}<span class="r-text"><span class="r-title">${escapeHtml(h.name)}</span><span class="r-sub">${h.species ?? '?'} species</span></span></button>`).join('')}`;
  if (birdHtml && birdHits.fuzzy) html += birdHtml;
  if (places.length) html += `<h3>Places</h3>${places.map((p, i) => `<button type="button" class="result" data-kind="place" data-i="${i}">${resIcon('', ICON.pin)}<span class="r-text"><span class="r-title">${escapeHtml(p.name)}</span><span class="r-sub">${escapeHtml(p.detail)}</span></span></button>`).join('')}`;
  if (q !== lastPlaceQuery && !coords) html += `<button type="button" class="result" data-kind="search-places">${resIcon('', ICON.search)}<span class="r-text"><span class="r-title">Search places for "${escapeHtml(searchInput.value.trim())}"</span><span class="r-sub">Press Enter</span></span></button>`;
  else if (!html) html = '<div class="r-empty">No results</div>';
  results.innerHTML = html;
  results.hidden = false;
}
const resIcon = (cls, svg) => `<span class="r-icon ${cls}">${svg}</span>`;

async function searchPlaces() {
  const q = searchInput.value.trim();
  if (q.length < 2 || parseCoords(q)) { renderResults(); return; }
  // Nominatim policy: max 1 request/second, no autocomplete — only on submit.
  const wait = 1100 - (Date.now() - lastNominatim);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
  const url = 'https://nominatim.openstreetmap.org/search?' + new URLSearchParams({
    q, format: 'jsonv2', limit: '6', countrycodes: 'gb', viewbox: '-9.5,61.2,-0.5,54.5', bounded: '1', 'accept-language': 'en-GB',
    polygon_geojson: '1', polygon_threshold: '0.001',
  });
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    placeResults = data.map((p) => {
      const parts = String(p.display_name || '').split(', ');
      return { name: p.name || parts[0], detail: parts.slice(1, 4).join(', '), lat: Number(p.lat), lng: Number(p.lon), bbox: p.boundingbox?.map(Number), geojson: p.geojson || null, kind: p.addresstype || p.type || '' };
    });
    lastPlaceQuery = q.toLowerCase();
  } catch {
    placeResults = [];
    lastPlaceQuery = q.toLowerCase();
    toast(navigator.onLine === false ? 'You\'re offline, so place search isn\'t available.' : 'Place search failed. Try again in a moment.');
  }
  renderResults();
}

searchInput.addEventListener('input', renderResults);
searchInput.addEventListener('focus', () => { if (searchInput.value.trim()) renderResults(); });
$('#search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = searchInput.value.trim();
  const coords = parseCoords(q);
  if (coords) { goToPlace({ name: 'Dropped pin', lat: coords.lat, lng: coords.lng }); return; }
  const bird = birdIndex?.exact(q);
  if (bird) { hideResults(); searchInput.blur(); showBird(bird); return; }
  searchPlaces();
});
$('#search-clear').addEventListener('click', () => { searchInput.value = ''; renderResults(); searchInput.focus(); });
results.addEventListener('click', (e) => {
  const b = e.target.closest('.result');
  if (!b) return;
  const kind = b.dataset.kind;
  if (kind === 'search-places') { searchPlaces(); return; }
  hideResults();
  searchInput.blur();
  if (kind === 'bird') { const bird = birdIndex?.birds.find((x) => x.code === b.dataset.code); if (bird) { clearAreaView(); showBird(bird); } return; }
  clearBirdView();
  clearAreaView();
  if (kind === 'spot') { if (!layerState.spots) setLayer('spots', true); showSpot(b.dataset.id, { fly: true }); }
  if (kind === 'hotspot') {
    if (!layerState.ebird) setLayer('ebird', true);
    const h = hotspots.find((x) => x.id === b.dataset.id);
    if (h) hotspotLayer.zoomToShowLayer(hotspotMarkers.get(h.id), () => showHotspot(h.id, { fly: true }));
  }
  if (kind === 'place') goToPlace(placeResults[Number(b.dataset.i)]);
  if (kind === 'coords') { const c = parseCoords(searchInput.value); if (c) goToPlace({ name: 'Dropped pin', ...c }); }
});
document.addEventListener('click', (e) => { if (!e.target.closest('.search-wrap')) hideResults(); });

function goToPlace(p) {
  hideResults();
  if (placeMarker) map.removeLayer(placeMarker);
  const el = document.createElement('div');
  el.className = 'ctx-menu';
  el.innerHTML = `<strong>${escapeHtml(p.name)}</strong>
    <button type="button" class="btn primary" data-area>${ICON.bird}Birds in this area</button>
    <button type="button" class="btn" data-add>${ICON.plus}Add photo spot here</button>`;
  el.querySelector('[data-add]').addEventListener('click', () => openSpotForm({ name: p.name === 'Dropped pin' ? '' : p.name, lat: p.lat, lng: p.lng }));
  el.querySelector('[data-area]').addEventListener('click', () => { map.closePopup(); showArea(p.name === 'Dropped pin' ? areas.circleArea('Around this point', [p.lat, p.lng], 1) : areas.areaFromPlace(p)); });
  placeMarker = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: '<div class="place-pin"></div>', iconSize: [16, 16] }) })
    .addTo(map).bindPopup(el, { closeButton: false, offset: [0, -6] });
  if (p.bbox && p.bbox.length === 4 && p.bbox.every(Number.isFinite)) {
    map.flyToBounds([[p.bbox[0], p.bbox[2]], [p.bbox[1], p.bbox[3]]], { maxZoom: 14, duration: 0.8 });
  } else {
    map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 13), { duration: 0.8 });
  }
  map.once('moveend', () => placeMarker?.openPopup());
}

// ---------- one bird: recent sightings across Scotland ----------
async function loadBirdIndex() {
  if (!ebird.getKey()) return;
  try {
    const birds = await ebird.getScotlandSpecies();
    if (birds.length) {
      const index = new BirdIndex(birds);
      birdIndex = index;
      nbn.scotlandSpeciesCounts().then((counts) => index.setPopularity(counts)).catch(() => {});
    }
  } catch (err) {
    console.warn('Bird name list not loaded:', err);
  }
}

let heatLayer = null;
function clearBirdView() {
  birdView = null;
  if (heatLayer) { map.removeLayer(heatLayer); heatLayer = null; }
  sightingsLayer.clearLayers();
  map.removeLayer(sightingsLayer);
  document.body.classList.remove('bird-mode');
}

function sightingIcon(o) {
  const cls = `sight sight-${o.source}${o.obscured ? ' approx' : ''}`;
  const inner = o.source === 'inat' && o.photo ? `<img src="${escapeHtml(o.photo.thumb)}" alt="" referrerpolicy="no-referrer">` : '';
  return L.divIcon({ className: '', html: `<div class="${cls}">${inner}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
}

function sightingPopup(o, bird) {
  const el = document.createElement('div');
  el.className = 'ctx-menu sight-pop';
  const hs = o.locId ? hotspots.find((h) => h.id === o.locId) : null;
  const sub = [escapeHtml(formatDate(o.date))];
  if (o.source === 'ebird') sub.push(o.count === null ? 'present' : `×${o.count}`);
  if (o.source === 'inat' && o.user) sub.push('by ' + escapeHtml(o.user));
  el.innerHTML = `
    ${o.source === 'inat' && o.photo ? `<a href="${escapeHtml(o.url)}" target="_blank" rel="noopener"><img class="sight-pop-img" src="${escapeHtml(o.photo.thumb)}" alt="${escapeHtml(bird.com)}" referrerpolicy="no-referrer"></a><span class="tiny muted">${escapeHtml(o.photo.attribution)}</span>` : ''}
    <div>${srcBadge(o.source)} <strong>${escapeHtml(o.place || (o.private ? 'Private location' : 'Unnamed location'))}</strong></div>
    <span class="small muted">${sub.join(' · ')}${o.private ? ' · personal location' : ''}${o.obscured ? ` · location blurred by ${o.source === 'nbn' ? 'NBN' : 'iNaturalist'} (sensitive species)` : ''}${o.source === 'nbn' && o.dataset ? ' · ' + escapeHtml(o.dataset) : ''}</span>
    <div class="btn-row">
      ${hs ? '<button type="button" class="btn primary" data-open-hotspot>Open hotspot</button>' : ''}
      ${o.source === 'ebird' && o.subId ? `<a class="btn" href="https://ebird.org/checklist/${encodeURIComponent(o.subId)}" target="_blank" rel="noopener">Checklist</a>` : ''}
      ${o.source === 'inat' ? `<a class="btn" href="${escapeHtml(o.url)}" target="_blank" rel="noopener">Observation</a>` : ''}
      ${o.source === 'nbn' ? `<a class="btn" href="${escapeHtml(o.url)}" target="_blank" rel="noopener">Record</a>` : ''}
    </div>`;
  el.querySelector('[data-open-hotspot]')?.addEventListener('click', () => { map.closePopup(); showHotspot(hs.id, { back: birdView?.back, fly: true }); });
  return el;
}

function sightingRowHtml(o, i) {
  const photo = o.source === 'inat' && o.photo
    ? `<span class="s-photo"><img src="${escapeHtml(o.photo.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`
    : `<span class="s-photo s-icon s-${o.source}">${o.source === 'inat' ? ICON.pin : ICON.bird}</span>`;
  const sub = [escapeHtml(formatDate(o.date))];
  if (o.source === 'ebird') sub.push(o.count === null ? 'present' : `×${o.count}`);
  if (o.source === 'inat' && o.user) sub.push(escapeHtml(o.user));
  if (o.source === 'nbn' && o.dataset) sub.push(escapeHtml(o.dataset));
  if (o.obscured) sub.push('approx. location');
  if (o.private) sub.push('personal location');
  return `<button type="button" class="sighting" data-i="${i}">
      ${photo}
      <span class="s-text"><span class="s-place">${escapeHtml(o.place || 'Unnamed location')}</span><span class="s-sub">${sub.join(' · ')}</span></span>
      ${srcBadge(o.source)}
    </button>`;
}

const FACT_ICON = {
  length: '<svg viewBox="0 0 24 24"><path d="M3 12h18M3 9v6M21 9v6M8 11v2M13 11v2M18 11v2"/></svg>',
  wingspan: '<svg viewBox="0 0 24 24"><path d="M2 14c4-1 7-4 10-4s6 3 10 4M12 10v4"/></svg>',
  weight: '<svg viewBox="0 0 24 24"><path d="M6 20h12l-2-11H8zM9 9a3 3 0 0 1 6 0"/></svg>',
};
const IUCN_CLASS = { LC: 'lc', NT: 'nt', VU: 'vu', EN: 'en', CR: 'cr' };

// Bar chart: GBIF records in Scotland per month (one series, one hue).
function seasonChartHtml(season) {
  const dated = season.months.reduce((a, b) => a + b, 0);
  if (!dated) {
    return `<div class="season"><h2 class="section-title">When it's recorded in Scotland</h2><p class="muted small">${season.total ? `${season.total.toLocaleString('en-GB')} records on GBIF, but none with a month.` : 'No records in Scotland on GBIF.'}</p></div>`;
  }
  const max = Math.max(...season.months);
  const peak = season.months.indexOf(max);
  const bars = season.months.map((n, i) => {
    const h = n ? Math.max(4, Math.round((n / max) * 100)) : 0;
    const pct = Math.round((n / dated) * 100);
    const tip = `${MONTHS_LONG[i]}: ${n.toLocaleString('en-GB')} record${n === 1 ? '' : 's'} (${pct}%)`;
    return `<div class="sbar" title="${tip}" aria-label="${tip}" tabindex="0">
        <span class="sbar-fill" style="height:${h}%"></span>
        ${i === peak ? `<span class="sbar-peak">${pct}%</span>` : ''}
        <span class="sbar-tip" role="tooltip">${tip}</span>
      </div>`;
  }).join('');
  const busy = season.months.map((n, i) => [n, i]).filter(([n]) => n >= max * 0.25).map(([, i]) => i + 1);
  return `<div class="season">
      <h2 class="section-title">When it's recorded in Scotland</h2>
      <div class="season-chart" role="img" aria-label="Records per month in Scotland, peaking in ${MONTHS_LONG[peak]}">${bars}</div>
      <div class="season-axis">${MONTHS.map((m) => `<span>${m[0]}</span>`).join('')}</div>
      <p class="small muted">Busiest: <b>${escapeHtml(monthsSummary(busy))}</b> · ${season.total.toLocaleString('en-GB')} records on GBIF${season.firstYear ? ` (${season.firstYear}–${season.lastYear})` : ''}.</p>
      <table class="sr-only"><caption>Records per month in Scotland</caption><tr>${MONTHS.map((m) => `<th>${m}</th>`).join('')}</tr><tr>${season.months.map((n) => `<td>${n}</td>`).join('')}</tr></table>
    </div>`;
}

async function loadBirdAbout(bird, title) {
  const box = $('#bird-id');
  if (!box || birdView?.bird !== bird) return;
  let info;
  try {
    info = await getBirdInfo(bird.sci, title);
  } catch (err) {
    if (birdView?.bird === bird) box.innerHTML = `<p class="muted">${escapeHtml(navigator.onLine === false ? 'You\'re offline and these notes haven\'t been saved yet.' : 'Couldn\'t load identification notes from Wikipedia.')}</p>`;
    return;
  }
  if (birdView?.bird !== bird || !document.body.contains(box)) return;
  if (!info.title) { box.innerHTML = '<p class="muted">No Wikipedia article found for this species.</p>'; return; }

  box.innerHTML = idNotesHtml(info, { sci: bird.sci });
  fillSexAge(box, bird.com);
}

// Male / female / juvenile reference photos (iNaturalist annotations).
const SEXAGE_KINDS = [
  { key: 'male', label: 'Adult male' },
  { key: 'female', label: 'Adult female' },
  { key: 'juvenile', label: 'Juvenile' },
];
async function fillSexAge(root, com) {
  const box = root.querySelector('[data-sexage]');
  if (!box) return;
  const sci = box.dataset.sexage;
  const compact = box.classList.contains('compact');
  box.innerHTML = `${compact ? '' : '<h2 class="section-title">What males, females and juveniles look like</h2>'}<div class="sexage-row">${SEXAGE_KINDS.map((k) => `<div class="sa-card sa-${k.key} sa-loading"><span class="sa-label">${k.label}</span></div>`).join('')}</div>`;
  let photos;
  try {
    photos = await inat.sexAgePhotos(sci);
  } catch {
    box.innerHTML = compact ? '' : '<p class="muted small">Couldn\'t load male/female/juvenile photos from iNaturalist.</p>';
    return;
  }
  if (!document.body.contains(box)) return;
  if (!SEXAGE_KINDS.some((k) => photos[k.key]?.length)) { box.innerHTML = ''; return; }
  const card = (k) => {
    const list = photos[k.key] || [];
    if (!list.length) return `<div class="sa-card sa-${k.key} sa-empty"><span class="sa-label">${k.label}</span><span class="sa-none">No tagged photos yet</span></div>`;
    const more = compact ? '' : `<div class="sa-more">${list.slice(1, 4).map((p, i) => `<button type="button" class="sa-thumb" data-kind="${k.key}" data-i="${i + 1}" aria-label="${k.label} photo ${i + 2}"><img src="${escapeHtml(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>`;
    return `<div class="sa-card sa-${k.key}">
        <button type="button" class="sa-main" data-kind="${k.key}" data-i="0" aria-label="${k.label}: view photos">
          <img src="${escapeHtml(list[0].thumb)}" alt="${escapeHtml(`${k.label} ${com}`)}" loading="lazy" referrerpolicy="no-referrer">
          <span class="sa-label">${k.label}</span>
          ${list.length > 1 ? `<span class="sa-count">${list.length}</span>` : ''}
        </button>${more}
      </div>`;
  };
  box.innerHTML = `${compact ? '' : '<h2 class="section-title">What males, females and juveniles look like</h2>'}
    <div class="sexage-row">${SEXAGE_KINDS.map(card).join('')}</div>
    <p class="small muted sa-credit">Photos from iNaturalist, tagged by observers as male, female or juvenile${compact ? '' : ' (tap for more, with credits)'}. Tags can occasionally be wrong.</p>`;
  box.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => {
    const k = SEXAGE_KINDS.find((x) => x.key === b.dataset.kind);
    const items = photos[k.key].map((p) => ({ ...p, caption: `${k.label} · ${com}` }));
    openViewer(items, Number(b.dataset.i));
  }));
}

// Identification notes as HTML. compact = shorter version for inside bird lists.
function idNotesHtml(info, { compact = false, sci = '' } = {}) {
  const facts = [
    ['length', 'Length', info.facts.length],
    ['wingspan', 'Wingspan', info.facts.wingspan],
    ['weight', 'Weight', info.facts.weight],
  ].filter(([, , v]) => v);
  const factHtml = facts.map(([k, label, v]) => `<div class="fact">${FACT_ICON[k]}<span class="fact-label">${label}</span><span class="fact-value">${escapeHtml(v)}</span></div>`).join('')
    + (info.status ? `<div class="fact"><span class="iucn iucn-${IUCN_CLASS[info.status.code] || 'other'}">${escapeHtml(info.status.code)}</span><span class="fact-label">Global status</span><span class="fact-value">${escapeHtml(info.status.label)}</span></div>` : '');
  const limit = compact ? 2 : 99;
  const group = (key, label, list) => (list?.length ? `<div class="id-group id-${key}"><h3>${escapeHtml(label)}</h3>${list.slice(0, limit).map((x) => `<p>${escapeHtml(x)}</p>`).join('')}</div>` : '');
  const general = group('general', 'Appearance', info.general);
  const groupsHtml = ID_GROUPS.map((g) => group(g.key, g.label, info.groups[g.key])).join('');
  const voice = compact ? '' : group('voice', 'Voice', info.voice);
  const nothing = !general && !groupsHtml && !voice;
  const sexAge = sci ? `<div class="sexage${compact ? ' compact' : ''}" data-sexage="${escapeHtml(sci)}"></div>` : '';
  return `
    ${compact ? sexAge : ''}
    ${factHtml ? `<div class="facts${compact ? ' compact' : ''}">${factHtml}</div>` : ''}
    ${compact ? '' : sexAge}
    ${compact ? '' : '<h2 class="section-title">What to look for</h2>'}
    ${nothing ? `<div class="id-group"><p>${info.lead.map(escapeHtml).join(' ')}</p><p class="muted small">The Wikipedia article has no separate description section for this species.</p></div>` : general + groupsHtml + voice}
    <p class="small muted id-credit">From the Wikipedia article <a href="${wikiUrl(info.title)}" target="_blank" rel="noopener">${escapeHtml(info.title)}</a> (text CC BY-SA), picked out automatically${compact ? '' : ', so check the article for full detail'}.${info.status ? ' Status: IUCN via Wikidata.' : ''}</p>`;
}

let birdPanelTab = 'about';
async function showBird(bird, opts = {}) {
  clearBirdView();
  const tab = opts.tab || 'sightings';
  birdPanelTab = tab;
  // Children of this view (e.g. a hotspot opened from a sighting) come back here.
  const back = { label: `Back to ${bird.com}`, run: () => showBird(bird, { ...opts, tab: birdPanelTab }) };
  openPanel(`
    ${backLinkHtml(opts.back)}
    <div class="bird-hero">
      <a class="bird-photo big" target="_blank" rel="noopener" data-hero>${ICON.bird}</a>
      <div><h1>${escapeHtml(bird.com)}</h1><div class="kicker"><i>${escapeHtml(bird.sci)}</i></div></div>
    </div>
    <div class="panel-actions">
      ${bird.code ? `<a class="btn" href="https://ebird.org/species/${encodeURIComponent(bird.code)}" target="_blank" rel="noopener">${ICON.ext}eBird</a>` : ''}
      <a class="btn" href="https://www.inaturalist.org/taxa/search?q=${encodeURIComponent(bird.sci)}" target="_blank" rel="noopener">${ICON.ext}iNaturalist</a>
    </div>
    <div class="bird-tabs" role="tablist">
      <button type="button" role="tab" data-btab="about" aria-selected="${tab === 'about'}">Identification</button>
      <button type="button" role="tab" data-btab="sightings" aria-selected="${tab === 'sightings'}">Recent sightings</button>
    </div>
    <section id="bird-about" ${tab === 'about' ? '' : 'hidden'}>
      <div id="bird-season"></div>
      <div id="bird-id"><div class="bird-loading"><span class="spinner"></span>Loading identification notes…</div></div>
    </section>
    <section id="bird-sightings" ${tab === 'sightings' ? '' : 'hidden'}>
    <h2 class="section-title">Recent sightings in Scotland</h2>
    <div class="src-filter" role="group" aria-label="Show sightings from">
      <button type="button" data-src="all" aria-pressed="true">All</button>
      <button type="button" data-src="ebird" aria-pressed="false">eBird</button>
      <button type="button" data-src="inat" aria-pressed="false">iNaturalist</button>
      <button type="button" data-src="nbn" aria-pressed="false">NBN</button>
    </div>
    <label class="heat-toggle"><input type="checkbox" id="heat-toggle" checked> Show where it's usually recorded (GBIF heat map)</label>
    <div id="sightings"><div class="bird-loading"><span class="spinner"></span>Finding recent sightings…</div></div>
    </section>`);
  birdView = { bird, back };
  document.body.classList.add('bird-mode');
  sightingsLayer.addTo(map);
  bindBack(opts.back);
  panelBody.querySelectorAll('[data-btab]').forEach((b) => b.addEventListener('click', () => {
    birdPanelTab = b.dataset.btab;
    panelBody.querySelectorAll('[data-btab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $('#bird-about').hidden = birdPanelTab !== 'about';
    $('#bird-sightings').hidden = birdPanelTab !== 'sightings';
  }));

  // Hero photo (Wikipedia), then identification notes from the same article
  getPhotos([bird.sci]).then((ph) => {
    const p = ph[bird.sci];
    const a = panelBody.querySelector('[data-hero]');
    if (a && p?.title) a.href = wikiUrl(p.title);
    if (a && p?.thumb) { a.innerHTML = `<img src="${escapeHtml(p.thumb)}" alt="${escapeHtml(bird.com)}" crossorigin="anonymous">`; a.classList.add('loaded'); }
    return p?.title;
  }).catch(() => null).then((title) => loadBirdAbout(bird, title));

  // When it's recorded in Scotland (GBIF), and the heat map
  gbif.scotlandSeason(bird.sci).then((season) => {
    if (birdView?.bird !== bird) return;
    const box = $('#bird-season');
    if (box && season) box.innerHTML = seasonChartHtml(season);
    if (season?.key) {
      heatLayer = L.tileLayer(gbif.heatTileUrl(season.key), { opacity: 0.75, zIndex: 5, maxZoom: 19, maxNativeZoom: 14, crossOrigin: '', className: 'heat-tiles', attribution: 'Records heat map © GBIF' });
      const toggle = $('#heat-toggle');
      const sync = () => { if (!heatLayer) return; if (toggle?.checked !== false) heatLayer.addTo(map); else map.removeLayer(heatLayer); };
      toggle?.addEventListener('change', () => { store('heatOn', toggle.checked); sync(); });
      if (toggle) toggle.checked = store('heatOn') !== false;
      sync();
    }
  }).catch(() => { const box = $('#bird-season'); if (box) box.innerHTML = ''; });

  const [e, i, nb] = await Promise.allSettled([
    bird.code ? ebird.getSpeciesRecent(bird.code) : Promise.resolve({ obs: [] }),
    inat.recentInScotland(bird.sci),
    nbn.recentInScotland(bird.sci),
  ]);
  if (birdView?.bird !== bird) return;
  const all = [
    ...(e.status === 'fulfilled' ? e.value.obs : []),
    ...(i.status === 'fulfilled' ? i.value.obs : []),
    ...(nb.status === 'fulfilled' ? nb.value.obs : []),
  ].sort((a, b) => toTime(b.date) - toTime(a.date));
  const problems = [];
  if (e.status === 'rejected') problems.push(`eBird: ${e.reason.message}`);
  if (i.status === 'rejected') problems.push(`iNaturalist: ${i.reason.message}`);
  if (nb.status === 'rejected') problems.push(`NBN Atlas: ${nb.reason.message}`);

  // Map markers
  const markers = all.map((o) => {
    const m = L.marker([o.lat, o.lng], { icon: sightingIcon(o), zIndexOffset: 3000, riseOnHover: true, title: o.place });
    m.bindPopup(() => sightingPopup(o, bird), { closeButton: false, maxWidth: 260 });
    sightingsLayer.addLayer(m);
    return m;
  });

  const box = $('#sightings');
  let filter = 'all';
  const render = () => {
    const shown = all.map((o, idx) => [o, idx]).filter(([o]) => filter === 'all' || o.source === filter);
    markers.forEach((m, idx) => { m.setOpacity(filter === 'all' || all[idx].source === filter ? 1 : 0.15); });
    const nE = all.filter((o) => o.source === 'ebird').length;
    const nI = all.filter((o) => o.source === 'inat').length;
    const nN = all.filter((o) => o.source === 'nbn').length;
    box.innerHTML = (problems.length ? `<p class="small warn">${problems.map(escapeHtml).join('<br>')}</p>` : '')
      + `<p class="small muted bird-note">${nE} eBird location${nE === 1 ? '' : 's'} (last ${ebird.RECENT_DAYS} days) · ${nI} iNaturalist observation${nI === 1 ? '' : 's'} · ${nN} NBN record${nN === 1 ? '' : 's'} (latest of each) · newest first</p>`
      + (shown.length ? shown.slice(0, 120).map(([o, idx]) => sightingRowHtml(o, idx)).join('') : '<p class="muted">No recent sightings found.</p>');
    box.querySelectorAll('.sighting').forEach((row) => row.addEventListener('click', () => {
      const idx = Number(row.dataset.i);
      const o = all[idx];
      map.flyTo([o.lat, o.lng], Math.max(map.getZoom(), 12), { duration: 0.6 });
      map.once('moveend', () => markers[idx].openPopup());
    }));
  };
  panelBody.querySelectorAll('[data-src]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.src;
    panelBody.querySelectorAll('[data-src]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    render();
  }));
  render();
  if (all.length) {
    const bounds = L.latLngBounds(all.map((o) => [o.lat, o.lng]));
    map.flyToBounds(bounds, { maxZoom: 11, duration: 0.8, paddingTopLeft: isPhone() ? [20, 20] : [430, 40], paddingBottomRight: isPhone() ? [20, window.innerHeight * 0.5] : [40, 40] });
  }
}

// ---------- birds in an area (a town, a loch, or a circle) ----------
let areaView = null;   // { area, back }
let areaLayer = null;
let areaTab = 'recent';
const MAX_AREA_HOTSPOTS = 12;

function clearAreaView() {
  areaView = null;
  if (areaLayer) { map.removeLayer(areaLayer); areaLayer = null; }
}

function drawArea(area) {
  if (areaLayer) map.removeLayer(areaLayer);
  const style = { color: '#1a73e8', weight: 2, dashArray: '6 5', fillColor: '#1a73e8', fillOpacity: 0.06, interactive: false };
  const layer = area.type === 'circle' ? L.circle(area.center, { ...style, radius: area.radiusKm * 1000 }) : L.polygon(areas.outline(area), style);
  areaLayer = layer;
  const bounds = area.type === 'circle' ? L.latLng(area.center).toBounds(area.radiusKm * 2000) : L.latLngBounds(areas.outline(area));
  // Add the outline once the fly-to has finished: vectors added mid-animation
  // can be left drawn at the wrong scale.
  map.once('moveend', () => { if (areaLayer === layer) layer.addTo(map); });
  map.flyToBounds(bounds, { duration: 0.7, paddingTopLeft: isPhone() ? [20, 120] : [440, 80], paddingBottomRight: isPhone() ? [20, window.innerHeight * 0.5] : [60, 60] });
}

// Shared wiring for bird rows: ID notes, name -> bird page (with back), photos.
function wireBirdRows(listEl, back) {
  wireIdNotes(listEl);
  listEl.querySelectorAll('[data-open-bird]').forEach((a) => a.addEventListener('click', (ev) => {
    ev.preventDefault();
    const { openBird: sci, code, com } = a.dataset;
    const bird = (code && birdIndex?.birds.find((x) => x.code === code)) || { code: code || null, com, sci };
    showBird(bird, { tab: 'about', back });
  }));
  fillPhotos(listEl).catch(() => {});
}

function latestPerSpecies(obs) {
  const by = new Map();
  for (const o of obs) {
    const k = o.code || o.sci;
    const cur = by.get(k);
    if (!cur || toTime(o.date) > toTime(cur.date)) by.set(k, o);
  }
  return [...by.values()];
}

async function fetchArea(area, tab, inside) {
  const insideHotspots = inside.slice().sort((a, b) => (b.species || 0) - (a.species || 0)).slice(0, MAX_AREA_HOTSPOTS);
  const within = (o) => areas.contains(area, o.lat, o.lng);
  const settle = (ps) => Promise.allSettled(ps);
  const errors = [];
  const val = (r, label) => { if (r.status === 'fulfilled') return r.value; errors.push(`${label}: ${r.reason?.message || 'unavailable'}`); return null; };

  if (tab === 'recent') {
    const [geo, hs, i, nb] = await settle([
      ebird.getGeoRecent(area.center[0], area.center[1], area.radiusKm),
      settle(insideHotspots.map((h) => ebird.getRecent(h.id))),
      inat.recentInArea(area, ebird.RECENT_DAYS),
      nbn.recentInArea(area, ebird.RECENT_DAYS),
    ]);
    const ebirdObs = [...(val(geo, 'eBird')?.obs || []).filter(within)];
    for (const r of (hs.value || [])) if (r.status === 'fulfilled') ebirdObs.push(...r.value.birds);
    const ebirdRows = latestPerSpecies(ebirdObs).map((o) => ({ code: o.code, com: o.com, sci: o.sci, date: o.date, count: o.count }));
    const inatRows = groupRecent((val(i, 'iNaturalist')?.obs || []).filter(within));
    const nbnRows = groupRecent(val(nb, 'NBN Atlas')?.obs || []);
    const rows = mergeBirds(ebirdRows, [{ src: 'inat', rows: inatRows }, { src: 'nbn', rows: nbnRows }]);
    rows.sort((a, b) => b.latest - a.latest);
    return { rows, errors };
  }

  const [hs, geo, i, nbS, nbR] = await settle([
    settle(insideHotspots.map((h) => ebird.getAllSpecies(h.id))),
    ebird.getGeoRecent(area.center[0], area.center[1], area.radiusKm),
    inat.recentInArea(area, null, 2),
    nbn.speciesInArea(area),
    nbn.recentInArea(area, null),
  ]);
  const recentEbird = latestPerSpecies((val(geo, 'eBird')?.obs || []).filter(within));
  const dateOf = new Map(recentEbird.map((o) => [o.code, o.date]));
  const ebirdBy = new Map();
  for (const r of (hs.value || [])) if (r.status === 'fulfilled') for (const b of r.value.birds) ebirdBy.set(b.code, b);
  for (const o of recentEbird) if (!ebirdBy.has(o.code)) ebirdBy.set(o.code, { code: o.code, com: o.com, sci: o.sci, order: 1e9 });
  const ebirdRows = [...ebirdBy.values()].map((b) => ({ ...b, date: dateOf.get(b.code) || null, count: null }));
  const inatRows = groupRecent((val(i, 'iNaturalist')?.obs || []).filter(within));
  const nbnLatest = new Map(groupRecent(val(nbR, 'NBN Atlas')?.obs || []).map((g) => [g.sci, g]));
  const nbnRows = (val(nbS, 'NBN Atlas')?.species || []).map((x) => ({ sci: x.sci, com: nbnLatest.get(x.sci)?.com || '', n: x.count, date: nbnLatest.get(x.sci)?.date || null, url: nbnLatest.get(x.sci)?.url || null }));
  const rows = mergeBirds(ebirdRows, [{ src: 'inat', rows: inatRows }, { src: 'nbn', rows: nbnRows }]);
  rows.sort((a, b) => a.order - b.order || a.com.localeCompare(b.com));
  return { rows, errors: [...new Set(errors)] };
}

async function showArea(area, opts = {}) {
  clearBirdView();
  clearAreaView();
  setSelected(null);
  const back = { label: area.name === 'Around this point' ? 'Back to area' : `Back to ${area.name}`, run: () => showArea(area, opts) };
  const inside = hotspots.filter((h) => areas.contains(area, h.lat, h.lng));
  const how = area.type === 'circle'
    ? `Within ${area.radiusKm < 1 ? `${area.radiusKm * 1000} m` : `${area.radiusKm} km`} of ${area.name === 'Around this point' ? 'this point' : escapeHtml(area.name)}`
    : 'Inside its boundary (OpenStreetMap)';
  openPanel(`
    ${backLinkHtml(opts.back)}
    <h1>${area.name === 'Around this point' ? 'Birds around this point' : `Birds in ${escapeHtml(area.name)}`}</h1>
    <div class="kicker">${how}</div>
    ${area.type === 'circle' ? `<div class="seg radius-seg" role="group" aria-label="Search radius">${areas.RADIUS_OPTIONS.map((r) => `<button type="button" data-radius="${r}" aria-pressed="${r === area.radiusKm}">${r < 1 ? `${r * 1000} m` : `${r} km`}</button>`).join('')}</div>` : ''}
    ${inside.length ? `<details class="area-hotspots"><summary>${inside.length} eBird hotspot${inside.length === 1 ? '' : 's'} in this area</summary><div class="tags">${inside.map((h) => `<button type="button" class="tag tag-btn" data-hs="${escapeHtml(h.id)}">${escapeHtml(h.name)}</button>`).join('')}</div></details>` : ''}
    <section class="birds">
      <div class="bird-tabs" role="tablist">
        <button type="button" role="tab" data-atab="recent" aria-selected="${areaTab === 'recent'}">Last ${ebird.RECENT_DAYS} days</button>
        <button type="button" role="tab" data-atab="all" aria-selected="${areaTab === 'all'}">All recorded</button>
      </div>
      <input type="search" class="bird-filter" id="area-filter" placeholder="Filter birds" aria-label="Filter birds" hidden>
      <div id="area-list" class="bird-list"></div>
    </section>`);
  areaView = { area, back };
  drawArea(area);
  bindBack(opts.back);
  panelBody.querySelectorAll('[data-radius]').forEach((b) => b.addEventListener('click', () => {
    showArea(areas.circleArea(area.name, area.center, Number(b.dataset.radius)), opts);
  }));
  panelBody.querySelectorAll('[data-hs]').forEach((b) => b.addEventListener('click', () => showHotspot(b.dataset.hs, { back, fly: true })));
  const listEl = $('#area-list');
  const filterEl = $('#area-filter');
  filterEl.addEventListener('input', () => {
    const q = filterEl.value.trim().toLowerCase();
    listEl.querySelectorAll('.bird').forEach((r) => { r.hidden = Boolean(q) && !r.dataset.name.includes(q); });
  });
  const stillHere = () => areaView?.area === area && document.body.contains(listEl);

  async function show() {
    const tab = areaTab;
    listEl.innerHTML = '<div class="bird-loading"><span class="spinner"></span>Gathering sightings from eBird, iNaturalist and NBN…</div>';
    filterEl.hidden = true;
    const res = await fetchArea(area, tab, inside);
    if (!stillHere() || areaTab !== tab) return;
    const problems = res.errors.length ? `<p class="small warn">${res.errors.map(escapeHtml).join('<br>')}</p>` : '';
    if (!res.rows.length) {
      listEl.innerHTML = problems + `<p class="muted">${tab === 'recent' ? `No sightings reported here in the last ${ebird.RECENT_DAYS} days. Try "All recorded" or a bigger radius.` : 'No bird records found in this area.'}</p>`;
      return;
    }
    const n = (src) => res.rows.filter((r) => r.sources.some((x) => x.src === src)).length;
    const note = tab === 'recent'
      ? `${res.rows.length} species in the last ${ebird.RECENT_DAYS} days · ${n('ebird')} eBird, ${n('inat')} iNaturalist, ${n('nbn')} NBN · newest first`
      : `${res.rows.length} species · ${n('ebird')} eBird${inside.length ? ` (${Math.min(inside.length, MAX_AREA_HOTSPOTS)} hotspot${inside.length === 1 ? '' : 's'} + recent sightings)` : ' (recent sightings)'}, ${n('inat')} iNaturalist (latest 400), ${n('nbn')} NBN (all years) · field-guide order`;
    listEl.innerHTML = problems + `<p class="small muted bird-note">${note}</p>`
      + res.rows.map((b) => birdRowHtml(b, tab === 'recent' ? 'recent' : 'area')).join('')
      + '<p class="small muted bird-credit">Only sightings placed inside the area are counted: blurred records of sensitive species, and NBN records less precise than about 750 m, are left out.</p>';
    filterEl.hidden = res.rows.length < 15;
    wireBirdRows(listEl, back);
  }
  panelBody.querySelectorAll('[data-atab]').forEach((b) => b.addEventListener('click', () => {
    areaTab = b.dataset.atab;
    panelBody.querySelectorAll('[data-atab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    show();
  }));
  show();
}

// ---------- theme (auto / light / dark) ----------
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
let themePref = ['auto', 'light', 'dark'].includes(store('theme')) ? store('theme') : 'auto';
function applyTheme() {
  const dark = themePref === 'dark' || (themePref === 'auto' && darkQuery.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#202124' : '#ffffff');
  document.querySelectorAll('[data-theme-opt]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeOpt === themePref)));
}
document.querySelectorAll('[data-theme-opt]').forEach((b) => b.addEventListener('click', () => {
  themePref = b.dataset.themeOpt;
  store('theme', themePref);
  applyTheme();
}));
darkQuery.addEventListener?.('change', applyTheme);
applyTheme();

// ---------- settings drawer ----------
const drawer = $('#drawer');
function openDrawer() {
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  $('#scrim').hidden = false;
  const key = ebird.getKey();
  $('#key-input').value = key;
  $('#key-forget').hidden = !key;
  updateHotspotStatus();
}
function closeDrawer() {
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  $('#scrim').hidden = true;
}
$('#menu-btn').addEventListener('click', openDrawer);
$('#drawer-close').addEventListener('click', closeDrawer);
$('#scrim').addEventListener('click', closeDrawer);
$('#app-version').textContent = APP_VERSION;

$('#key-show').addEventListener('click', () => {
  const input = $('#key-input');
  input.type = input.type === 'password' ? 'text' : 'password';
});
$('#key-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const key = $('#key-input').value.trim();
  if (!key) { toast('Paste your eBird API key first.'); return; }
  ebird.setKey(key);
  $('#key-forget').hidden = false;
  await refreshHotspots({ announce: true });
  loadBirdIndex();
});
$('#key-forget').addEventListener('click', () => {
  ebird.setKey('');
  $('#key-input').value = '';
  $('#key-forget').hidden = true;
  toast('Key removed from this device. Saved hotspots stay until you refresh.');
});
$('#hotspot-refresh').addEventListener('click', () => refreshHotspots({ announce: true }));

let hotspotFetchedAt = null;
function updateHotspotStatus(extra) {
  const el = $('#hotspot-status');
  if (extra) { el.textContent = extra; return; }
  if (!hotspots.length) el.textContent = ebird.getKey() ? 'No hotspots loaded yet.' : 'Add your API key above to load hotspots.';
  else el.textContent = `${hotspots.length.toLocaleString('en-GB')} hotspots · updated ${timeAgo(hotspotFetchedAt)}`;
}

let refreshing = null;
function refreshHotspots({ announce = false } = {}) {
  if (refreshing) return refreshing;
  updateHotspotStatus('Updating from eBird…');
  refreshing = (async () => {
    try {
      const fresh = await ebird.fetchHotspots();
      hotspots = fresh.hotspots;
      hotspotFetchedAt = fresh.fetchedAt;
      renderHotspots();
      renderSpots();
      if (announce) toast(`Loaded ${hotspots.length.toLocaleString('en-GB')} eBird hotspots`);
    } catch (err) {
      if (err.kind === 'nokey') {
        if (announce || !hotspots.length) toast(err.message, { label: 'Settings', run: openDrawer });
      } else if (announce || !hotspots.length) {
        toast(err.message, err.kind === 'badkey' ? { label: 'Settings', run: openDrawer } : { label: 'Retry', run: () => refreshHotspots({ announce: true }) });
      }
      console.warn('eBird:', err);
    } finally {
      refreshing = null;
      updateHotspotStatus();
    }
  })();
  return refreshing;
}

async function loadHotspots() {
  const cached = await ebird.getCached();
  if (cached?.hotspots?.length) {
    hotspots = cached.hotspots;
    hotspotFetchedAt = cached.fetchedAt;
    renderHotspots();
    renderSpots();
  }
  if (ebird.isStale(cached)) refreshHotspots();
}
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  if (ebird.isStale(hotspotFetchedAt ? { fetchedAt: hotspotFetchedAt } : null) && ebird.getKey()) refreshHotspots();
  swRegistration?.update().catch(() => {});
});

// Export / import
$('#export-btn').addEventListener('click', async () => {
  try {
    const data = await spots.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `spots-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (err) {
    console.error(err);
    toast('Export failed.');
  }
});
$('#import-btn').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('That file is too big to be a spots export.');
    const data = JSON.parse(await file.text());
    const r = await spots.importMerge(data);
    await reloadSpots();
    const parts = [];
    if (r.added) parts.push(`${r.added} added`);
    if (r.updated) parts.push(`${r.updated} updated`);
    if (r.deleted) parts.push(`${r.deleted} removed`);
    if (r.unchanged) parts.push(`${r.unchanged} already up to date`);
    if (r.invalid) parts.push(`${r.invalid} skipped (invalid)`);
    toast(`Import done: ${parts.join(', ') || 'nothing to import'}.`);
  } catch (err) {
    toast(err instanceof SyntaxError ? 'That file isn\'t valid JSON.' : (err.message || 'Import failed.'));
  }
});

// ---------- service worker (offline + updates) ----------
let swRegistration = null;
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    swRegistration = reg;
    reg.update().catch(() => {});
  }).catch((err) => console.warn('Service worker not registered:', err));
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'app-updated') $('#update-banner').hidden = false;
  });
}
$('#update-reload').addEventListener('click', () => location.reload());

// ---------- start ----------
reloadSpots();
loadHotspots();
loadBirdIndex();

// Exposed for automated tests only.
window.__birdmap = { map, spots, ebird, get hotspots() { return hotspots; }, get mySpots() { return mySpots; }, get birdIndex() { return birdIndex; }, showArea, areas };
