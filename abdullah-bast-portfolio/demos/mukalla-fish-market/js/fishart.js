/* Fish drawings: layered SVG (gradient body, scale texture, shading, fin rays, gill plate, glass eye).
 * The database keeps English names; fish_names_ar.json only decorates them and may point to a real photo. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  const { h, SVG_NS } = MFM.dom;

  const SHAPES = {
    tuna:    { body: 'M14 52C44 22 118 20 156 46L162 50L156 54C118 80 44 82 14 52Z', tail: [[150, 50], [194, 22], [184, 50], [194, 78]], dorsal: [[72, 30], [86, 11], [108, 30]], anal: [[72, 71], [86, 88], [104, 72]], eye: [38, 47], gill: 52 },
    grouper: { body: 'M12 56C20 22 100 8 150 40L158 48L150 62C110 94 28 92 12 56Z', tail: [[146, 50], [190, 30], [184, 52], [190, 74]], dorsal: [[44, 19], [84, 1], [128, 31]], anal: [[76, 84], [92, 96], [112, 86]], eye: [36, 45], gill: 52 },
    sardine: { body: 'M12 50C44 36 126 36 164 47L170 50L164 53C126 64 44 64 12 50Z', tail: [[160, 50], [196, 28], [187, 50], [196, 72]], dorsal: [[90, 40], [100, 26], [116, 40]], anal: [[96, 61], [104, 72], [118, 61]], eye: [31, 47], gill: 44 },
    oval:    { body: 'M24 50C32 14 112 8 146 38C156 44 156 56 146 62C112 92 32 86 24 50Z', tail: [[142, 50], [190, 26], [182, 50], [190, 74]], dorsal: [[54, 24], [82, 4], [124, 27]], anal: [[68, 79], [88, 94], [116, 78]], eye: [47, 44], gill: 56 },
    jack:    { body: 'M12 50C38 10 108 12 146 44L152 50L146 56C108 88 38 90 12 50Z', tail: [[142, 50], [194, 20], [178, 50], [194, 80]], dorsal: [[66, 25], [82, 5], [114, 26]], anal: [[66, 77], [82, 94], [108, 76]], eye: [35, 46], gill: 46 },
    long:    { body: 'M8 50C40 37 120 37 166 47L173 50L166 53C120 63 40 63 8 50Z', tail: [[162, 50], [198, 29], [189, 50], [198, 71]], dorsal: [[86, 40], [96, 27], [116, 40]], anal: [[100, 61], [108, 71], [124, 61]], eye: [29, 47], gill: 42 },
  };
  const KINDS = Object.keys(SHAPES);

  // back, belly, fin
  const KNOWN = {
    thamad:  { ar: 'ثمد',   kind: 'jack',    back: '#3f7ea6', belly: '#eaf2f1', fin: '#e9ae4f', deco: 'bars' },
    deirak:  { ar: 'ديرك',  kind: 'long',    back: '#24607f', belly: '#dcedf0', fin: '#6fb9cc', deco: 'bars' },
    tuna:    { ar: 'تونة',  kind: 'tuna',    back: '#17406a', belly: '#d4e3ec', fin: '#f0bd45', deco: 'finlets' },
    bayad:   { ar: 'بياض',  kind: 'long',    back: '#9fb2ad', belly: '#f4f7f1', fin: '#c4d1cb', deco: 'line' },
    hamour:  { ar: 'هامور', kind: 'grouper', back: '#8a5438', belly: '#dfc3a2', fin: '#6a4231', deco: 'spots' },
    sardine: { ar: 'سردين', kind: 'sardine', back: '#2b6590', belly: '#f0f7f8', fin: '#8fbad0', deco: 'stripe' },
    safi:    { ar: 'صافي',  kind: 'oval',    back: '#c79c34', belly: '#f6e9b6', fin: '#b0812e', deco: 'line' },
    shaari:  { ar: 'شعري',  kind: 'oval',    back: '#c0675a', belly: '#f2d9cb', fin: '#a24f45', deco: 'spots' },
    jahsh:   { ar: 'جحش',   kind: 'jack',    back: '#5d7284', belly: '#e8eef1', fin: '#8b9cab', deco: 'line' },
    baga:    { ar: 'باقا',  kind: 'oval',    back: '#6c9450', belly: '#e3edcd', fin: '#527a3d', deco: 'spots' },
  };
  const SPARE = ['#3f7ea6', '#c0675a', '#6c9450', '#c79c34', '#8a5438', '#76699f', '#38918d'];
  let overrides = {};

  async function load() {
    try {
      const res = await fetch('fish_names_ar.json', { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = await res.json();
      overrides = {};
      for (const [k, v] of Object.entries(data)) if (!k.startsWith('_') && v && typeof v === 'object') overrides[k.toLowerCase()] = v;
    } catch (e) { /* optional file */ }
  }

  function info(fish) {
    const key = String(fish.name || '').trim().toLowerCase();
    const base = KNOWN[key] || (() => {
      const i = Math.abs(Number(fish.fish_id) || 0);
      const back = SPARE[i % SPARE.length];
      return { ar: null, kind: KINDS[i % KINDS.length], back, belly: '#eef3f2', fin: back, deco: ['line', 'spots', 'bars', 'stripe'][i % 4] };
    })();
    const o = overrides[key] || {};
    const kind = KINDS.includes(o.kind) ? o.kind : base.kind;
    const photo = typeof o.photo === 'string' && /^[\w.-]{1,80}\.(jpe?g|png|webp)$/i.test(o.photo) ? o.photo : null;
    return { id: fish.fish_id, ar: (typeof o.ar === 'string' && o.ar.trim()) || base.ar || fish.name, en: fish.name, kind, back: o.back || base.back, belly: o.belly || base.belly, fin: o.fin || base.fin, deco: base.deco, photo };
  }

  // ---- colour helpers
  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const toHex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
  const shade = (c, f) => toHex(hex(c).map((v) => v * f));

  let uid = 0;
  const el = (tag, attrs, parent) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
    if (parent) parent.append(n);
    return n;
  };
  const poly = (pts) => 'M' + pts.map((p) => p.join(' ')).join('L') + 'Z';
  // a swept fin: concave leading edge, gently convex trailing edge
  const finPath = (p) => { const [a, b, c] = p, k = b[1] < 50 ? 1 : -1;
    return `M${a[0]} ${a[1]}Q${a[0] + (b[0] - a[0]) * .18} ${b[1] + (a[1] - b[1]) * .5} ${b[0]} ${b[1]}Q${b[0] + (c[0] - b[0]) * .95} ${b[1] + (c[1] - b[1]) * .28 + k * 0} ${c[0]} ${c[1]}Z`; };
  function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  function draw(fish) {
    const f = typeof fish.kind === 'string' && fish.back ? fish : info(fish);
    const S = SHAPES[f.kind], n = ++uid, id = (s) => `fa${n}${s}`;
    const svg = el('svg', { viewBox: '0 0 200 100', 'aria-hidden': 'true', focusable: 'false', class: 'fish-svg' });
    const defs = el('defs', null, svg);

    const g1 = el('linearGradient', { id: id('b'), x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    [[0, shade(f.back, .72)], [.2, f.back], [.5, mix(f.back, f.belly, .32)], [.64, mix(f.back, f.belly, .78)], [1, f.belly]].forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, g1));
    const g2 = el('linearGradient', { id: id('f'), x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
    el('stop', { offset: 0, 'stop-color': shade(f.fin, .8) }, g2); el('stop', { offset: 1, 'stop-color': f.fin, 'stop-opacity': '.82' }, g2);
    const g3 = el('linearGradient', { id: id('s'), x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    el('stop', { offset: 0, 'stop-color': '#04141c', 'stop-opacity': '.38' }, g3); el('stop', { offset: .42, 'stop-color': '#04141c', 'stop-opacity': '0' }, g3);
    el('stop', { offset: .8, 'stop-color': '#04141c', 'stop-opacity': '0' }, g3); el('stop', { offset: 1, 'stop-color': '#04141c', 'stop-opacity': '.16' }, g3);
    const g4 = el('radialGradient', { id: id('e'), cx: '.45', cy: '.4', r: '.65' }, defs);
    el('stop', { offset: 0, 'stop-color': '#fff3c4' }, g4); el('stop', { offset: .55, 'stop-color': '#d79a2a' }, g4); el('stop', { offset: 1, 'stop-color': '#6b4310' }, g4);
    const g5 = el('linearGradient', { id: id('h'), x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
    el('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': '0' }, g5); el('stop', { offset: .45, 'stop-color': '#fff', 'stop-opacity': '.5' }, g5); el('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': '0' }, g5);
    const pat = el('pattern', { id: id('p'), width: '7', height: '6', patternUnits: 'userSpaceOnUse' }, defs);
    el('path', { d: 'M-3.5 3Q0-3 3.5 3M3.5 3Q7-3 10.5 3M0 6Q3.5 0 7 6', fill: 'none', stroke: '#fff', 'stroke-opacity': '.3', 'stroke-width': '.7' }, pat);
    el('path', { d: 'M-3.5 3.6Q0-2.4 3.5 3.6M3.5 3.6Q7-2.4 10.5 3.6M0 6.6Q3.5 .6 7 6.6', fill: 'none', stroke: '#000', 'stroke-opacity': '.1', 'stroke-width': '.7' }, pat);
    const clip = el('clipPath', { id: id('c') }, defs);
    el('path', { d: S.body }, clip);
    const blur = el('filter', { id: id('x'), x: '-20%', y: '-80%', width: '140%', height: '260%' }, defs);
    el('feGaussianBlur', { stdDeviation: '2.4' }, blur);

    // fins first so the body overlaps their roots
    const tail = el('g', { class: 'tail' }, svg);
    el('path', { d: poly(S.tail), fill: `url(#${id('f')})`, stroke: shade(f.fin, .6), 'stroke-opacity': '.5', 'stroke-width': '.7', 'stroke-linejoin': 'round' }, tail);
    const [tb, ...tt] = S.tail;
    const rays = tt.flatMap((p, i) => (i < tt.length - 1 ? [p, [(p[0] + tt[i + 1][0]) / 2, (p[1] + tt[i + 1][1]) / 2]] : [p]));
    rays.forEach((p) => el('line', { x1: tb[0] + 2, y1: tb[1], x2: p[0] - .6, y2: p[1], stroke: '#04141c', 'stroke-opacity': '.2', 'stroke-width': '.6' }, tail));
    [['dorsal', S.dorsal], ['anal', S.anal]].forEach(([cls, pts]) => {
      const gf = el('g', { class: cls }, svg);
      el('path', { d: finPath(pts), fill: f.fin, 'fill-opacity': '.86', stroke: shade(f.fin, .6), 'stroke-opacity': '.5', 'stroke-width': '.7', 'stroke-linejoin': 'round' }, gf);
      for (let i = 1; i <= 4; i++) { const t = i / 5; el('line', { x1: pts[0][0] + (pts[2][0] - pts[0][0]) * t, y1: pts[0][1] + (pts[2][1] - pts[0][1]) * t, x2: pts[1][0] + (t - .5) * 6, y2: pts[1][1] + (pts[1][1] < 50 ? 1.5 : -1.5), stroke: '#04141c', 'stroke-opacity': '.22', 'stroke-width': '.55' }, gf); }
    });
    if (f.deco === 'finlets') {
      [[117, 27], [124, 31], [131, 35], [138, 39], [145, 43]].forEach(([x, y]) => {
        el('path', { d: `M${x} ${y + 1}L${x + 7} ${y + 2}L${x + 2.5} ${y - 5}Z`, fill: '#f2c14e', stroke: '#9a7114', 'stroke-width': '.4', 'stroke-opacity': '.6' }, svg);
        el('path', { d: `M${x} ${99 - y}L${x + 7} ${98 - y}L${x + 2.5} ${105 - y}Z`, fill: '#f2c14e', stroke: '#9a7114', 'stroke-width': '.4', 'stroke-opacity': '.6' }, svg);
      });
    }

    el('path', { d: S.body, fill: `url(#${id('b')})` }, svg);
    const inside = el('g', { 'clip-path': `url(#${id('c')})` }, svg);
    el('rect', { x: '0', y: '0', width: '200', height: '100', fill: `url(#${id('p')})`, opacity: '.62' }, inside);

    const rand = rng(Number(f.id) || 7);
    if (f.deco === 'bars') {
      for (let i = 0; i < 6; i++) { const x = 48 + i * 15; el('path', { d: `M${x} 4L${x + 7} 4L${x + 12} 62L${x + 5} 62Z`, fill: shade(f.back, .45), opacity: '.3' }, inside); }
    } else if (f.deco === 'spots') {
      for (let i = 0; i < 34; i++) { const x = 40 + rand() * 108, y = 24 + rand() * 40, r = 1 + rand() * 2.4; el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: r.toFixed(1), fill: rand() > .35 ? shade(f.back, .5) : mix(f.back, f.belly, .55), opacity: (.3 + rand() * .25).toFixed(2) }, inside); }
    } else if (f.deco === 'stripe') {
      el('path', { d: `M${S.gill} 49Q96 46 160 50L160 54Q96 51 ${S.gill} 54Z`, fill: '#e8f4f6', opacity: '.55' }, inside);
      for (let i = 0; i < 6; i++) el('circle', { cx: 46 + i * 4.2, cy: 40 + (i % 2) * 2.2, r: '1.1', fill: '#0a2a3d', opacity: '.55' }, inside);
    } else if (f.deco === 'line') {
      el('path', { d: `M${S.gill} 48Q96 45 160 50`, fill: 'none', stroke: shade(f.back, .55), 'stroke-opacity': '.35', 'stroke-width': '1.6' }, inside);
    }
    el('rect', { x: '0', y: '0', width: '200', height: '100', fill: `url(#${id('s')})` }, inside);
    el('ellipse', { cx: '92', cy: '35', rx: '52', ry: '6', fill: `url(#${id('h')})`, filter: `url(#${id('x')})`, opacity: '.75' }, inside);
    el('path', { d: `M${S.gill + 8} 50Q96 47.5 150 50`, fill: 'none', stroke: '#04141c', 'stroke-opacity': '.16', 'stroke-width': '.8' }, inside);

    // gill plate, mouth, pectoral fin
    const [ex, ey] = S.eye, gx = S.gill;
    el('path', { d: `M${gx} ${ey - 12}Q${gx + 7} 50 ${gx} ${ey + 22}`, fill: 'none', stroke: '#04141c', 'stroke-opacity': '.34', 'stroke-width': '1.5', 'stroke-linecap': 'round' }, svg);
    el('path', { d: `M${gx + 1.8} ${ey - 11}Q${gx + 8.8} 50 ${gx + 1.8} ${ey + 21}`, fill: 'none', stroke: '#fff', 'stroke-opacity': '.34', 'stroke-width': '1', 'stroke-linecap': 'round' }, svg);
    const bx = parseFloat(S.body.slice(1));
    el('path', { d: `M${bx + .5} 52Q${bx + 6} 55 ${bx + 11} 54.5`, fill: 'none', stroke: '#04141c', 'stroke-opacity': '.5', 'stroke-width': '1.1', 'stroke-linecap': 'round' }, svg);
    el('path', { d: `M${gx + 5} 56Q${gx + 20} 53 ${gx + 24} 64Q${gx + 12} 66 ${gx + 5} 56Z`, fill: f.fin, 'fill-opacity': '.8', stroke: shade(f.fin, .55), 'stroke-opacity': '.45', 'stroke-width': '.6' }, svg);

    // eye
    el('circle', { cx: ex, cy: ey, r: '6.2', fill: '#04141c', 'fill-opacity': '.4' }, svg);
    el('circle', { cx: ex, cy: ey, r: '4.9', fill: `url(#${id('e')})`, stroke: '#04141c', 'stroke-width': '.9' }, svg);
    el('circle', { cx: ex, cy: ey, r: '2.3', fill: '#05090c' }, svg);
    el('circle', { cx: ex - 1.5, cy: ey - 1.7, r: '1', fill: '#fff', 'fill-opacity': '.95' }, svg);
    return svg;
  }

  /** The framed picture used by cards: a real photo when one is configured, otherwise the drawing. */
  function art(fish, cls) {
    const f = info(fish);
    const box = h('div', { class: 'fish-art' + (cls ? ' ' + cls : '') });
    const fallback = () => { box.replaceChildren(draw(f)); };
    if (f.photo) {
      const img = h('img', { src: 'media/fish/' + f.photo, alt: '', loading: 'lazy', decoding: 'async' });
      img.addEventListener('error', fallback, { once: true });
      box.append(img);
    } else box.append(draw(f));
    return box;
  }

  /** A flat silhouette for the shoal drifting behind the app. */
  function silhouette() {
    const svg = el('svg', { viewBox: '0 0 100 40', 'aria-hidden': 'true' });
    el('path', { d: 'M2 20C18 4 54 2 76 17L98 5L92 20L98 35L76 23C54 38 18 36 2 20Z' }, svg);
    return svg;
  }

  MFM.fishart = { load, info, draw, art, silhouette, SHAPES, KINDS };
})(window);
