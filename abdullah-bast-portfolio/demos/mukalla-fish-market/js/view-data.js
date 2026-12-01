/* Numbers: manager overview, seller dashboard, sales ledger, stock. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  MFM.views = MFM.views || {};
  const { h, clear, money, kg, kgShort, int, when, day, toast } = MFM.dom;
  const { icon, field, input, select, panel, empty, stat, badge, table, num, csv, ROLE_AR } = MFM.ui;
  const api = MFM.api, FA = MFM.fishart, C = MFM.charts;

  const cents = (s) => Math.round(parseFloat(s) * 100);
  const grams = (s) => Math.round(parseFloat(s) * 1000);
  const yer = (c) => money(c / 100);
  const tonnes = (g) => kgShort(g / 1000);
  const newest = (a, b) => (a.sold_at < b.sold_at ? 1 : a.sold_at > b.sold_at ? -1 : b.sale_id - a.sale_id);

  function miniFish(name, id) { const svg = FA.draw({ name, fish_id: id }); svg.setAttribute('class', 'fish-svg mini'); return svg; }

  /** The ledger table. opts: {receipt, foot, seller:false to hide the seller column} */
  function salesTable(sales, opts) {
    opts = opts || {};
    const cols = [
      { label: 'الإيصال', cls: 'id', render: (s) => h('span', { class: 'num', text: '#' + s.sale_id }) },
      { label: 'التاريخ', render: (s) => num(when(s.sold_at)) },
      { label: 'السمكة', render: (s) => h('span', { class: 'fcell' }, miniFish(s.fish_name, s.fish_id), h('span', null, FA.info({ name: s.fish_name, fish_id: s.fish_id }).ar)) },
    ];
    if (opts.seller !== false) cols.push({ label: 'البائع', render: (s) => h('span', null, h('span', { class: 'num', text: s.seller_name }), ' ', h('small', { class: 'muted num', text: '#' + s.seller_id })) });
    cols.push({ label: 'الكمية (كجم)', r: true, render: (s) => num(kg(s.quantity_kg)) },
      { label: 'سعر الكيلو', r: true, render: (s) => num(money(s.price_per_kg)) },
      { label: 'الإجمالي (ريال)', r: true, render: (s) => h('b', null, num(money(s.total_yer))) });
    if (opts.receipt) cols.push({ label: '', cls: 'act', r: true, render: (s) => h('button', { class: 'rowbtn', type: 'button', 'aria-label': `عرض إيصال رقم ${s.sale_id}`, onclick: () => MFM.receipt.dialog(s) }, 'إيصال') });
    let foot = null;
    if (opts.foot) {
      const tc = sales.reduce((a, s) => a + cents(s.total_yer), 0), tg = sales.reduce((a, s) => a + grams(s.quantity_kg), 0);
      const cells = cols.map((c, i) => {
        let content = '';
        if (i === 0) content = `${int(sales.length)} عملية`;
        else if (c.label.startsWith('الكمية')) content = num(kg(tg / 1000));
        else if (c.label.startsWith('الإجمالي')) content = num(yer(tc));
        return h('td', { class: c.r ? 'r' : '', 'data-label': i === 0 || content === '' ? null : c.label }, content);
      });
      foot = h('tfoot', null, h('tr', null, ...cells));
    }
    return table(cols, sales, { foot, caption: 'سجل المبيعات' });
  }
  MFM.salesTable = salesTable;

  // ---------------------------------------------------------------- charts (shared)
  function sellerChartPanel(sales) {
    const by = new Map();
    sales.forEach((s) => { const k = s.seller_id; const cur = by.get(k) || { name: s.seller_name, c: 0, n: 0 }; cur.c += cents(s.total_yer); cur.n += 1; by.set(k, cur); });
    const rows = [...by.values()].sort((a, b) => b.c - a.c);
    if (!rows.length) return panel(title || 'المبيعات حسب السمكة', 'أي الأنواع جلبت أكثر', null, empty('لا مبيعات بعد', null, 'chart'));
    const host = h('div');
    C.barH(host, rows.map((r) => ({ name: r.name, value: r.c / 100, sub: `${int(r.n)} عملية` })), { fmt: (v) => money(v), unit: 'ريال', aria: 'إجمالي مبيعات كل بائع بالريال' });
    const tbl = table([{ label: 'البائع', render: (r) => num(r.name) }, { label: 'العمليات', r: true, render: (r) => num(int(r.n)) }, { label: 'الإجمالي (ريال)', r: true, render: (r) => num(yer(r.c)) }], rows, { caption: 'مبيعات كل بائع' });
    const w = C.withTable(host, tbl);
    return panel('المبيعات لكل بائع', 'إجمالي ما باعه كل بائع بالريال', w.toggle, w.node);
  }
  function fishChartPanel(sales, title) {
    const by = new Map();
    sales.forEach((s) => { const k = s.fish_id; const cur = by.get(k) || { name: FA.info({ name: s.fish_name, fish_id: k }).ar, c: 0, g: 0 }; cur.c += cents(s.total_yer); cur.g += grams(s.quantity_kg); by.set(k, cur); });
    const rows = [...by.values()].sort((a, b) => b.c - a.c);
    if (!rows.length) return panel(title || 'المبيعات حسب السمكة', 'أي الأنواع جلبت أكثر', null, empty('لا مبيعات بعد', null, 'chart'));
    const host = h('div');
    C.barH(host, rows.map((r) => ({ name: r.name, value: r.c / 100, sub: `${kgShort(r.g / 1000)} كجم` })), { fmt: (v) => money(v), unit: 'ريال', aria: 'المبيعات بالريال لكل نوع سمك' });
    const tbl = table([{ label: 'السمكة', render: (r) => r.name }, { label: 'الكمية (كجم)', r: true, render: (r) => num(kgShort(r.g / 1000)) }, { label: 'الإجمالي (ريال)', r: true, render: (r) => num(yer(r.c)) }], rows, { caption: 'المبيعات حسب السمكة' });
    const w = C.withTable(host, tbl);
    return panel(title || 'المبيعات حسب السمكة', 'أي الأنواع جلبت أكثر', w.toggle, w.node);
  }
  function dailyChartPanel(sales) {
    const by = new Map();
    sales.forEach((s) => { const k = day(s.sold_at); const cur = by.get(k) || { c: 0, n: 0 }; cur.c += cents(s.total_yer); cur.n += 1; by.set(k, cur); });
    const pts = [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([label, v]) => ({ label, value: v.c / 100, sub: `${int(v.n)} عملية` }));
    if (!pts.length) return panel('المبيعات اليومية', null, null, empty('لا مبيعات بعد', null, 'chart'));
    const host = h('div');
    C.line(host, pts, { fmt: (v) => money(v), unit: 'ريال', aria: 'المبيعات اليومية بالريال' });
    const tbl = table([{ label: 'اليوم', render: (r) => num(r.label) }, { label: 'العمليات', r: true, render: (r) => num(String(r.sub).replace(/\D+/g, '')) }, { label: 'الإجمالي (ريال)', r: true, render: (r) => num(money(r.value)) }], pts, { caption: 'المبيعات اليومية' });
    const w = C.withTable(host, tbl);
    return panel('المبيعات اليومية', 'مجموع كل يوم بالريال', w.toggle, w.node);
  }
  function stockChartPanel(stock) {
    const rows = stock.map((s) => ({ name: FA.info({ name: s.name, fish_id: s.fish_id }).ar, a: Number(s.quantity_kg), b: Number(s.sold_kg), open: Number(s.opening_kg) })).sort((x, y) => (y.a + y.b) - (x.a + x.b));
    const host = h('div');
    C.stacked(host, rows, { a: 'المتبقي', b: 'المباع', unit: 'كجم' });
    const tbl = table([{ label: 'السمكة', render: (r) => r.name }, { label: 'الافتتاحي (كجم)', r: true, render: (r) => num(kgShort(r.open)) }, { label: 'المباع (كجم)', r: true, render: (r) => num(kgShort(r.b)) }, { label: 'المتبقي (كجم)', r: true, render: (r) => num(kgShort(r.a)) }], rows, { caption: 'حالة المخزون' });
    const w = C.withTable(host, tbl);
    return panel('المخزون', 'ما تبقّى وما بِيع من كل نوع', w.toggle, w.node);
  }

  // ---------------------------------------------------------------- manager overview
  MFM.views.dashboard = {
    async render(ctx) {
      if (ctx.role === 'seller') return sellerDashboard(ctx);
      const [{ stock }, { sales }, { sellers }] = await Promise.all([api.stock(), api.sales(), api.sellers()]);
      const rev = sales.reduce((a, s) => a + cents(s.total_yer), 0), g = sales.reduce((a, s) => a + grams(s.quantity_kg), 0);
      const top = (() => { const m = new Map(); sales.forEach((s) => m.set(s.fish_id, (m.get(s.fish_id) || 0) + grams(s.quantity_kg))); const best = [...m.entries()].sort((a, b) => b[1] - a[1])[0]; if (!best) return null; const s = sales.find((x) => x.fish_id === best[0]); return { ar: FA.info({ name: s.fish_name, fish_id: s.fish_id }).ar, g: best[1] }; })();
      const lowCount = stock.filter((s) => Number(s.quantity_kg) < 20).length;
      const recent = sales.slice().sort(newest).slice(0, 6);
      const nodes = [
        h('div', { class: 'stats' },
          stat('إجمالي المبيعات', yer(rev), 'ريال', `${int(sales.length)} عملية بيع`, true),
          stat('الكمية المباعة', kgShort(g / 1000), 'كجم', top ? `الأكثر مبيعاً: ${top.ar}` : null),
          stat('البائعون', int(sellers.length), null, 'نشطون في السوق'),
          stat('أنواع السمك', int(stock.length), null, lowCount ? `${int(lowCount)} منها كميتها قليلة` : 'كل الكميات جيدة')),
        h('div', { class: 'grid-2' }, sellerChartPanel(sales), dailyChartPanel(sales)),
        h('div', { class: 'grid-2' }, stockChartPanel(stock), fishChartPanel(sales)),
        panel('آخر العمليات', 'أحدث ست مبيعات', h('a', { class: 'btn btn-ghost btn-sm', href: '#/sales' }, 'كل المبيعات'), recent.length ? salesTable(recent, { receipt: true }) : empty('لا مبيعات بعد', null, 'receipt')),
      ];
      return { title: 'نظرة عامة', sub: 'أرقام السوق من قاعدة البيانات مباشرة', nodes };
    },
  };

  // ---------------------------------------------------------------- seller dashboard
  async function sellerDashboard(ctx) {
    const [{ seller }, { sales }] = await Promise.all([api.ownSeller(), api.sales()]);
    const rev = sales.reduce((a, s) => a + cents(s.total_yer), 0), g = sales.reduce((a, s) => a + grams(s.quantity_kg), 0);
    const last = sales.slice().sort(newest)[0];
    const nodes = [
      h('div', { class: 'stats' },
        stat('إجمالي مبيعاتي', yer(rev), 'ريال', `${seller.name}، بائع رقم ${seller.seller_id}`, true),
        stat('عدد العمليات', int(sales.length), null, 'مسجّلة باسمك'),
        stat('الكمية المباعة', kgShort(g / 1000), 'كجم', g && sales.length ? `متوسط ${kgShort(g / 1000 / sales.length)} كجم للعملية` : null),
        stat('آخر بيع', last ? day(last.sold_at) : '—', null, last ? FA.info({ name: last.fish_name, fish_id: last.fish_id }).ar : 'لا مبيعات بعد')),
      h('div', { class: 'grid-2' }, dailyChartPanel(sales), fishChartPanel(sales, 'مبيعاتي حسب السمكة')),
      panel('آخر عملياتي', 'أحدث ثماني مبيعات', h('a', { class: 'btn btn-ghost btn-sm', href: '#/sales' }, 'كل مبيعاتي'), sales.length ? salesTable(sales.slice().sort(newest).slice(0, 8), { receipt: true, seller: false }) : empty('لا مبيعات بعد', 'عندما يسجّل الموظف بيعاً باسمك سيظهر هنا.', 'receipt')),
    ];
    return { title: `أهلاً ${seller.name}`, sub: 'مبيعاتك أنت فقط', nodes };
  }

  // ---------------------------------------------------------------- sales ledger
  MFM.views.sales = {
    async render(ctx) {
      const { sales: all } = await api.sales();
      const rows0 = all.slice().sort(newest);
      const own = ctx.role === 'seller', manager = ctx.role === 'manager';
      const fs = { seller: '', fish: '', from: '', to: '' };
      const sellersMap = new Map(); rows0.forEach((s) => sellersMap.set(String(s.seller_id), s.seller_name));
      const fishMap = new Map(); rows0.forEach((s) => fishMap.set(String(s.fish_id), FA.info({ name: s.fish_name, fish_id: s.fish_id }).ar));
      const sSel = select([['', 'كل البائعين']].concat([...sellersMap.entries()].sort((a, b) => Number(a[0]) - Number(b[0])).map(([id, n]) => [id, `${id} — ${n}`])), { id: 'fl-seller' });
      const fSel = select([['', 'كل الأسماك']].concat([...fishMap.entries()].sort((a, b) => a[1].localeCompare(b[1], 'ar')).map(([id, n]) => [id, n])), { id: 'fl-fish' });
      const dFrom = input({ id: 'fl-from', type: 'date', class: 'input num-in' }), dTo = input({ id: 'fl-to', type: 'date', class: 'input num-in' });
      const out = h('div'), count = h('p', { class: 'panel-sub', 'aria-live': 'polite' });
      const csvBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, icon('download'), 'تنزيل CSV');
      let shown = [];
      function paint() {
        shown = rows0.filter((s) => (!fs.seller || String(s.seller_id) === fs.seller) && (!fs.fish || String(s.fish_id) === fs.fish) && (!fs.from || day(s.sold_at) >= fs.from) && (!fs.to || day(s.sold_at) <= fs.to));
        const none = !rows0.length
          ? empty('لا مبيعات بعد', own ? 'عندما يسجّل الموظف بيعاً باسمك سيظهر هنا.' : ctx.role === 'employee' ? 'سجّل أول بيع من صفحة «تسجيل بيع».' : 'ستظهر هنا حين يسجّل الموظف أول بيع.', 'receipt')
          : empty('لا مبيعات تطابق التصفية', 'غيّر البائع أو السمكة أو التاريخ.', 'search');
        clear(out).append(shown.length ? salesTable(shown, { receipt: true, foot: true, seller: !own }) : none);
        count.textContent = `${int(shown.length)} من ${int(rows0.length)} عملية`;
        csvBtn.disabled = !shown.length;
      }
      sSel.addEventListener('change', () => { fs.seller = sSel.value; paint(); });
      fSel.addEventListener('change', () => { fs.fish = fSel.value; paint(); });
      dFrom.addEventListener('change', () => { fs.from = dFrom.value; paint(); });
      dTo.addEventListener('change', () => { fs.to = dTo.value; paint(); });
      const reset = h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { fs.seller = fs.fish = fs.from = fs.to = ''; sSel.value = fSel.value = dFrom.value = dTo.value = ''; paint(); } }, 'مسح التصفية');
      csvBtn.addEventListener('click', () => csv('sales.csv', ['sale_id', 'sold_at', 'fish_id', 'fish', 'seller_id', 'seller', 'quantity_kg', 'price_per_kg', 'total_yer', 'recorded_by'], shown.map((s) => [s.sale_id, s.sold_at, s.fish_id, s.fish_name, s.seller_id, s.seller_name, s.quantity_kg, s.price_per_kg, s.total_yer, s.recorded_by])));
      paint();
      const filters = h('div', { class: 'toolbar' }, !own && field('البائع', sSel), field('السمكة', fSel), field('من تاريخ', dFrom), field('إلى تاريخ', dTo), reset);
      return {
        title: own ? 'مبيعاتي' : 'المبيعات', sub: own ? 'كل عملية سُجّلت باسمك' : 'سجل كل عمليات البيع',
        nodes: [panel(null, null, null, filters), panel('السجل', null, h('div', { class: 'tools' }, count, manager ? csvBtn : null), out)],
      };
    },
  };

  // ---------------------------------------------------------------- stock
  MFM.views.stock = {
    async render(ctx) {
      const { stock } = await api.stock();
      const rows = stock.slice().sort((a, b) => Number(a.quantity_kg) / Math.max(1, Number(a.opening_kg)) - Number(b.quantity_kg) / Math.max(1, Number(b.opening_kg)));
      const cols = [
        { label: 'السمكة', render: (s) => h('span', { class: 'fcell' }, miniFish(s.name, s.fish_id), h('span', null, FA.info({ name: s.name, fish_id: s.fish_id }).ar)) },
        { label: 'سعر الكيلو', r: true, render: (s) => num(money(s.price_per_kg)) },
        { label: 'الافتتاحي (كجم)', r: true, render: (s) => num(kgShort(s.opening_kg)) },
        { label: 'المباع (كجم)', r: true, render: (s) => num(kgShort(s.sold_kg)) },
        { label: 'المتبقي (كجم)', r: true, render: (s) => h('b', null, num(kgShort(s.quantity_kg))) },
        { label: 'الحالة', render: (s) => { const left = Number(s.quantity_kg), pct = left / Math.max(1, Number(s.opening_kg)); return left <= 0 ? badge('نفد', 'low') : left < 20 || pct < 0.15 ? badge('قليل', 'warn') : badge('جيد', 'ok'); } },
      ];
      const totalLeft = stock.reduce((a, s) => a + grams(s.quantity_kg), 0), totalSold = stock.reduce((a, s) => a + grams(s.sold_kg), 0);
      const value = stock.reduce((a, s) => a + Math.round(cents(s.price_per_kg) * grams(s.quantity_kg) / 1000), 0);
      return {
        title: 'المخزون', sub: 'الكميات المتبقية في السوق',
        nodes: [
          h('div', { class: 'stats' }, stat('المتبقي في السوق', kgShort(totalLeft / 1000), 'كجم', `من ${int(stock.length)} نوعاً`, true), stat('المباع', kgShort(totalSold / 1000), 'كجم', 'منذ بداية السجل'), stat('قيمة المتبقي', yer(value), 'ريال', 'بأسعار اليوم')),
          stockChartPanel(stock),
          panel('تفاصيل المخزون', 'الأقل كمية أولاً', null, table(cols, rows, { caption: 'تفاصيل المخزون' })),
        ],
      };
    },
  };
})(window);
