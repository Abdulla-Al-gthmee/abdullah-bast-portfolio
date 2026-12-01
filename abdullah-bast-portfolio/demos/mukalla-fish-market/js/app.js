/* Shell: boot, login and guest entry, the dive, routing, role navigation, logout. */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};
  const { h, $, $$, clear, toast, money, int, kgShort, reduceMotion } = MFM.dom;
  const { icon, ROLE_AR, ROLE_ICON, initial, skeleton } = MFM.ui;
  const api = MFM.api, sea = MFM.sea, FA = MFM.fishart;

  const NAV = {
    guest:    [['market', 'السوق', 'fish']],
    customer: [['market', 'السوق', 'fish'], ['me', 'حسابي', 'key']],
    seller:   [['dashboard', 'لوحتي', 'chart'], ['sales', 'مبيعاتي', 'list'], ['me', 'حسابي', 'key']],
    employee: [['sell', 'تسجيل بيع', 'receipt'], ['market', 'الأسماك', 'fish'], ['sellers', 'البائعون', 'users'], ['sales', 'المبيعات', 'list'], ['stock', 'المخزون', 'box'], ['me', 'حسابي', 'key']],
    manager:  [['dashboard', 'نظرة عامة', 'chart'], ['sales', 'المبيعات', 'list'], ['sellers', 'البائعون', 'users'], ['stock', 'المخزون', 'box'], ['users', 'المستخدمون', 'userplus'], ['me', 'حسابي', 'key']],
  };
  const HOME = { guest: 'market', customer: 'market', seller: 'dashboard', employee: 'sell', manager: 'dashboard' };
  const sleep = (ms) => new Promise((r) => setTimeout(r, reduceMotion() ? 0 : ms));
  const reflow = (el) => void el.offsetWidth;

  const app = MFM.app = { user: null, role: 'guest', nav: 0, current: null, dispose: null, busy: false };
  const el = {};

  // ================================================================ background shoal (behind the app)
  function buildSchool() {
    const host = $('#school');
    if (!host || reduceMotion()) return;
    const rnd = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 10; i++) {
      const far = Math.random() < 0.55, dur = rnd(46, 96);
      host.append(h('div', { class: 's' + (Math.random() < 0.5 ? ' l' : ''), vars: { '--y': rnd(6, 90).toFixed(1) + '%', '--w': (far ? rnd(34, 62) : rnd(78, 150)).toFixed(0) + 'px', '--o': (far ? rnd(0.1, 0.18) : rnd(0.16, 0.26)).toFixed(2), '--b': (far ? 1.6 : 0.6) + 'px', '--d': dur.toFixed(0) + 's', '--delay': '-' + rnd(0, dur).toFixed(1) + 's' } }, FA.silhouette()));
    }
  }

  // ================================================================ login screen content
  async function loadBoard() {
    try {
      const { fishes } = await api.guestFishes();
      if (!fishes.length) return;
      const kgTotal = fishes.reduce((a, f) => a + Number(f.quantity_kg), 0);
      const pulse = $('#pulse');
      clear(pulse).append(h('b', { text: int(fishes.length) }), ' نوعاً من السمك، و', h('b', { text: kgShort(kgTotal) }), ' كجم متوفرة الآن');
      const item = (f, hidden) => { const i = FA.info(f); return h('li', { 'aria-hidden': hidden ? 'true' : null }, h('b', { text: i.ar }), h('span', { class: 'num', text: money(f.price_per_kg) }), h('small', { text: 'ريال / كجم' })); };
      const list = clear($('#boardList'));
      fishes.forEach((f) => list.append(item(f, false)));
      fishes.forEach((f) => list.append(item(f, true)));
      $('#board').hidden = false;
    } catch (e) { /* the login form reports connectivity itself */ }
  }
  async function loadDemo() {
    try {
      const { accounts } = await api.demoAccounts();
      if (!accounts || !accounts.length) return;
      const list = clear($('#demoList'));
      accounts.forEach((a) => list.append(h('button', { class: 'demo-chip', type: 'button', onclick: () => { $('#lu').value = a.username; $('#lp').value = a.password; doLogin(a.username, a.password); } },
        h('span', { class: 'di' }, icon(ROLE_ICON[a.role] || 'fish')),
        h('span', null, h('b', { text: a.role === 'seller' ? 'بائع، رقم 101' : ROLE_AR[a.role] }), h('small', { text: a.username })))));
      $('#demoBox').hidden = false;
    } catch (e) { /* hidden by --hide-demo-accounts, or offline */ }
  }

  function loginError(msg, which) {
    const err = $('#loginErr');
    err.textContent = msg;
    ['lu', 'lp'].forEach((id) => $('#' + id).removeAttribute('aria-invalid'));
    if (which) { const f = $('#' + which); f.setAttribute('aria-invalid', 'true'); f.focus(); if (f.select) f.select(); }
    const gate = $('.gate');
    gate.classList.remove('shake'); reflow(gate); gate.classList.add('shake');
  }

  async function doLogin(username, password) {
    if (app.busy) return;
    const btn = $('#loginGo');
    $('#loginErr').textContent = '';
    ['lu', 'lp'].forEach((id) => $('#' + id).removeAttribute('aria-invalid'));
    if (!username) return loginError('اكتب اسم المستخدم.', 'lu');
    if (!password) return loginError('اكتب كلمة المرور.', 'lp');
    app.busy = true; btn.disabled = true; btn.classList.add('is-busy');
    try {
      const me = await api.login(username, password);
      app.user = { username: me.username, role: me.role };
      $('#lp').value = '';
      await enter(true);
      toast(`أهلاً ${me.username}. دخلت بدور ${ROLE_AR[me.role] || me.role}.`);
    } catch (e) {
      loginError(e.message, e.code === 'bad_credentials' ? 'lp' : null);
    } finally { app.busy = false; btn.disabled = false; btn.classList.remove('is-busy'); }
  }

  // ================================================================ entering and leaving the app
  function buildShell() {
    const role = app.role, guest = role === 'guest';
    el.app.classList.toggle('solo', NAV[role].length < 2);
    document.body.classList.toggle('has-bottom-nav', NAV[role].length > 1);
    const nav = clear($('#nav'));
    NAV[role].forEach(([name, label, ic]) => nav.append(h('a', { class: 'nav-item', href: '#/' + name, dataset: { view: name } }, icon(ic), h('span', { text: label }))));
    const foot = clear($('#railFoot'));
    if (guest) {
      foot.append(h('div', { class: 'me-chip' }, h('span', { class: 'avatar' }, icon('eye')), h('div', null, h('b', { text: 'زائر' }), h('small', { text: 'بلا حساب' }))),
        h('button', { class: 'btn btn-go btn-sm', type: 'button', onclick: showLogin }, icon('login'), 'تسجيل الدخول'));
    } else {
      foot.append(h('div', { class: 'me-chip' }, h('span', { class: 'avatar', text: initial(app.user.username) }), h('div', { vars: { 'min-width': '0' } }, h('b', { text: app.user.username }), h('small', { text: ROLE_AR[role] }))),
        h('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: logout }, icon('logout'), 'تسجيل الخروج'));
    }
    const tools = clear($('#topTools'));
    if (guest) tools.append(h('span', { class: 'chip' }, h('i'), 'تتصفح كزائر'), h('button', { class: 'btn btn-glass btn-sm', type: 'button', onclick: showLogin }, icon('login'), 'تسجيل الدخول'));
    else tools.append(h('span', { class: 'chip top-chip' }, h('i'), `${app.user.username} · ${ROLE_AR[role]}`), h('button', { class: 'btn btn-glass btn-sm btn-icon mob-only', type: 'button', 'aria-label': 'تسجيل الخروج', onclick: logout }, icon('logout')));
  }

  async function enter(dive, instant) {
    app.role = app.user ? app.user.role : 'guest';
    buildShell();
    const login = el.login;
    login.classList.add('shown'); reflow(login);
    login.classList.add('leaving');
    document.body.classList.add('in-app');
    const flight = instant ? sea.setMode('deep', 0) : dive ? sea.dive() : sea.setMode('deep', 900);
    clear($('#view')).append(skeleton(3));
    await sleep(instant ? 0 : 1500);
    el.app.hidden = false; reflow(el.app);
    el.app.classList.add('in', 'enter');
    route(true);
    await Promise.race([flight, sleep(1400)]);
    login.classList.add('gone');
    // the sign-in controls just vanished; give focus a home so keyboard and screen-reader users land in the page
    const a = document.activeElement;
    if (!a || a === document.body || login.contains(a)) $('#view').focus({ preventScroll: true });
  }

  async function showLogin() {
    if (app.leavingApp) return;
    app.leavingApp = true;
    el.app.classList.remove('in', 'enter');
    document.body.classList.remove('in-app');
    app.dispose && app.dispose(); app.dispose = null;
    const flight = sea.rise();
    await sleep(350);
    el.app.hidden = true;
    const login = el.login;
    login.classList.remove('gone'); reflow(login);
    login.classList.remove('leaving', 'shown', 'go'); reflow(login);
    login.classList.add('go');
    $('#lp').value = '';
    $('#loginErr').textContent = '';
    history.replaceState(null, '', location.pathname + location.search);
    await flight;
    app.leavingApp = false;
    // never pull focus away from a field the person has already started typing in
    const active = document.activeElement;
    const idle = !active || active === document.body || active === document.documentElement || !el.login.contains(active);
    if (idle && root.matchMedia('(pointer: fine)').matches) $('#lu').focus({ preventScroll: true });
  }

  async function logout() {
    try { await api.logout(); } catch (e) { /* the cookie is cleared server-side anyway */ }
    app.user = null; app.role = 'guest';
    await showLogin();
    toast('تم تسجيل الخروج.');
  }
  root.addEventListener('mfm:auth-lost', () => {
    if (!app.user || app.leavingApp) return;
    app.user = null; app.role = 'guest';
    showLogin().then(() => toast('انتهت جلستك. سجّل الدخول من جديد.', 'err'));
  });

  // ================================================================ routing
  function routeName() {
    const m = /^#\/([a-z]+)/.exec(location.hash);
    const allowed = NAV[app.role].map((n) => n[0]);
    return m && allowed.includes(m[1]) ? m[1] : HOME[app.role];
  }
  async function route(first) {
    if (el.app.hidden) return;
    const name = routeName();
    if (location.hash !== '#/' + name) history.replaceState(null, '', '#/' + name);
    const token = ++app.nav;
    $$('.nav-item').forEach((a) => { if (a.dataset.view === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    app.dispose && app.dispose(); app.dispose = null;
    const view = $('#view');
    view.classList.remove('swap');
    if (!first) clear(view).append(skeleton(3));
    const ctx = { user: app.user, role: app.role, app };
    let res;
    try { res = await MFM.views[name].render(ctx); }
    catch (e) {
      if (token !== app.nav) return;
      $('#viewTitle').textContent = 'تعذّر التحميل'; $('#viewSub').textContent = '';
      clear(view).append(h('section', { class: 'sheet panel' }, MFM.ui.empty('لم نستطع تحميل هذه الصفحة', e.message || 'حدث خطأ غير متوقع.', 'alert'), h('div', { vars: { 'text-align': 'center' } }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => route() }, icon('refresh'), 'إعادة المحاولة'))));
      return;
    }
    if (token !== app.nav) { res.dispose && res.dispose(); return; }
    app.dispose = res.dispose || null;
    $('#viewTitle').textContent = res.title; $('#viewSub').textContent = res.sub || '';
    document.title = `${res.title} — سوق السمك`;
    clear(view);
    res.nodes.filter(Boolean).forEach((n, i) => { n.setAttribute('data-i', String(Math.min(i, 9))); view.append(n); });
    reflow(view); view.classList.add('swap');
    $('.stage').scrollTo(0, 0);
    if (!first) view.focus({ preventScroll: true });
  }
  root.addEventListener('hashchange', () => route());

  // ================================================================ boot
  function wireLogin() {
    $('#loginForm').addEventListener('submit', (e) => { e.preventDefault(); doLogin($('#lu').value.trim(), $('#lp').value); });
    $('#guestGo').addEventListener('click', () => { if (app.busy) return; app.user = null; enter(true); });
    // the hash belongs to the router, so the skip link moves focus instead of navigating
    $('#skip').addEventListener('click', (e) => {
      e.preventDefault();
      const target = el.app.hidden ? $('#lu') : $('#view');
      if (target) target.focus({ preventScroll: false });
    });
    $('#pwToggle').addEventListener('click', (e) => {
      const i = $('#lp'), show = i.type === 'password', b = e.currentTarget;
      i.type = show ? 'text' : 'password';
      b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
    });
    ['lu', 'lp'].forEach((id) => $('#' + id).addEventListener('input', () => { $('#' + id).removeAttribute('aria-invalid'); $('#loginErr').textContent = ''; }));
    root.addEventListener('pointermove', (e) => sea.pointer((e.clientX / root.innerWidth) * 2 - 1, (e.clientY / root.innerHeight) * 2 - 1), { passive: true });
  }

  async function boot() {
    el.login = $('#login'); el.app = $('#app');
    sea.init($('#gl'));
    wireLogin();
    buildSchool();
    await FA.load();
    let me = null, offline = null;
    try { me = await api.me(); } catch (e) { offline = e; }
    if (me && me.authenticated) {
      app.user = { username: me.username, role: me.role };
      document.body.classList.remove('is-boot');
      await enter(false, true);
      return;
    }
    if (offline) {
      $('#loginErr').textContent = location.protocol === 'file:' ? 'لا تفتح الملف مباشرة. شغّل الخادم: python web_app.py ثم افتح العنوان الذي يظهر في الطرفية.' : offline.message;
    }
    loadBoard(); loadDemo();
    const fonts = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1100))]) : Promise.resolve();
    await fonts;
    document.body.classList.remove('is-boot');
    el.login.classList.add('go');
    if (!offline && root.matchMedia('(hover: hover) and (pointer: fine)').matches) setTimeout(() => { if (document.activeElement === document.body) $('#lu').focus({ preventScroll: true }); }, 1400);
  }

  Object.assign(app, { showLogin, logout, route });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
