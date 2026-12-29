// Minimal i18n: one JSON file per language in /locales, keys looked up with
// dotted paths ("services.items.0.title"), {placeholders} interpolated.
//
// Language choice order: ?lang= in the URL > saved preference > browser language > English.
// English is always loaded as the base, so a key missing in another language falls back to it.

import { applyEmailLinks } from './contact.js?v=__BUILD__';

// __BUILD__ is replaced with the commit id on deploy (see .github/workflows/deploy.yml),
// so browsers fetch fresh files after every update instead of using a stale cache.
export const BUILD = '__BUILD__';

export const LANGUAGES = { en: 'English', fr: 'Français' };
// How each language writes dates.
const LOCALES = { en: 'en-CA', fr: 'fr-CA' };
const DEFAULT = 'en';
// The public address of the site, for canonical links.
const ORIGIN = 'https://nordciel.com';
const STORAGE_KEY = 'nordciel.lang';

let base = {};
let dict = {};
let lang = DEFAULT;
const listeners = new Set();

const cache = {};
async function load(code) {
  if (!cache[code]) {
    cache[code] = fetch(new URL(`locales/${code}.json?v=${BUILD}`, import.meta.url)).then((r) => {
      if (!r.ok) throw new Error(`Locale ${code}: HTTP ${r.status}`);
      return r.json();
    });
  }
  return cache[code];
}

function lookup(obj, key) {
  return key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function detect() {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  if (fromUrl && LANGUAGES[fromUrl]) return fromUrl;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && LANGUAGES[saved]) return saved;
  } catch { /* storage unavailable */ }
  const nav = (navigator.languages || [navigator.language || '']).map((l) => l.slice(0, 2).toLowerCase());
  return nav.find((l) => LANGUAGES[l]) || DEFAULT;
}

/** Translate a key. Returns arrays/objects as-is (for lists of cards). */
export function t(key, params) {
  let v = lookup(dict, key);
  if (v === undefined) v = lookup(base, key);
  if (v === undefined) return key;
  if (typeof v === 'string') {
    const all = { year: new Date().getFullYear(), ...params };
    v = v.replace(/\{(\w+)\}/g, (m, k) => (k in all ? all[k] : m));
  }
  return v;
}

export function getLang() { return lang; }

/** A YYYY-MM-DD date written out in the current language, e.g. "December 2, 2026". */
export function formatDate(iso) {
  return new Intl.DateTimeFormat(LOCALES[lang] || LOCALES[DEFAULT], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T00:00:00Z`));
}

/** Fill [data-i18n] text, [data-i18n-attr="attr:key;attr2:key2"] attributes and <time data-i18n-date> dates. */
export function applyDom(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    el.dataset.i18nAttr.split(';').forEach((pair) => {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key) el.setAttribute(attr, t(key));
    });
  });
  root.querySelectorAll('time[data-i18n-date]').forEach((el) => {
    el.textContent = formatDate(el.getAttribute('datetime'));
  });
  root.querySelectorAll('[data-lang-switch]').forEach((el) => {
    const other = Object.keys(LANGUAGES).find((l) => l !== lang);
    el.textContent = other.toUpperCase();
    el.setAttribute('lang', other);
    el.setAttribute('aria-label', LANGUAGES[other]);
    el.href = withLang(other);
  });
  applyEmailLinks(root);
  updateCanonical();
}

/**
 * Tell search engines the one address of this page in this language, whatever
 * address it was opened at (/index.html, /careers, ?utm_source=...). It is set here
 * and not in the HTML because ?lang=fr is served the same file as English:
 * a fixed link there would call the French page a copy of the English one.
 */
function updateCanonical() {
  let path = location.pathname.replace(/\/index(\.html)?$/, '/');
  if (!path.endsWith('/') && !path.endsWith('.html')) path += '.html';
  const href = ORIGIN + path + (lang === DEFAULT ? '' : `?lang=${lang}`);
  let link = document.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.append(link);
  }
  link.href = href;
  document.querySelector('meta[property="og:url"]')?.setAttribute('content', href);
}

function withLang(code) {
  const u = new URL(location.href);
  if (code === DEFAULT) u.searchParams.delete('lang'); else u.searchParams.set('lang', code);
  return u.pathname + u.search + u.hash;
}

export async function setLang(code, { remember = true } = {}) {
  if (!LANGUAGES[code]) code = DEFAULT;
  dict = code === DEFAULT ? base : await load(code);
  lang = code;
  if (remember) { try { localStorage.setItem(STORAGE_KEY, code); } catch { /* ignore */ } }
  history.replaceState(null, '', withLang(code));
  applyDom();
  listeners.forEach((fn) => fn(code));
}

export function onLangChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let started;
/** Load the language and fill the page. Safe to call from several scripts: it runs once. */
export function initI18n() { return (started ??= start()); }

async function start() {
  base = await load(DEFAULT);
  const code = detect();
  try {
    dict = code === DEFAULT ? base : await load(code);
    lang = code;
  } catch {
    dict = base;
    lang = DEFAULT;
  }
  applyDom();
  // Plain links with data-lang-switch switch language without a reload.
  document.querySelectorAll('[data-lang-switch]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      setLang(Object.keys(LANGUAGES).find((l) => l !== lang));
    });
  });
  return lang;
}
