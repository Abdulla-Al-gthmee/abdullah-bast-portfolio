/* Charts: plain SVG, built from the dataviz rules - one axis, thin marks with a rounded data end, 2px gaps between fills,
 * direct value labels, a tooltip on hover/focus, a legend whenever there are two series, and a table view for every chart.
 * Series colours were run through validate_palette.js (light): #0e8fa0 / #d9822b pass lightness, chroma and CVD separation. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  const { h, clear, int, money, kgShort } = MFM.dom;
  const COLORS = { a: '#0e8fa0', b: '#d9822b', ink: '#0f232b', mute: '#566d75' };
  const SVGN = (tag, attrs, ...kids) => h('svg:' + tag, attrs, ...kids);

  function compact(n) {
    const v = Math.abs(n);
    if (v >= 1e6) return (n / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '') + ' مليون';
    if (v >= 1e3) return (n / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, '') + ' ألف';
    return String(Math.round(n));
  }
  const niceMax = (v) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); const f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };

  /** Draw into host at its current width and again whenever the width changes (keeps text at a readable size on phones). */
  function mount(host, draw) {
    let last = 0;
    const run = () => {
      const w = Math.max(280, Math.floor(host.clientWidth || 560));
      if (Math.abs(w - last) < 6) return;
      last = w;
      const prev = host.querySelector('.tip');
      clear(host);
      draw(w, host);
      if (prev) prev.remove();
    };
    run();
    if ('ResizeObserver' in root) { const ro = new ResizeObserver(MFM.dom.debounce(run, 120)); ro.observe(host); host._ro = ro; }
    return host;
  }

  function tooltip(host) {
    const tip = h('div', { class: 'tip', role: 'presentation' });
    host.append(tip);
    return {
      show(x, y, title, lines) {
        clear(tip).append(h('b', { text: title }), ...lines.map((l) => h('div', null, l)));
        tip.classList.add('on');
        const w = tip.offsetWidth, hh = tip.offsetHeight, hw = host.clientWidth;
        tip.style.setProperty('left', Math.max(0, Math.min(hw - w, x - w / 2)) + 'px');
        tip.style.setProperty('top', Math.max(0, y - hh - 12) + 'px');
      },
      hide() { tip.classList.remove('on'); },
    };
  }

  function barPath(x, y, w, hgt, r, side) {   // rounded only on the data end; side 'l' = data end on the left
    r = Math.min(r, w / 2, hgt / 2);
    if (side === 'l') return `M${x + w} ${y}H${x + r}Q${x} ${y} ${x} ${y + r}V${y + hgt - r}Q${x} ${y + hgt} ${x + r} ${y + hgt}H${x + w}Z`;
    return `M${x} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + hgt - r}Q${x + w} ${y + hgt} ${x + w - r} ${y + hgt}H${x}Z`;
  }

  /** Horizontal bars, one series. rows: [{name, value, sub?}] */
  function barH(host, rows, o) {
    o = o || {};
    const fmt = o.fmt || ((v) => money(v, 0));
    host.classList.add('chart');
    mount(host, (W) => {
      const rowH = 36, bar = 20, padT = 4, labelW = Math.min(150, Math.max(78, Math.max(...rows.map((r) => r.name.length)) * 8.2)), valW = 104;
      const x0 = valW, x1 = W - labelW - 10, H = padT + rows.length * rowH + 4;
      const max = Math.max(1, ...rows.map((r) => r.value));
      const svg = SVGN('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.aria || o.title || 'مخطط أعمدة' });
      const tip = tooltip(host);
      rows.forEach((r, i) => {
        const y = padT + i * rowH, len = Math.max(2, (r.value / max) * (x1 - x0)), bx = x1 - len;
        const g = SVGN('g');
        g.append(SVGN('text', { x: W, y: y + rowH / 2 + 4.5, 'text-anchor': 'end' }, r.name));
        const path = SVGN('path', { d: barPath(bx, y + (rowH - bar) / 2, len, bar, 4, 'l'), fill: COLORS.a, class: 'bar' });
        g.append(path);
        g.append(SVGN('text', { x: bx - 8, y: y + rowH / 2 + 4.5, 'text-anchor': 'end', class: 'val' }, fmt(r.value)));
        const hit = SVGN('rect', { x: 0, y, width: W, height: rowH, class: 'hit', tabindex: '0', role: 'img', 'aria-label': `${r.name}: ${fmt(r.value)}` });
        const on = () => { host.classList.add('has-focus'); path.classList.add('on'); tip.show(bx + len / 2, y, r.name, [h('span', { class: 'num', text: fmt(r.value) + (o.unit ? ' ' + o.unit : '') }), r.sub && h('span', { text: r.sub })]); };
        const off = () => { host.classList.remove('has-focus'); path.classList.remove('on'); tip.hide(); };
        hit.addEventListener('pointerenter', on); hit.addEventListener('pointerleave', off); hit.addEventListener('focus', on); hit.addEventListener('blur', off);
        g.append(hit);
        svg.append(g);
      });
      host.prepend(svg);
    });
    return host;
  }

  /** Horizontal stacked bars: two series that add up to a whole. rows: [{name, a, b}] */
  function stacked(host, rows, o) {
    o = o || {};
    const sA = o.a || 'المتبقي', sB = o.b || 'المباع', unit = o.unit || 'كجم';
    host.classList.add('chart');
    mount(host, (W) => {
      const rowH = 38, bar = 20, padT = 4, labelW = Math.min(110, Math.max(70, Math.max(...rows.map((r) => r.name.length)) * 8.2)), valW = 70;
      const x0 = valW, x1 = W - labelW - 10, H = padT + rows.length * rowH + 4;
      const max = Math.max(1, ...rows.map((r) => r.a + r.b));
      const svg = SVGN('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.aria || 'المخزون: المتبقي والمباع لكل سمكة' });
      const tip = tooltip(host);
      rows.forEach((r, i) => {
        const y = padT + i * rowH + (rowH - bar) / 2, total = r.a + r.b, full = (total / max) * (x1 - x0);
        const wa = total ? (r.a / total) * full : 0, wb = full - wa, gap = wa > 3 && wb > 3 ? 2 : 0;
        const g = SVGN('g');
        g.append(SVGN('text', { x: W, y: y + bar / 2 + 4.5, 'text-anchor': 'end' }, r.name));
        const pa = wa > 0 && SVGN('path', { d: barPath(x1 - wa, y, wa, bar, 0, 'l'), fill: COLORS.a, class: 'bar' });
        // the data end (left) is rounded on whichever segment sits there
        const pb = wb > 0 && SVGN('path', { d: barPath(x1 - wa - wb, y, wb - gap, bar, 4, 'l'), fill: COLORS.b, class: 'bar' });
        if (pa) { if (!pb) pa.setAttribute('d', barPath(x1 - wa, y, wa, bar, 4, 'l')); g.append(pa); }
        if (pb) g.append(pb);
        g.append(SVGN('text', { x: x1 - full - 8, y: y + bar / 2 + 4.5, 'text-anchor': 'end', class: 'val' }, kgShort(r.a)));
        const hit = SVGN('rect', { x: 0, y: y - 9, width: W, height: rowH, class: 'hit', tabindex: '0', role: 'img', 'aria-label': `${r.name}: ${sA} ${kgShort(r.a)} ${unit}، ${sB} ${kgShort(r.b)} ${unit}` });
        const on = () => { host.classList.add('has-focus'); [pa, pb].forEach((p) => p && p.classList.add('on')); tip.show(x1 - full / 2, y - 6, r.name, [h('span', { class: 'num', text: `${sA}: ${kgShort(r.a)} ${unit}` }), h('span', { class: 'num', text: `${sB}: ${kgShort(r.b)} ${unit}` })]); };
        const off = () => { host.classList.remove('has-focus'); [pa, pb].forEach((p) => p && p.classList.remove('on')); tip.hide(); };
        hit.addEventListener('pointerenter', on); hit.addEventListener('pointerleave', off); hit.addEventListener('focus', on); hit.addEventListener('blur', off);
        g.append(hit);
        svg.append(g);
      });
      host.prepend(svg);
      host.append(h('div', { class: 'legend' }, h('span', null, h('i', { vars: { background: COLORS.a } }), sA), h('span', null, h('i', { vars: { background: COLORS.b } }), sB)));
    });
    return host;
  }

  /** One line with a soft area. pts: [{label, value}] */
  function line(host, pts, o) {
    o = o || {};
    const fmt = o.fmt || ((v) => money(v, 0));
    host.classList.add('chart');
    mount(host, (W) => {
      const H = o.height || 240, L = 52, R = 14, T = 16, B = 30, iw = W - L - R, ih = H - T - B;
      const max = niceMax(Math.max(1, ...pts.map((p) => p.value)));
      const xAt = (i) => (pts.length === 1 ? L + iw / 2 : L + (i / (pts.length - 1)) * iw);
      const yAt = (v) => T + ih - (v / max) * ih;
      const svg = SVGN('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': o.aria || o.title || 'مخطط خطي' });
      const gid = 'ar' + Math.random().toString(36).slice(2, 7);
      svg.append(SVGN('defs', null, SVGN('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 }, SVGN('stop', { offset: 0, 'stop-color': COLORS.a, 'stop-opacity': '.28' }), SVGN('stop', { offset: 1, 'stop-color': COLORS.a, 'stop-opacity': '0' }))));
      for (let i = 0; i <= 4; i++) {
        const v = (max / 4) * i, y = yAt(v);
        svg.append(SVGN('line', { x1: L, x2: W - R, y1: y, y2: y, class: i === 0 ? 'axis' : 'grid' }));
        svg.append(SVGN('text', { x: L - 8, y: y + 4, 'text-anchor': 'end' }, compact(v)));
      }
      const step = Math.max(1, Math.ceil(pts.length / Math.max(2, Math.floor(iw / 76))));
      pts.forEach((p, i) => { if (i % step === 0 || i === pts.length - 1) svg.append(SVGN('text', { x: xAt(i), y: H - 8, 'text-anchor': 'middle' }, p.label.slice(5))); });
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)} ${yAt(p.value).toFixed(1)}`).join('');
      if (pts.length > 1) svg.append(SVGN('path', { d: `${d}L${xAt(pts.length - 1)} ${yAt(0)}L${xAt(0)} ${yAt(0)}Z`, fill: `url(#${gid})` }));
      svg.append(SVGN('path', { d, fill: 'none', stroke: COLORS.a, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      const cross = SVGN('line', { y1: T, y2: T + ih, stroke: 'rgba(15,35,43,.3)', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0 });
      const dot = SVGN('circle', { r: 5, fill: COLORS.a, stroke: '#f4f9fa', 'stroke-width': 2, opacity: 0 });
      const last = pts.length - 1;
      const endDot = SVGN('circle', { cx: xAt(last), cy: yAt(pts[last].value), r: 4.5, fill: COLORS.a, stroke: '#f4f9fa', 'stroke-width': 2 });
      svg.append(cross, endDot, dot);
      const tip = tooltip(host);
      const hit = SVGN('rect', { x: L - 6, y: T - 6, width: iw + 12, height: ih + 12, class: 'hit' });
      const move = (e) => {
        const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * (W / r.width);
        let best = 0; pts.forEach((p, i) => { if (Math.abs(xAt(i) - px) < Math.abs(xAt(best) - px)) best = i; });
        const x = xAt(best), y = yAt(pts[best].value);
        cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('opacity', 1);
        dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('opacity', 1);
        tip.show(x * (r.width / W), y * (r.height / H), pts[best].label, [h('span', { class: 'num', text: fmt(pts[best].value) + (o.unit ? ' ' + o.unit : '') }), pts[best].sub && h('span', { text: pts[best].sub })]);
      };
      hit.addEventListener('pointermove', move);
      hit.addEventListener('pointerleave', () => { cross.setAttribute('opacity', 0); dot.setAttribute('opacity', 0); tip.hide(); });
      svg.append(hit);
      host.prepend(svg);
    });
    return host;
  }

  /** Chart | table switch. Returns a node holding both. */
  function withTable(chartHost, tableNode) {
    const wrap = h('div', null);
    const bC = h('button', { type: 'button', 'aria-pressed': 'true', text: 'مخطط' });
    const bT = h('button', { type: 'button', 'aria-pressed': 'false', text: 'جدول' });
    const set = (t) => { bC.setAttribute('aria-pressed', String(!t)); bT.setAttribute('aria-pressed', String(t)); chartHost.classList.toggle('chart-hidden', t); tableNode.classList.toggle('chart-hidden', !t); if (!t) { chartHost.dispatchEvent(new Event('mfm:show')); } };
    bC.addEventListener('click', () => set(false)); bT.addEventListener('click', () => set(true));
    tableNode.classList.add('chart-hidden');
    wrap.append(chartHost, tableNode);
    return { node: wrap, toggle: h('div', { class: 'seg', role: 'group', 'aria-label': 'طريقة العرض' }, bC, bT) };
  }

  MFM.charts = { COLORS, barH, stacked, line, withTable, compact };
})(window);
