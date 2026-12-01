/* Recording a sale (employee) and the paper receipt. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  MFM.views = MFM.views || {};
  const { h, clear, money, kg, kgShort, int, when, toast } = MFM.dom;
  const { icon, field, input, select, searchBox, panel, empty, busy, dialog } = MFM.ui;
  const api = MFM.api, FA = MFM.fishart, M = MFM.market;

  // ---------------------------------------------------------------- receipt
  function ticket(sale, remaining, animate) {
    const info = FA.info({ name: sale.fish_name, fish_id: sale.fish_id });
    const row = (k, v) => h('div', { class: 't-row' }, h('span', { text: k }), h('b', null, v));
    return h('article', { class: 'ticket' + (animate ? ' in' : ''), 'aria-label': `إيصال بيع رقم ${sale.sale_id}` },
      h('h4', { text: 'سوق السمك' }),
      h('p', { class: 'sub', text: 'المكلا، حضرموت' }),
      h('span', { class: 'stamp', 'aria-hidden': 'true', text: 'تم البيع' }),
      h('hr'),
      row('رقم الإيصال', h('span', { class: 'num', text: '#' + sale.sale_id })),
      row('التاريخ', h('span', { class: 'num', text: when(sale.sold_at) })),
      row('البائع', h('span', null, h('span', { class: 'num', text: sale.seller_name }), ' ', h('span', { class: 'num', text: '#' + sale.seller_id }))),
      h('hr'),
      row('السمكة', `${info.ar} · ${sale.fish_name}`),
      row('الكمية', h('span', null, h('span', { class: 'num', text: kg(sale.quantity_kg) }), ' كجم')),
      row('سعر الكيلو', h('span', null, h('span', { class: 'num', text: money(sale.price_per_kg) }), ' ريال')),
      h('hr'),
      h('div', { class: 't-total' }, h('span', { text: 'الإجمالي' }), h('b', null, h('span', { class: 'num', text: money(sale.total_yer) }), h('small', { text: 'ريال' }))),
      h('div', { class: 'barcode', 'aria-hidden': 'true' }),
      h('p', { class: 't-foot' }, `سجّله ${sale.recorded_by}`, remaining !== undefined ? ` · المتبقي في المخزون ${kgShort(remaining)} كجم` : ''));
  }
  function printNode(node) {
    const host = h('div', { class: 'print-host' }, node.cloneNode(true));
    document.body.append(host);
    const done = () => { host.remove(); root.removeEventListener('afterprint', done); };
    root.addEventListener('afterprint', done);
    root.print();
    setTimeout(done, 4000);
  }
  function receiptDialog(sale, remaining) {
    const t = ticket(sale, remaining, true);
    const dlg = dialog({ title: 'إيصال البيع', body: h('div', { class: 'ticket-wrap' }, t), actions: [h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, 'إغلاق'), h('button', { class: 'btn btn-primary', type: 'button', onclick: () => printNode(t) }, icon('print'), 'طباعة')] });
  }
  MFM.receipt = { ticket, print: printNode, dialog: receiptDialog };

  // ---------------------------------------------------------------- the sell view
  MFM.views.sell = {
    async render(ctx) {
      let fishes = [], sellers = [];
      const st = { fish: null, q: '' };
      const load = async () => { [fishes, sellers] = await Promise.all([api.fishes().then((r) => r.fishes), api.sellers().then((r) => r.sellers)]); };
      await load();

      const pickers = h('div', { class: 'pickers', role: 'group', 'aria-label': 'اختيار السمكة' });
      const sellerSel = select([['', 'اختر البائع']].concat(sellers.map((s) => [String(s.seller_id), `${s.seller_id} — ${s.name}`])), { id: 'sl-seller', 'aria-label': 'البائع' });
      const qIn = input({ id: 'sl-qty', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: '1', class: 'input num-in', dir: 'ltr', 'aria-describedby': 'sl-hint' });
      const hint = h('p', { class: 'hint', id: 'sl-hint', 'aria-live': 'polite' });
      const totalV = h('span', { class: 'num', text: '0' });
      const remainV = h('span', { class: 'num', text: '—' });
      const err = h('p', { class: 'form-error', role: 'alert' });
      const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit', style: null }, icon('receipt'), 'تسجيل البيع');
      const ticketHost = h('div', { class: 'ticket-wrap' });

      function ticketEmpty() {
        clear(ticketHost).append(h('div', { class: 'ticket-empty' }, icon('receipt'), h('b', { text: 'الإيصال يظهر هنا' }), h('span', { text: 'اختر السمكة والبائع والكمية، ثم سجّل البيع. يُحفظ في قاعدة البيانات فوراً.' })));
      }
      function recompute() {
        const p = M.parseQty(qIn.value), f = st.fish;
        qIn.setAttribute('aria-invalid', p.ok ? 'false' : 'true');
        if (!f) { totalV.textContent = '0'; remainV.textContent = '—'; hint.textContent = 'اختر سمكة أولاً.'; return; }
        if (!p.ok) { totalV.textContent = '0'; remainV.textContent = '—'; hint.textContent = p.error; return; }
        totalV.textContent = money(M.estimate(f.price_per_kg, p.value));
        const left = Number(f.quantity_kg) - p.value;
        remainV.textContent = left >= 0 ? kgShort(left) : '—';
        hint.textContent = left >= 0 ? `المتوفر ${kgShort(f.quantity_kg)} كجم.` : `الكمية أكبر من المتوفر (${kgShort(f.quantity_kg)} كجم).`;
      }
      function paintPickers() {
        const q = st.q.trim().toLowerCase();
        clear(pickers);
        fishes.filter((f) => { if (!q) return true; const i = FA.info(f); return String(f.fish_id) === q || i.ar.includes(st.q.trim()) || i.en.toLowerCase().includes(q); }).forEach((f) => {
          const i = FA.info(f), out = Number(f.quantity_kg) <= 0;
          pickers.append(h('button', { class: 'pick', type: 'button', 'aria-pressed': String(!!st.fish && st.fish.fish_id === f.fish_id), disabled: out, onclick: () => { st.fish = f; paintPickers(); recompute(); qIn.focus(); } },
            FA.art(f),
            h('span', { class: 'n', text: i.ar }),
            h('span', { class: 'p' }, h('span', null, h('span', { class: 'num', text: money(f.price_per_kg) }), ' ريال / كجم'), h('span', null, h('span', { class: 'num', text: kgShort(f.quantity_kg) }), ' كجم متوفر'))));
        });
        if (!pickers.children.length) pickers.append(empty('لا توجد سمكة بهذا الاسم', null, 'search'));
      }
      const step = (d) => { const p = M.parseQty(qIn.value); qIn.value = String(Math.max(0, Math.round(((p.ok ? p.value : 0) + d) * 1000) / 1000)); recompute(); };
      qIn.addEventListener('input', recompute);
      qIn.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { e.preventDefault(); step(0.5); } if (e.key === 'ArrowDown') { e.preventDefault(); step(-0.5); } });

      const form = h('form', { novalidate: true, class: 'dlg-body', vars: { padding: '0', gap: '18px' } },
        field('السمكة', h('div', null, searchBox('ابحث باسم السمكة أو رقمها', (v) => { st.q = v; paintPickers(); }, 'ابحث عن سمكة'), h('div', { vars: { height: '10px' } }), pickers)),
        field('البائع', sellerSel, sellers.length ? null : 'لا يوجد بائعون بعد. أضف بائعاً من قسم البائعين.'),
        h('div', { class: 'field' }, h('label', { for: 'sl-qty', text: 'الكمية (كجم)' }), h('div', { class: 'qty' },
          h('button', { class: 'btn btn-ghost', type: 'button', 'aria-label': 'أنقص نصف كيلو', onclick: () => step(-0.5) }, icon('minus')), qIn,
          h('button', { class: 'btn btn-ghost', type: 'button', 'aria-label': 'زد نصف كيلو', onclick: () => step(0.5) }, icon('plus'))), hint),
        h('div', { class: 'total' }, h('div', { class: 'k', text: 'إجمالي البيع' }), h('div', { class: 'v' }, totalV, h('small', { text: 'ريال' })), h('div', { class: 'k' }, 'المتبقي بعد البيع: ', remainV, ' كجم')),
        err, submit);

      form.addEventListener('submit', async (e) => {
        e.preventDefault(); err.textContent = '';
        const p = M.parseQty(qIn.value);
        if (!st.fish) { err.textContent = 'اختر السمكة أولاً.'; return; }
        if (!sellerSel.value) { err.textContent = 'اختر البائع.'; sellerSel.focus(); return; }
        if (!p.ok) { err.textContent = p.error; qIn.focus(); return; }
        await busy(submit, async () => {
          try {
            const res = await api.sell(st.fish.fish_id, sellerSel.value, p.text);
            const t = ticket(res.sale, res.remaining_kg, true);
            const actions = h('div', { class: 'tools' }, h('button', { class: 'btn btn-glass', type: 'button', onclick: () => printNode(t) }, icon('print'), 'طباعة'), h('button', { class: 'btn btn-glass', type: 'button', onclick: () => { ticketEmpty(); qIn.value = '1'; recompute(); } }, icon('plus'), 'بيع جديد'));
            clear(ticketHost).append(t, actions);
            toast(`سُجّل البيع رقم ${res.sale.sale_id}.`);
            const keep = st.fish.fish_id;
            await load(); st.fish = fishes.find((f) => f.fish_id === keep) || null; paintPickers(); recompute();
            if (root.matchMedia('(max-width: 1099px)').matches) ticketHost.scrollIntoView({ behavior: MFM.dom.reduceMotion() ? 'auto' : 'smooth', block: 'start' });
          } catch (ex) {
            err.textContent = ex.message;
            if (ex.code === 'insufficient_stock' && st.fish) {
              // say what IS available (another sale may have just taken it) instead of leaving a dead end
              const keep = st.fish.fish_id;
              try { await load(); st.fish = fishes.find((f) => f.fish_id === keep) || null; paintPickers(); recompute(); } catch (e2) { /* the message above still stands */ }
              if (st.fish) err.textContent = `${ex.message} المتاح الآن ${kgShort(st.fish.quantity_kg)} كجم.`;
            }
          }
        });
      });
      paintPickers(); recompute(); ticketEmpty();
      const left = panel('تسجيل بيع', 'الموظف وحده يسجّل البيع. الكمية تُخصم من المخزون في العملية نفسها.', null, form);
      return { title: 'تسجيل بيع', sub: 'من الميزان إلى الإيصال', nodes: [h('div', { class: 'sell-grid' }, left, ticketHost)] };
    },
  };
})(window);
