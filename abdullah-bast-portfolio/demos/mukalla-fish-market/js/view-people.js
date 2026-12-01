/* Sellers, user creation, and "my account". */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  MFM.views = MFM.views || {};
  const { h, clear, money, kgShort, int, toast } = MFM.dom;
  const { icon, field, input, select, searchBox, panel, empty, busy, dialog, stat, initial, ROLE_AR, ROLE_ICON } = MFM.ui;
  const api = MFM.api;

  const ROLE_DESC = {
    guest: 'يرى الأسماك والأسعار والكميات ويحسب تكلفة طلبه، بلا حساب.',
    customer: 'يرى الأسماك والأسعار والكميات ويحسب تكلفة طلبه، ويدير حسابه وكلمة مروره.',
    seller: 'يرى بياناته ومبيعاته فقط، حتى لو طلب بيانات بائع آخر.',
    employee: 'يسجّل البيع وحده، ويضيف الأسماك والبائعين، ويبحث ويراجع المبيعات.',
    manager: 'يرى النظرة العامة والمبيعات والمخزون ويُنشئ المستخدمين. لا يسجّل بيعاً.',
  };
  MFM.ROLE_DESC = ROLE_DESC;
  const rolecards = (roles) => h('div', { class: 'rolecards' }, ...roles.map((r) => h('div', { class: 'rolecard' }, icon(ROLE_ICON[r]), h('div', null, h('b', { text: ROLE_AR[r] }), h('span', { text: ROLE_DESC[r] })))));

  // ---------------------------------------------------------------- sellers
  function addSellerDialog(onDone) {
    const f = { id: input({ id: 'as-id', type: 'number', min: '1', step: '1', inputmode: 'numeric', required: true, class: 'input num-in' }), name: input({ id: 'as-name', required: true, maxlength: '80', autocomplete: 'off', dir: 'ltr' }), phone: input({ id: 'as-phone', required: true, maxlength: '30', autocomplete: 'off', inputmode: 'tel', dir: 'ltr', class: 'input num-in' }) };
    const err = h('p', { class: 'form-error', role: 'alert' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'إضافة البائع');
    const form = h('form', { class: 'dlg-body', novalidate: true }, h('div', { class: 'form-grid' }, field('رقم البائع', f.id), field('الاسم', f.name), field('الهاتف', f.phone)), err);
    const dlg = dialog({ title: 'إضافة بائع', body: form });
    dlg.querySelector('.dlg-body').replaceWith(form);
    form.append(h('div', { class: 'dlg-foot' }, h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, 'إلغاء'), save));
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.textContent = '';
      await busy(save, async () => {
        try { await api.addSeller({ seller_id: f.id.value.trim(), name: f.name.value.trim(), phone: f.phone.value.trim() }); dlg.close(); toast('أُضيف البائع.'); onDone(); }
        catch (ex) { err.textContent = ex.message; }
      });
    });
  }

  async function sellerSalesDialog(s) {
    const body = h('div', null, h('div', { class: 'skel', vars: { height: '120px' } }));
    const dlg = dialog({ title: `مبيعات ${s.name}`, body, wide: true, actions: h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => dlg.close() }, 'إغلاق') });
    try {
      const { sales } = await api.sales(s.seller_id);
      clear(body).append(sales.length ? MFM.salesTable(sales, { receipt: true, foot: true }) : empty('لا مبيعات بعد', 'لم يسجَّل بيع باسم هذا البائع.', 'receipt'));
    } catch (e) { clear(body).append(h('p', { class: 'form-error', text: e.message })); }
  }

  MFM.views.sellers = {
    async render(ctx) {
      let sellers = (await api.sellers()).sellers, q = '';
      const grid = h('div', { class: 'seller-grid' });
      function paint() {
        const total = sellers.reduce((a, s) => a + Number(s.total_sales), 0) || 1;
        const rows = sellers.filter((s) => !q || String(s.seller_id) === q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => Number(b.total_sales) - Number(a.total_sales));
        clear(grid);
        if (!rows.length) { grid.append(h('div', { class: 'sheet panel', vars: { 'grid-column': '1 / -1' } }, empty('لا يوجد بائع بهذا الاسم', 'جرّب الرقم أو جزءاً من الاسم.', 'search'))); return; }
        rows.forEach((s, i) => {
          const share = Math.round((Number(s.total_sales) / total) * 100);
          const card = h('button', { class: 'seller-card', type: 'button', onclick: () => sellerSalesDialog(s), 'aria-label': `${s.name}، إجمالي المبيعات ${money(s.total_sales)} ريال. اضغط لعرض مبيعاته` },
            h('span', { class: 'seller-top' }, h('span', { class: 'avatar', text: initial(s.name) }), h('span', null, h('b', { text: s.name }), h('small', null, h('span', { class: 'num', text: '#' + s.seller_id }), ' · ', h('span', { class: 'num', text: s.phone })))),
            h('span', { class: 'seller-sum' }, h('b', null, h('span', { class: 'num', text: money(s.total_sales) }), ' ', h('small', { text: 'ريال' })), h('small', null, h('span', { class: 'num', text: share + '%' }), ' من المبيعات')),
            h('span', { class: 'gauge' }, h('i', { vars: { '--w': Math.max(2, share) + '%' } })));
          card.style.setProperty('animation', `rise .5s var(--ease) ${Math.min(i, 10) * 45}ms both`);
          grid.append(card);
        });
      }
      paint();
      const sumOf = () => sellers.reduce((a, s) => a + Number(s.total_sales), 0);
      const countStat = stat('عدد البائعين', int(sellers.length), null, 'مسجّلون في النظام');
      const sumStat = stat('إجمالي مبيعاتهم', money(sumOf()), 'ريال', 'منذ بداية السجل', true);
      const reload = async () => {
        try { sellers = (await api.sellers()).sellers; } catch (ex) { toast(ex.message, 'err'); return; }
        paint();
        countStat.querySelector('.num').textContent = int(sellers.length);
        sumStat.querySelector('.num').textContent = money(sumOf());
      };
      const tools = [searchBox('ابحث باسم البائع أو رقمه', (v) => { q = v; paint(); }, 'ابحث عن بائع'), ctx.role === 'employee' ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => addSellerDialog(reload) }, icon('userplus'), 'إضافة بائع') : null];
      return {
        title: 'البائعون', sub: 'اضغط بائعاً لترى مبيعاته وإيصالاته',
        nodes: [h('div', { class: 'stats' }, countStat, sumStat), h('div', { class: 'toolbar' }, ...tools.filter(Boolean)), grid],
      };
    },
  };

  // ---------------------------------------------------------------- create user (manager)
  MFM.views.users = {
    async render(ctx) {
      const sellers = (await api.sellers()).sellers;
      const f = {
        user: input({ id: 'nu-user', required: true, maxlength: '40', autocomplete: 'off', dir: 'ltr', spellcheck: 'false' }),
        pass: input({ id: 'nu-pass', type: 'password', required: true, autocomplete: 'new-password', dir: 'ltr', minlength: '10', maxlength: '128' }),
        role: select([['customer', ROLE_AR.customer], ['seller', ROLE_AR.seller], ['employee', ROLE_AR.employee], ['manager', ROLE_AR.manager]], { id: 'nu-role' }),
        seller: select([['', 'اختر البائع']].concat(sellers.map((s) => [String(s.seller_id), `${s.seller_id} — ${s.name}`])), { id: 'nu-seller' }),
      };
      const sellerField = field('البائع المرتبط', f.seller, 'حساب البائع يُربط ببائع واحد ولا يرى غيره.');
      sellerField.hidden = true;
      f.role.addEventListener('change', () => { sellerField.hidden = f.role.value !== 'seller'; });
      const err = h('p', { class: 'form-error', role: 'alert' });
      const save = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('userplus'), 'إنشاء المستخدم');
      const form = h('form', { novalidate: true, class: 'dlg-body', vars: { padding: '0' } },
        h('div', { class: 'form-grid' }, field('اسم المستخدم', f.user), field('كلمة المرور', f.pass, 'من 10 إلى 128 حرفاً.'), field('الدور', f.role), sellerField), err, h('div', null, save));
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); err.textContent = '';
        await busy(save, async () => {
          try {
            await api.createUser({ username: f.user.value.trim(), password: f.pass.value, role: f.role.value, seller_id: f.role.value === 'seller' ? f.seller.value : null });
            toast(`أُنشئ المستخدم ${f.user.value.trim()}.`); f.user.value = ''; f.pass.value = '';
          } catch (ex) { err.textContent = ex.message; }
        });
      });
      return {
        title: 'المستخدمون', sub: 'إنشاء حساب جديد بدور محدد',
        nodes: [h('div', { class: 'acct' },
          panel('مستخدم جديد', 'كلمة المرور تُخزَّن مشفّرة ولا تُعرض مرة أخرى.', null, form),
          panel('من يرى ماذا', null, null, rolecards(['customer', 'seller', 'employee', 'manager'])),
        ), h('p', { class: 'muted', text: 'النظام الأصلي لا يوفّر قائمة بالمستخدمين، لذلك لا تُعرض هنا.' })],
      };
    },
  };

  // ---------------------------------------------------------------- my account
  MFM.views.me = {
    async render(ctx) {
      const u = ctx.user;
      let seller = null;
      if (u.role === 'seller') { try { seller = (await api.ownSeller()).seller; } catch (e) { /* shown without it */ } }
      const f = { old: input({ id: 'pw-old', type: 'password', autocomplete: 'current-password', required: true, dir: 'ltr' }), nw: input({ id: 'pw-new', type: 'password', autocomplete: 'new-password', required: true, dir: 'ltr', minlength: '10', maxlength: '128' }), again: input({ id: 'pw-again', type: 'password', autocomplete: 'new-password', required: true, dir: 'ltr' }) };
      const err = h('p', { class: 'form-error', role: 'alert' });
      const save = h('button', { class: 'btn btn-primary', type: 'submit' }, icon('key'), 'تغيير كلمة المرور');
      const form = h('form', { novalidate: true, class: 'dlg-body', vars: { padding: '0' } },
        field('كلمة المرور الحالية', f.old), field('كلمة المرور الجديدة', f.nw, 'من 10 إلى 128 حرفاً.'), field('أعد كتابة الجديدة', f.again), err, h('div', null, save));
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); err.textContent = '';
        if (f.nw.value !== f.again.value) { err.textContent = 'كلمتا المرور الجديدتان غير متطابقتين.'; f.again.setAttribute('aria-invalid', 'true'); f.again.focus(); return; }
        f.again.removeAttribute('aria-invalid');
        await busy(save, async () => {
          try { await api.changePassword(f.old.value, f.nw.value); toast('تم تغيير كلمة المرور.'); f.old.value = f.nw.value = f.again.value = ''; }
          catch (ex) { err.textContent = ex.message; }
        });
      });
      const kv = h('dl', { class: 'kv' },
        h('div', null, h('dt', { text: 'اسم المستخدم' }), h('dd', { class: 'num', text: u.username })),
        h('div', null, h('dt', { text: 'الدور' }), h('dd', { text: ROLE_AR[u.role] || u.role })),
        seller && h('div', null, h('dt', { text: 'رقم البائع' }), h('dd', { class: 'num', text: String(seller.seller_id) })),
        seller && h('div', null, h('dt', { text: 'الاسم' }), h('dd', { class: 'num', text: seller.name })),
        seller && h('div', null, h('dt', { text: 'الهاتف' }), h('dd', { class: 'num', text: seller.phone })));
      return {
        title: 'حسابي', sub: 'بياناتك وكلمة المرور',
        nodes: [h('div', { class: 'acct' },
          h('div', { class: 'grid-2', vars: { 'grid-template-columns': '1fr' } }, panel('بيانات الحساب', null, null, kv), panel('ما يتاح لدورك', null, null, rolecards([u.role]))),
          panel('كلمة المرور', 'اختر كلمة لا تستخدمها في موقع آخر.', null, form))],
      };
    },
  };
})(window);
