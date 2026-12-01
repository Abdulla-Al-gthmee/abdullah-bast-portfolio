/* Tiny DOM + formatting helpers. Text is always set with textContent / createTextNode,
 * so a fish named "<img onerror=...>" can only ever show up as plain text. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function h(tag, attrs, ...kids) {
    const svg = tag.startsWith('svg:');
    const el = svg ? document.createElementNS(SVG_NS, tag.slice(4)) : document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.setAttribute('class', v);
        else if (k === 'text') el.textContent = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'vars') for (const [n, val] of Object.entries(v)) el.style.setProperty(n, val);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    append(el, kids);
    return el;
  }
  function append(el, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k === null || k === undefined || k === false) continue;
      el.append(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }
  const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  const $ = (sel, scope) => (scope || document).querySelector(sel);
  const $$ = (sel, scope) => Array.from((scope || document).querySelectorAll(sel));

  // ---- numbers: Western digits, thousands separators, fixed decimals
  const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  function money(v, digits) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '0';
    const hasFraction = Math.abs(n - Math.round(n)) > 1e-9;
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: digits === undefined ? (hasFraction ? 2 : 0) : digits, maximumFractionDigits: digits === undefined ? 2 : digits }).format(n);
  }
  const kg = (v) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }).format(Number(v) || 0);
  const kgShort = (v) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(Number(v) || 0);
  const int = (v) => nf0.format(Number(v) || 0);

  let dtf = null;
  try { dtf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Aden', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) { dtf = null; }
  function when(iso) {
    const d = new Date(iso);
    if (!dtf || Number.isNaN(d.getTime())) return String(iso).replace('T', ' ').slice(0, 16);
    const p = Object.fromEntries(dtf.formatToParts(d).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
  }
  const day = (iso) => when(iso).slice(0, 10);

  // ---- toasts
  function toast(message, kind) {
    const box = $('#toasts');
    if (!box) return;
    const t = h('div', { class: 'toast' + (kind === 'err' ? ' err' : ''), role: kind === 'err' ? 'alert' : 'status', text: message });
    box.append(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, kind === 'err' ? 6500 : 4200);
  }

  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const reduceMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  MFM.dom = { h, append, clear, $, $$, money, kg, kgShort, int, when, day, toast, debounce, reduceMotion, SVG_NS };
})(window);
