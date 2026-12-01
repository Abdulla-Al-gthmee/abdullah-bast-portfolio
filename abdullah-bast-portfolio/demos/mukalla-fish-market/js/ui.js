/* Shared UI pieces: icons, panels, forms, dialogs, tables. Everything is built with h(), so text is never parsed as HTML. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  const { h, clear, $, int, money, kg, when, toast } = MFM.dom;

  const ICONS = {
    fish: 'M3 12c3-5 9-6 13-3l5-3-1.5 6 1.5 6-5-3c-4 3-10 2-13-3zM7.5 11.2h.01',
    receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
    users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16.5 4.6a3.3 3.3 0 0 1 0 6.1M18 14.4c2.3.6 3.5 2.5 3.5 5.1',
    chart: 'M4 20V11M10 20V4M16 20v-6M22 20H2',
    list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
    box: 'M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9',
    userplus: 'M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.6 3-6 7-6 1.4 0 2.7.3 3.7.8M18 14v6M15 17h6',
    key: 'M14.5 9.5a4 4 0 1 1-3.6-3.98M10.5 11.5 3 19v2h3v-2h2v-2h2l1.5-1.5M15.5 8.5h.01',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    login: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
    print: 'M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z',
    x: 'M6 6l12 12M18 6 6 18',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    alert: 'M12 4l9.5 16h-19zM12 10v4M12 17h.01',
    shield: 'M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6zM9 12l2 2 4-4',
    store: 'M4 9l1.6-5h12.8L20 9M4 9v11h16V9M4 9a3 3 0 0 0 5.3 1.9A3 3 0 0 0 14.7 10.9 3 3 0 0 0 20 9',
    scale: 'M12 4v16M6 20h12M4 8h16M7 8l-3 7a3 3 0 0 0 6 0zM17 8l-3 7a3 3 0 0 0 6 0z',
    refresh: 'M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7',
    table: 'M3 5h18v14H3zM3 10h18M9 5v14',
    wave: 'M2 8q2.5-3 5 0t5 0 5 0 5 0M2 14q2.5-3 5 0t5 0 5 0 5 0M2 20q2.5-3 5 0t5 0 5 0 5 0',
    eye: 'M2 12s3.6-7 10 -7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  };
  function icon(name, cls) {
    const svg = h('svg:svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', class: cls });
    svg.append(h('svg:path', { d: ICONS[name] || ICONS.fish, fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    return svg;
  }

  const ROLE_AR = { manager: 'مدير السوق', employee: 'موظف', seller: 'بائع', customer: 'عميل', guest: 'زائر' };
  const ROLE_ICON = { manager: 'shield', employee: 'receipt', seller: 'store', customer: 'users', guest: 'eye' };
  const initial = (name) => { const t = String(name || '?').trim(); return (t[0] || '?').toUpperCase(); };

  // ---- layout bits
  function panel(title, sub, tools, ...kids) {
    const head = (title || tools) && h('div', { class: 'panel-head' },
      h('div', null, title && h('h2', { class: 'panel-title', text: title }), sub && h('p', { class: 'panel-sub', text: sub })),
      tools && h('div', { class: 'tools' }, tools));
    return h('section', { class: 'sheet panel' }, head, ...kids);
  }
  function field(label, control, hint, cls) {
    const id = control.id || (control.id = 'f' + Math.random().toString(36).slice(2, 8));
    const labelable = /^(INPUT|SELECT|TEXTAREA|BUTTON|METER|OUTPUT|PROGRESS)$/.test(control.tagName);
    if (!labelable) { control.setAttribute('role', control.getAttribute('role') || 'group'); control.setAttribute('aria-labelledby', id + '-l'); }
    return h('div', { class: 'field' + (cls ? ' ' + cls : '') }, h('label', labelable ? { for: id, text: label } : { id: id + '-l', text: label }), control, hint && h('p', { class: 'hint', text: hint }));
  }
  function input(attrs) { return h('input', Object.assign({ class: 'input' }, attrs)); }
  function select(options, attrs) {
    const s = h('select', Object.assign({ class: 'input' }, attrs));
    options.forEach(([value, label]) => s.append(h('option', { value, text: label })));
    return s;
  }
  function searchBox(placeholder, onInput, label) {
    const i = h('input', { class: 'input', type: 'search', placeholder, 'aria-label': label || placeholder, autocomplete: 'off', enterkeyhint: 'search', spellcheck: 'false' });
    i.addEventListener('input', () => onInput(i.value));
    return h('div', { class: 'search grow' }, icon('search'), i);
  }
  function empty(title, text, ic) {
    return h('div', { class: 'empty' }, icon(ic || 'fish'), h('b', { text: title }), text && h('span', { text }));
  }
  function skeleton(rows) {
    return h('div', { 'aria-hidden': 'true', style: null }, ...Array.from({ length: rows || 3 }, () => h('div', { class: 'skel', vars: { height: '54px', 'margin-block': '8px' } })));
  }
  function stat(label, value, unit, sub, hero) {
    return h('div', { class: 'sheet stat' + (hero ? ' hero' : '') },
      h('div', { class: 'k', text: label }),
      h('div', { class: 'v' }, h('span', { class: 'num', text: value }), unit && h('small', { text: unit })),
      sub && h('div', { class: 's', text: sub }));
  }
  function badge(text, kind) { return h('span', { class: 'badge' + (kind ? ' ' + kind : ''), text }); }

  // ---- button busy state
  async function busy(btn, fn) {
    const label = btn.textContent;
    btn.disabled = true; btn.classList.add('is-busy');
    try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('is-busy'); btn.textContent = label; }
  }

  // ---- dialogs
  function dialog({ title, body, actions, onClose, wide }) {
    const dlg = h('dialog', { class: 'sheet' + (wide ? ' wide' : ''), 'aria-labelledby': 'dt' + Math.random().toString(36).slice(2, 7) });
    const tid = dlg.getAttribute('aria-labelledby');
    const closeBtn = h('button', { class: 'btn btn-quiet btn-icon', type: 'button', 'aria-label': 'إغلاق', onclick: () => dlg.close() }, icon('x'));
    dlg.append(h('div', { class: 'dlg-head' }, h('h2', { id: tid, text: title }), closeBtn), h('div', { class: 'dlg-body' }, body), actions && h('div', { class: 'dlg-foot' }, actions));
    if (wide) dlg.style.setProperty('width', 'min(860px, calc(100vw - 24px))');
    const opener = document.activeElement;
    dlg.addEventListener('close', () => { dlg.remove(); if (onClose) onClose(); if (opener && opener.isConnected && opener.focus) opener.focus(); });
    dlg.addEventListener('click', (e) => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
    });
    document.body.append(dlg);
    dlg.showModal();
    // callers often rearrange the body right after this returns, which would drop focus to <body>;
    // settle focus once they are done
    queueMicrotask(() => {
      if (!dlg.isConnected) return;
      const field = dlg.querySelector('input, select, textarea');
      if (field) { field.focus(); return; }
      if (!dlg.contains(document.activeElement) || document.activeElement === dlg) closeBtn.focus();
    });
    return dlg;
  }

  // ---- tables. columns: {key, label, r (end-aligned), render(row) -> Node|string}
  function table(columns, rows, opts) {
    opts = opts || {};
    const head = h('tr', null, ...columns.map((c) => h('th', { scope: 'col', class: c.r ? 'r' : '', text: c.label })));
    const body = h('tbody', null, ...rows.map((row) => h('tr', null, ...columns.map((c) => {
      const v = c.render ? c.render(row) : row[c.key];
      return h('td', { class: (c.r ? 'r ' : '') + (c.cls || ''), 'data-label': c.label }, v);
    }))));
    const t = h('table', { class: 'tbl' }, opts.caption && h('caption', { class: 'sr-only', text: opts.caption }), h('thead', null, head), body, opts.foot);
    return h('div', { class: 'tbl-wrap' }, t);
  }
  const num = (v) => h('span', { class: 'num', text: v });

  // ---- CSV (RFC 4180, BOM for Excel Arabic, neutralise spreadsheet formulas)
  function csv(filename, headers, rows) {
    const esc = (v) => {
      let s = v === null || v === undefined ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const text = '﻿' + [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = h('a', { href: url, download: filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  MFM.ui = { icon, ICONS, ROLE_AR, ROLE_ICON, initial, panel, field, input, select, searchBox, empty, skeleton, stat, badge, busy, dialog, table, num, csv };
})(window);
