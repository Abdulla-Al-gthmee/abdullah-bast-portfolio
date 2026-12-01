/* The market: fish cards, search, sort, and the price calculator. Guests, customers, staff all use this view. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  MFM.views = MFM.views || {};
  const { h, clear, money, kg, kgShort, int, toast, debounce } = MFM.dom;
  const { icon, field, input, select, searchBox, panel, badge, empty, busy, dialog } = MFM.ui;
  const api = MFM.api, FA = MFM.fishart;

  const AR_DIGITS = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '٫': '.', '٬': '', '،': '.', ',': '.' };
  const normalise = (s) => String(s).trim().replace(/[٠-٩٫٬،,]/g, (c) => AR_DIGITS[c]);
  /** Quantity text -> {ok, text, value, error}. At most 3 decimals, as the database stores grams. */
  function parseQty(raw) {
    const t = normalise(raw);
    if (!t) return { ok: false, error: 'اكتب الكمية بالكيلوغرام.' };
    if (!/^\d{1,6}(\.\d{1,3})?$/.test(t)) return { ok: false, error: 'اكتب رقماً موجباً بثلاث خانات عشرية على الأكثر.' };
    const value = Number(t);
    if (!(value > 0)) return { ok: false, error: 'الكمية يجب أن تكون أكبر من صفر.' };
    return { ok: true, text: t, value };
  }
  /** Integer-safe estimate: price in minor units * grams / 1000. */
  function estimate(price, qty) {
    return Math.round((Math.round(parseFloat(price) * 100) * Math.round(qty * 1000)) / 1000) / 100;
  }
  const stockLevel = (q, max) => (q <= 0 ? 'low' : q < 20 || q / max < 0.15 ? 'low' : q / max < 0.4 ? 'warn' : '');

  MFM.market = { parseQty, estimate, stockLevel };

  // ---- price calculator (shared by the inline panel and the phone dialog)
  function calcBody(fish, ctx) {
    const info = FA.info(fish);
    const qIn = input({ id: 'cq' + fish.fish_id, type: 'text', inputmode: 'decimal', value: '1', autocomplete: 'off', class: 'input num-in', 'aria-label': 'الكمية بالكيلوغرام', dir: 'ltr' });
    const note = h('p', { class: 'calc-note', 'aria-live': 'polite' });
    const totalV = h('span', { class: 'num' });
    const totalK = h('div', { class: 'k', text: 'المجموع التقريبي' });
    const total = h('div', { class: 'total' }, totalK, h('div', { class: 'v' }, totalV, h('small', { text: 'ريال' })));
    let seq = 0;

    const setQty = (v) => { qIn.value = String(Math.max(0, Math.round(v * 1000) / 1000)); update(); };
    const step = (d) => { const p = parseQty(qIn.value); setQty((p.ok ? p.value : 0) + d); };
    const serverQuote = debounce(async (text, my) => {
      try {
        const { quote } = await api.quote(fish.fish_id, text);
        if (my !== seq) return;
        totalV.textContent = money(quote.total_yer);
        totalK.textContent = 'المجموع (محسوب من النظام)';
        if (!quote.in_stock) { note.textContent = `المتوفر ${kgShort(quote.available_kg)} كجم فقط.`; note.classList.add('bad'); }
        else { note.textContent = `المتوفر ${kgShort(quote.available_kg)} كجم.`; note.classList.remove('bad'); }
      } catch (e) { if (my === seq) { note.textContent = e.message; note.classList.add('bad'); } }
    }, 280);
    function update() {
      const my = ++seq, p = parseQty(qIn.value);
      qIn.setAttribute('aria-invalid', p.ok ? 'false' : 'true');
      if (!p.ok) { totalV.textContent = '0'; totalK.textContent = 'المجموع التقريبي'; note.textContent = p.error; note.classList.add('bad'); return; }
      totalV.textContent = money(estimate(fish.price_per_kg, p.value));
      totalK.textContent = 'المجموع التقريبي';
      note.textContent = 'جارٍ التأكيد من النظام'; note.classList.remove('bad');
      serverQuote(p.text, my);
    }
    qIn.addEventListener('input', update);
    qIn.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { e.preventDefault(); step(0.5); } if (e.key === 'ArrowDown') { e.preventDefault(); step(-0.5); } });
    const chips = [0.5, 1, 2, 5, 10].map((v) => h('button', { class: 'chipbtn', type: 'button', onclick: () => setQty(v) }, h('span', { class: 'num', text: String(v) }), ' كجم'));
    update();
    return h('div', { class: 'calc-body' },
      h('div', null, h('h2', { text: info.ar }), h('p', { class: 'panel-sub' }, h('span', { class: 'num', text: money(fish.price_per_kg) }), ' ريال لكل كيلوغرام')),
      h('div', { class: 'field' }, h('label', { for: qIn.id, text: 'الكمية (كجم)' }),
        h('div', { class: 'qty' },
          h('button', { class: 'btn btn-ghost', type: 'button', 'aria-label': 'أنقص نصف كيلو', onclick: () => step(-0.5) }, icon('minus')),
          qIn,
          h('button', { class: 'btn btn-ghost', type: 'button', 'aria-label': 'زد نصف كيلو', onclick: () => step(0.5) }, icon('plus')))),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'كميات سريعة' }, ...chips),
      total, note,
      h('p', { class: 'calc-note', text: 'حاسبة تقديرية لا تسجّل شيئاً. يسجّل الموظف البيع عند الميزان.' }));
  }

  function addFishDialog(onDone) {
    const f = { id: input({ id: 'af-id', type: 'number', min: '1', step: '1', inputmode: 'numeric', required: true, class: 'input num-in' }), name: input({ id: 'af-name', required: true, maxlength: '60', autocomplete: 'off', dir: 'ltr', placeholder: 'Tuna' }), price: input({ id: 'af-price', inputmode: 'decimal', required: true, class: 'input num-in', placeholder: '5000' }), qty: input({ id: 'af-qty', inputmode: 'decimal', required: true, class: 'input num-in', placeholder: '120.5' }) };
    const err = h('p', { class: 'form-error', role: 'alert' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'إضافة السمكة');
    const form = h('form', { class: 'dlg-body', novalidate: true }, h('div', { class: 'form-grid' }, field('رقم السمكة', f.id), field('الاسم (بالإنجليزية كما في القاعدة)', f.name), field('السعر للكيلو (ريال)', f.price), field('الكمية الافتتاحية (كجم)', f.qty)), err);
    const dlg = dialog({ title: 'إضافة سمكة', body: form });
    dlg.querySelector('.dlg-body').replaceWith(form);
    form.append(h('div', { class: 'dlg-foot' }, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, 'إلغاء'), save));
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = '';
      await busy(save, async () => {
        try {
          await api.addFish({ fish_id: f.id.value.trim(), name: f.name.value.trim(), price_per_kg: normalise(f.price.value), quantity_kg: normalise(f.qty.value) });
          dlg.close(); toast('أُضيفت السمكة إلى السوق.'); onDone();
        } catch (ex) { err.textContent = ex.message; }
      });
    });
  }

  MFM.views.market = {
    async render(ctx) {
      const staff = ctx.role === 'employee' || ctx.role === 'manager';
      const guest = ctx.role === 'guest';
      let fishes = [];
      const state = { q: '', sort: 'name', sel: null };
      const wide = () => root.matchMedia('(min-width: 1100px)').matches;

      const calcHost = h('aside', { class: 'sheet calc', 'aria-label': 'حاسبة السعر' });
      const grid = h('div', { class: 'fish-grid', role: 'list' });
      const count = h('p', { class: 'panel-sub sea-note', 'aria-live': 'polite' });

      function paintCalc() {
        clear(calcHost);
        const f = fishes.find((x) => x.fish_id === state.sel);
        if (!f) { calcHost.append(h('div', { class: 'calc-empty' }, icon('scale'), h('b', { text: 'اختر سمكة' }), h('span', { text: 'اضغط على أي بطاقة لتحسب سعر الكمية التي تريدها.' }))); return; }
        calcHost.append(FA.art(f), calcBody(f, ctx));
      }
      function pick(f) {
        state.sel = f.fish_id;
        paint();
        if (wide()) paintCalc();
        else { const d = dialog({ title: 'حاسبة السعر', body: [FA.art(f), calcBody(f, ctx)] }); d.querySelector('.dlg-body').style.setProperty('padding', '0 0 16px'); d.querySelector('.calc-body').style.setProperty('padding', '16px 20px 4px'); }
      }
      function paint() {
        const max = Math.max(1, ...fishes.map((f) => Number(f.quantity_kg)));
        const q = state.q.trim().toLowerCase();
        let rows = fishes.filter((f) => { if (!q) return true; const i = FA.info(f); return String(f.fish_id) === q || i.ar.includes(state.q.trim()) || i.en.toLowerCase().includes(q); });
        rows = rows.slice().sort((a, b) => state.sort === 'price' ? Number(b.price_per_kg) - Number(a.price_per_kg) : state.sort === 'stock' ? Number(b.quantity_kg) - Number(a.quantity_kg) : FA.info(a).ar.localeCompare(FA.info(b).ar, 'ar'));
        clear(grid);
        count.textContent = rows.length === fishes.length ? `${int(rows.length)} نوعاً في السوق الآن` : `${int(rows.length)} من ${int(fishes.length)}`;
        if (!rows.length) { grid.append(h('div', { role: 'listitem', class: 'sheet panel' }, empty('لا توجد سمكة بهذا الاسم', 'جرّب رقم السمكة أو جزءاً من اسمها.', 'search'))); return; }
        rows.forEach((f, i) => {
          const info = FA.info(f), qty = Number(f.quantity_kg), lvl = stockLevel(qty, max);
          const card = h('button', { class: 'fish-card', type: 'button', role: 'listitem', 'aria-pressed': String(state.sel === f.fish_id), 'aria-label': `${info.ar}، ${money(f.price_per_kg)} ريال للكيلو، المتوفر ${kgShort(qty)} كيلوغرام` , onclick: () => pick(f) },
            FA.art(f),
            h('span', { class: 'fish-id num', text: '#' + f.fish_id }),
            qty <= 0 ? h('span', { class: 'fish-flag' }, badge('نفد', 'low')) : lvl === 'low' ? h('span', { class: 'fish-flag' }, badge('كمية قليلة', 'warn')) : null,
            h('span', { class: 'fish-body' },
              h('span', { class: 'fish-name' }, h('span', { class: 'ar', text: info.ar }), h('span', { class: 'en', text: info.en })),
              h('span', { class: 'price' }, h('span', { class: 'num', text: money(f.price_per_kg) }), h('small', { text: 'ريال / كجم' })),
              h('span', { class: 'fish-stock' }, h('span', { class: 'gauge' + (lvl ? ' ' + lvl : '') }, h('i', { vars: { '--w': Math.max(3, Math.round((qty / max) * 100)) + '%' } })),
                h('span', { class: 'gauge-label' }, h('span', null, h('span', { class: 'num', text: kgShort(qty) }), ' كجم متوفر'))))
          );
          card.style.setProperty('animation', `rise .5s var(--ease) ${Math.min(i, 12) * 45}ms both`);
          grid.append(card);
        });
      }

      async function load(first) {
        const authed = !guest && ctx.role !== 'seller';
        const res = authed ? await api.fishes() : await api.guestFishes();
        fishes = res.fishes;
        if (first && fishes.length && wide()) state.sel = fishes[0].fish_id;
        if (state.sel && !fishes.some((f) => f.fish_id === state.sel)) state.sel = null;
        paint(); paintCalc();
      }
      await load(true);

      const searchEl = searchBox('ابحث باسم السمكة أو رقمها', (v) => { state.q = v; paint(); }, 'ابحث عن سمكة');
      const sortEl = select([['name', 'الاسم'], ['price', 'الأغلى سعراً'], ['stock', 'الأكثر كمية']], { id: 'sort', 'aria-label': 'الترتيب' });
      sortEl.addEventListener('change', () => { state.sort = sortEl.value; paint(); });
      const refresh = h('button', { class: 'btn btn-glass btn-icon', type: 'button', 'aria-label': 'تحديث الأسعار والكميات' }, icon('refresh'));
      refresh.addEventListener('click', () => busy(refresh, async () => { try { await load(false); toast('حُدّثت الأسعار والكميات.'); } catch (e) { toast(e.message, 'err'); } }));

      const tools = [searchEl, h('div', { class: 'field' }, sortEl), refresh, staff && ctx.role === 'employee' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => addFishDialog(() => load(false)) }, icon('plus'), 'إضافة سمكة') : null];
      const nodes = [];
      if (guest) nodes.push(h('div', { class: 'sheet notice guest-banner', role: 'note' }, icon('eye'), h('span', null, h('b', { text: 'تتصفح كزائر. ' }), 'ترى الأسماك والأسعار والكميات وتحسب تكلفة طلبك. بيانات البائعين والمبيعات تظهر لأصحابها بعد تسجيل الدخول.'), h('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => ctx.app.showLogin() }, 'تسجيل الدخول')));
      nodes.push(h('div', { class: 'toolbar' }, ...tools.filter(Boolean)), count);
      nodes.push(h('div', { class: 'split market' }, wide() ? calcHost : null, grid));
      const onResize = debounce(() => { /* keep the calculator in the right place when the window crosses the breakpoint */ if (wide() && !calcHost.isConnected) { const sp = document.querySelector('.split.market'); if (sp) { sp.prepend(calcHost); if (!state.sel && fishes[0]) state.sel = fishes[0].fish_id; paintCalc(); paint(); } } }, 200);
      root.addEventListener('resize', onResize);
      return { title: ctx.role === 'employee' ? 'الأسماك' : 'السوق اليوم', sub: guest ? 'أسعار وكميات اليوم، بلا حاجة إلى حساب' : 'أسعار وكميات اليوم', nodes, dispose: () => root.removeEventListener('resize', onResize) };
    },
  };
})(window);
