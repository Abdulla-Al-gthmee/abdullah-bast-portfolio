"""Mukalla Fish Market - web presentation layer (Python standard library only).

A second presentation layer next to the console app. It talks to the market only
through the public FishMarket methods, so every permission rule still lives in
FishMarket. Guest (no login) access shows exactly what a customer may see:
fish, prices and quantities, search by ID. Nothing about sellers or sales.

Run:  python web_app.py            then open http://127.0.0.1:8765
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
import threading
import time
import traceback
import webbrowser
from decimal import Decimal
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from mukalla_fish_market import (BASE, STAFF, Fish, FishMarket, MarketError,
                                 positive_id, scaled, total_minor)

WEB_ROOT = BASE / 'web'
COOKIE = 'mfm_session'
IDLE_SECONDS = 30 * 60            # idle log-out
MAX_SESSION_SECONDS = 8 * 3600    # absolute session lifetime
MAX_BODY = 16 * 1024
LOGIN_WINDOW = 60                 # seconds
LOGIN_MAX_FAILS = 6               # failures per window per address

DEMO_ACCOUNTS = [
    {'username': 'customer', 'password': 'Customer@123', 'role': 'customer'},
    {'username': 'employee', 'password': 'Employee@123', 'role': 'employee'},
    {'username': 'manager', 'password': 'Manager@123', 'role': 'manager'},
    {'username': 'seller101', 'password': 'Seller@123', 'role': 'seller'},
]

MIME = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
    '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
}

SECURITY_HEADERS = {
    'Content-Security-Policy': (
        "default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; "
        "base-uri 'none'; form-action 'self'; frame-ancestors 'none'"),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
}


# ----------------------------------------------------------------- market ---
class WebMarket(FishMarket):
    """FishMarket plus the few read-only calls the website needs.

    The original class is untouched. Everything added here is read-only, and
    staff-only data still goes through FishMarket._user().
    """

    def __init__(self, db_path=BASE / 'fish_market.db'):
        super().__init__(db_path)
        # The web server is multi-threaded; every call is serialised by self.lock.
        self._db.close()
        self._db = sqlite3.connect(str(db_path), timeout=10, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        self._db.execute('PRAGMA foreign_keys=ON')
        self.lock = threading.RLock()
        self.failures: dict[str, list[float]] = {}
        self.sessions: dict[str, dict] = {}

    # Guest: the customer's content, without an account.
    def guest_fishes(self):
        return [self._fish(r) for r in self._db.execute('SELECT * FROM fishes ORDER BY fish_id')]

    def guest_find_fish(self, fish_id):
        row = self._db.execute('SELECT * FROM fishes WHERE fish_id=?', (ident(fish_id),)).fetchone()
        if row is None:
            raise MarketError('Fish not found.')
        return self._fish(row)

    def quote(self, fish_id, quantity):
        """Price estimate with the same maths as a real sale. Records nothing."""
        row = self._db.execute('SELECT * FROM fishes WHERE fish_id=?', (ident(fish_id),)).fetchone()
        if row is None:
            raise MarketError('Fish not found.')
        grams = scaled(quantity, 3, 'Quantity')
        total = total_minor(grams, row['price_minor'])
        return {'fish_id': row['fish_id'], 'name': row['name'],
                'quantity_kg': Decimal(grams) / 1000, 'price_per_kg': Decimal(row['price_minor']) / 100,
                'total_yer': Decimal(total) / 100, 'available_kg': Decimal(row['quantity_g']) / 1000,
                'in_stock': grams <= row['quantity_g']}

    def stock_report(self, token):
        self._user(token, STAFF)
        return [{'fish_id': r['fish_id'], 'name': r['name'], 'price_per_kg': Decimal(r['price_minor']) / 100,
                 'opening_kg': Decimal(r['opening_g']) / 1000, 'quantity_kg': Decimal(r['quantity_g']) / 1000,
                 'sold_kg': Decimal(r['opening_g'] - r['quantity_g']) / 1000}
                for r in self._db.execute('SELECT * FROM fishes ORDER BY fish_id')]


# ----------------------------------------------------------------- errors ---
class HttpError(Exception):
    def __init__(self, status, code, message, message_ar, headers=None):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message
        self.message_ar, self.headers = message_ar, headers or {}


EXACT = {
    'Please log in first.': (401, 'login_required', 'سجّل الدخول أولاً.'),
    'Permission denied for this role.': (403, 'forbidden', 'ليس لديك صلاحية لهذه العملية.'),
    'Invalid username or password.': (401, 'bad_credentials', 'اسم المستخدم أو كلمة المرور غير صحيحة.'),
    'Fish not found.': (404, 'fish_not_found', 'لم يُعثر على سمكة بهذا الرقم.'),
    'Seller not found.': (404, 'seller_not_found', 'لم يُعثر على بائع بهذا الرقم.'),
    'Fish ID already exists.': (409, 'fish_exists', 'رقم السمكة مستخدم من قبل.'),
    'Seller ID already exists.': (409, 'seller_exists', 'رقم البائع مستخدم من قبل.'),
    'Not enough quantity available.': (409, 'insufficient_stock', 'الكمية المطلوبة أكبر من المتاح في المخزون.'),
    'Username/seller already linked, or seller does not exist.':
        (409, 'user_conflict', 'اسم المستخدم مكرر، أو البائع غير موجود، أو مربوط بحساب آخر.'),
    'Seller accounts must link to exactly one seller.':
        (400, 'seller_link', 'حساب البائع يجب أن يرتبط ببائع واحد، وغير البائع لا يُربط ببائع.'),
    'Unknown role.': (400, 'bad_role', 'الدور غير معروف.'),
    'Password must contain 10 to 128 characters.': (400, 'bad_password', 'كلمة المرور يجب أن تكون من 10 إلى 128 حرفاً.'),
    'Current password is incorrect.': (400, 'wrong_password', 'كلمة المرور الحالية غير صحيحة.'),
    'You can only view your own sales.': (403, 'own_sales_only', 'يمكنك عرض مبيعاتك أنت فقط.'),
    'Sale total is outside the supported range.': (400, 'total_range', 'إجمالي العملية خارج النطاق المدعوم.'),
    'ID must be a positive integer (maximum 2147483647).':
        (400, 'bad_id', 'الرقم يجب أن يكون عدداً صحيحاً موجباً (حتى 2147483647).'),
}
LABELS_AR = {'Username': 'اسم المستخدم', 'Fish name': 'اسم السمكة', 'Seller name': 'اسم البائع',
             'Phone': 'رقم الهاتف', 'Name': 'الاسم', 'Price': 'السعر', 'Quantity': 'الكمية'}
RE_TEXT = re.compile(r'^(.+) must contain 1 to (\d+) characters\.$')
RE_CTRL = re.compile(r'^(.+) contains control characters\.$')
RE_NUM = re.compile(r'^(.+): enter (a non-negative|a positive) number, at most (\d+) decimal places and <= (\d+)\.$')


def classify(message: str):
    if message in EXACT:
        return EXACT[message]
    if m := RE_TEXT.match(message):
        return 400, 'bad_text', f'{LABELS_AR.get(m[1], m[1])} يجب أن يحتوي على من 1 إلى {m[2]} حرفاً.'
    if m := RE_CTRL.match(message):
        return 400, 'bad_text', f'{LABELS_AR.get(m[1], m[1])} يحتوي على رموز غير مسموحة.'
    if m := RE_NUM.match(message):
        kind = 'غير سالب' if m[2] == 'a non-negative' else 'موجباً'
        return 400, 'bad_number', (f'{LABELS_AR.get(m[1], m[1])}: أدخل رقماً {kind} '
                                   f'بحد أقصى {m[3]} منازل عشرية ولا يزيد عن {int(m[4]):,}.')
    return 400, 'invalid', message


# ---------------------------------------------------------------- shaping ---
def money(value):
    return f'{Decimal(value):.2f}'


def qty(value):
    return f'{Decimal(value):.3f}'


RE_ID = re.compile(r'[0-9]{1,10}')


def ident(value):
    """Accept only plain ASCII digits or an int. The core check also lets some
    Unicode digits through (e.g. superscripts) which then crash int(); stop that
    at the door and keep the core's own error message."""
    if isinstance(value, int) and not isinstance(value, bool):
        return positive_id(value)
    if isinstance(value, str) and RE_ID.fullmatch(value):
        return positive_id(value)
    raise MarketError('ID must be a positive integer (maximum 2147483647).')


def fish_json(f: Fish):
    return {'fish_id': f.fish_id, 'name': f.name, 'price_per_kg': money(f.price_per_kg),
            'quantity_kg': qty(f.quantity_kg)}


def seller_json(s):
    return {'seller_id': s.seller_id, 'name': s.name, 'phone': s.phone, 'total_sales': money(s.total_sales)}


def sale_json(r):
    return {'sale_id': r['sale_id'], 'sold_at': r['sold_at'], 'fish_id': r['fish_id'], 'fish_name': r['fish_name'],
            'seller_id': r['seller_id'], 'seller_name': r['seller_name'],
            'quantity_kg': qty(Decimal(r['quantity_g']) / 1000), 'price_per_kg': money(Decimal(r['price_minor']) / 100),
            'total_yer': money(Decimal(r['total_minor']) / 100), 'recorded_by': r['recorded_by']}


def stock_json(r):
    return {'fish_id': r['fish_id'], 'name': r['name'], 'price_per_kg': money(r['price_per_kg']),
            'opening_kg': qty(r['opening_kg']), 'quantity_kg': qty(r['quantity_kg']), 'sold_kg': qty(r['sold_kg'])}


def forbid_constant(name):
    raise ValueError(f'{name} is not allowed')


class Ctx:
    def __init__(self, token, params, query, body):
        self.token, self.params, self.query, self.body = token, params, query, body


def route(method, pattern, name):
    return method, re.compile(pattern), name


ROUTES = [
    route('GET', r'/api/health', 'health'),
    route('GET', r'/api/demo-accounts', 'demo_accounts'),
    route('GET', r'/api/me', 'me'),
    route('POST', r'/api/login', 'login'),
    route('POST', r'/api/logout', 'logout'),
    route('POST', r'/api/password', 'password'),
    route('GET', r'/api/public/fishes', 'guest_fishes'),
    route('GET', r'/api/public/fishes/(?P<id>[^/]+)', 'guest_fish'),
    route('POST', r'/api/public/quote', 'quote'),
    route('GET', r'/api/fishes', 'fishes'),
    route('GET', r'/api/fishes/(?P<id>[^/]+)', 'fish'),
    route('POST', r'/api/fishes', 'add_fish'),
    route('GET', r'/api/stock', 'stock'),
    route('GET', r'/api/sellers', 'sellers'),
    route('GET', r'/api/sellers/(?P<id>[^/]+)', 'seller'),
    route('POST', r'/api/sellers', 'add_seller'),
    route('GET', r'/api/me/seller', 'own_seller'),
    route('GET', r'/api/sales', 'sales'),
    route('POST', r'/api/sales', 'sell'),
    route('POST', r'/api/users', 'create_user'),
]


# ---------------------------------------------------------------- handler ---
class Handler(BaseHTTPRequestHandler):
    server_version = 'MukallaMarket'
    sys_version = ''
    protocol_version = 'HTTP/1.0'      # one request per connection: simple and robust

    @property
    def market(self) -> WebMarket:
        return self.server.market

    # ---- plumbing
    def log_message(self, fmt, *args):
        if self.server.verbose:
            sys.stderr.write('[%s] %s\n' % (time.strftime('%H:%M:%S'), fmt % args))

    def _headers(self, status, ctype, length, extra=None, cache='no-store'):
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(length))
        self.send_header('Cache-Control', cache)
        for k, v in SECURITY_HEADERS.items():
            self.send_header(k, v)
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()

    def send_json(self, status, payload, extra=None):
        body = json.dumps(payload, ensure_ascii=False).encode('utf-8')
        self._headers(status, 'application/json; charset=utf-8', len(body), extra)
        if self.command != 'HEAD':
            self.wfile.write(body)

    def send_error_json(self, err: HttpError):
        self.send_json(err.status, {'error': {'code': err.code, 'message': err.message,
                                              'message_ar': err.message_ar}}, err.headers)

    do_PUT = do_DELETE = do_PATCH = do_OPTIONS = lambda self: self.dispatch('OTHER')

    def do_GET(self):
        self.dispatch('GET')

    def do_HEAD(self):
        self.dispatch('HEAD')

    def do_POST(self):
        self.dispatch('POST')

    def dispatch(self, method):
        try:
            self.check_host()
            url = urlsplit(self.path)
            if url.path.startswith('/api/'):
                self.api(method, url.path, parse_qs(url.query))
            elif method in ('GET', 'HEAD'):
                self.static(url.path)
            else:
                raise HttpError(405, 'method_not_allowed', 'Method not allowed.', 'الطريقة غير مسموحة.')
        except HttpError as err:
            self.send_error_json(err)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:                                   # never leak internals
            traceback.print_exc()
            try:
                self.send_error_json(HttpError(500, 'server_error', 'Unexpected server error.', 'حدث خطأ غير متوقع في الخادم.'))
            except Exception:
                pass

    # ---- request checks
    def check_host(self):
        allowed = self.server.allowed_hosts
        if allowed is not None and (self.headers.get('Host') or '').lower() not in allowed:
            raise HttpError(400, 'bad_host', 'Unexpected Host header.', 'عنوان الطلب غير مقبول.')

    def check_origin(self):
        origin = self.headers.get('Origin')
        if origin is not None:
            if origin == 'null' or urlsplit(origin).netloc.lower() != (self.headers.get('Host') or '').lower():
                raise HttpError(403, 'bad_origin', 'Cross-site request refused.', 'تم رفض طلب من موقع آخر.')
        if self.headers.get('Sec-Fetch-Site') not in (None, 'same-origin', 'none'):
            raise HttpError(403, 'bad_origin', 'Cross-site request refused.', 'تم رفض طلب من موقع آخر.')

    def read_json(self):
        if not (self.headers.get('Content-Type') or '').lower().startswith('application/json'):
            raise HttpError(415, 'bad_content_type', 'Send JSON.', 'يجب إرسال البيانات بصيغة JSON.')
        try:
            length = int(self.headers.get('Content-Length', ''))
        except ValueError:
            raise HttpError(411, 'length_required', 'Content-Length required.', 'حجم الطلب غير محدد.') from None
        if length < 0 or length > MAX_BODY:
            raise HttpError(413, 'too_large', 'Request too large.', 'الطلب كبير جداً.')
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode('utf-8'), parse_float=str, parse_constant=forbid_constant)
        except (ValueError, UnicodeDecodeError):
            raise HttpError(400, 'bad_json', 'Invalid JSON.', 'صيغة البيانات غير صحيحة.') from None
        if not isinstance(data, dict):
            raise HttpError(400, 'bad_json', 'Expected a JSON object.', 'صيغة البيانات غير صحيحة.')
        return data

    # ---- sessions
    def session_token(self):
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get('Cookie', ''))
        except CookieError:
            return None
        morsel = jar.get(COOKIE)
        if morsel is None:
            return None
        token, now = morsel.value, time.monotonic()
        with self.market.lock:
            meta = self.market.sessions.get(token)
            if meta is None:
                return None
            if now - meta['seen'] > IDLE_SECONDS or now - meta['born'] > MAX_SESSION_SECONDS:
                self.market.sessions.pop(token, None)
                self.market.logout(token)
                return None
            meta['seen'] = now
        return token

    @staticmethod
    def cookie(token, clear=False):
        flags = 'Path=/; HttpOnly; SameSite=Strict' + ('; Max-Age=0' if clear else '')
        return {'Set-Cookie': f'{COOKIE}={"" if clear else token}; {flags}'}

    # ---- API
    def api(self, method, path, query):
        if method not in ('GET', 'POST'):
            raise HttpError(405, 'method_not_allowed', 'Method not allowed.', 'الطريقة غير مسموحة.')
        match, exists = None, False
        for m, rx, name in ROUTES:
            mo = rx.fullmatch(path)
            if mo:
                exists = True
                if m == method:
                    match = (name, mo.groupdict())
                    break
        if match is None:
            if exists:
                raise HttpError(405, 'method_not_allowed', 'Method not allowed.', 'الطريقة غير مسموحة.')
            raise HttpError(404, 'not_found', 'Unknown endpoint.', 'العنوان غير موجود.')
        body = None
        if method == 'POST':
            self.check_origin()
            body = self.read_json()
        params = {k: unquote(v) for k, v in match[1].items()}
        ctx = Ctx(self.session_token(), params, query, body)
        try:
            with self.market.lock:
                status, payload, extra = getattr(self, 'ep_' + match[0])(ctx)
        except MarketError as exc:
            status_code, code, ar = classify(str(exc))
            raise HttpError(status_code, code, str(exc), ar) from None
        except sqlite3.IntegrityError:
            raise HttpError(409, 'conflict', 'The data conflicts with existing records.',
                            'البيانات تتعارض مع سجلات موجودة.') from None
        self.send_json(status, payload, extra)

    # ---- endpoints: each returns (status, payload, extra headers)
    def ep_health(self, ctx):
        return 200, {'ok': True, 'market': self.market.market_name}, None

    def ep_demo_accounts(self, ctx):
        return 200, {'accounts': DEMO_ACCOUNTS if self.server.demo_accounts else []}, None

    def ep_me(self, ctx):
        if ctx.token is None:
            return 200, {'authenticated': False}, None
        try:
            ident = self.market.identity(ctx.token)
        except MarketError:
            return 200, {'authenticated': False}, self.cookie('', clear=True)
        return 200, {'authenticated': True, **ident}, None

    def ep_login(self, ctx):
        ip, now = self.client_address[0], time.monotonic()
        recent = [t for t in self.market.failures.get(ip, []) if now - t < LOGIN_WINDOW]
        self.market.failures[ip] = recent
        if len(recent) >= LOGIN_MAX_FAILS:
            wait = int(LOGIN_WINDOW - (now - recent[0])) + 1
            raise HttpError(429, 'too_many_attempts', f'Too many failed log-ins. Try again in {wait} seconds.',
                            f'محاولات دخول فاشلة كثيرة. حاول بعد {wait} ثانية.', {'Retry-After': str(wait)})
        username, password = ctx.body.get('username'), ctx.body.get('password')
        try:
            if not isinstance(password, str) or len(password) > 256:
                raise MarketError('Invalid username or password.')
            token = self.market.login(username, password)
        except MarketError:
            recent.append(now)
            raise
        self.market.failures.pop(ip, None)
        self.market.sessions[token] = {'born': now, 'seen': now}
        return 200, {'authenticated': True, **self.market.identity(token)}, self.cookie(token)

    def ep_logout(self, ctx):
        if ctx.token:
            self.market.sessions.pop(ctx.token, None)
            self.market.logout(ctx.token)
        return 200, {'ok': True}, self.cookie('', clear=True)

    def ep_password(self, ctx):
        old, new = ctx.body.get('old_password'), ctx.body.get('new_password')
        if not isinstance(old, str) or not isinstance(new, str):
            raise MarketError('Current password is incorrect.')
        self.market.change_password(ctx.token, old, new)
        return 200, {'ok': True}, None

    # guest
    def ep_guest_fishes(self, ctx):
        return 200, {'fishes': [fish_json(f) for f in self.market.guest_fishes()]}, None

    def ep_guest_fish(self, ctx):
        return 200, {'fish': fish_json(self.market.guest_find_fish(ctx.params['id']))}, None

    def ep_quote(self, ctx):
        q = self.market.quote(ctx.body.get('fish_id'), ctx.body.get('quantity'))
        return 200, {'quote': {'fish_id': q['fish_id'], 'name': q['name'], 'quantity_kg': qty(q['quantity_kg']),
                               'price_per_kg': money(q['price_per_kg']), 'total_yer': money(q['total_yer']),
                               'available_kg': qty(q['available_kg']), 'in_stock': q['in_stock']}}, None

    # signed in
    def ep_fishes(self, ctx):
        return 200, {'fishes': [fish_json(f) for f in self.market.show_all_fishes(ctx.token)]}, None

    def ep_fish(self, ctx):
        return 200, {'fish': fish_json(self.market.find_fish_by_id(ctx.token, ident(ctx.params['id'])))}, None

    def ep_add_fish(self, ctx):
        b = ctx.body
        fid = ident(b.get('fish_id'))
        self.market.add_fish(ctx.token, Fish(fid, b.get('name'), b.get('price_per_kg'), b.get('quantity_kg')))
        return 201, {'fish': fish_json(self.market.find_fish_by_id(ctx.token, fid))}, None

    def ep_stock(self, ctx):
        return 200, {'stock': [stock_json(r) for r in self.market.stock_report(ctx.token)]}, None

    def ep_sellers(self, ctx):
        return 200, {'sellers': [seller_json(s) for s in self.market.show_all_sellers(ctx.token)]}, None

    def ep_seller(self, ctx):
        return 200, {'seller': seller_json(self.market.find_seller_by_id(ctx.token, ident(ctx.params['id'])))}, None

    def ep_add_seller(self, ctx):
        b = ctx.body
        sid = ident(b.get('seller_id'))
        self.market.add_seller(ctx.token, sid, b.get('name'), b.get('phone'))
        return 201, {'seller': seller_json(self.market.find_seller_by_id(ctx.token, sid))}, None

    def ep_own_seller(self, ctx):
        return 200, {'seller': seller_json(self.market.own_details(ctx.token))}, None

    def ep_sales(self, ctx):
        wanted = (ctx.query.get('seller_id') or [None])[0]
        if wanted is not None:
            wanted = ident(wanted)
        return 200, {'sales': [sale_json(r) for r in self.market.view_sales(ctx.token, wanted)]}, None

    def ep_sell(self, ctx):
        b = ctx.body
        fid, sid = ident(b.get('fish_id')), ident(b.get('seller_id'))
        result = self.market.sell_fish(ctx.token, fid, sid, b.get('quantity'))
        row = next(r for r in self.market.view_sales(ctx.token, sid) if r['sale_id'] == result['sale_id'])
        return 201, {'sale': sale_json(row), 'remaining_kg': qty(result['remaining_kg'])}, None

    def ep_create_user(self, ctx):
        b = ctx.body
        role = b.get('role')
        sid = ident(b.get('seller_id')) if role == 'seller' and b.get('seller_id') not in (None, '') else None
        username, password = b.get('username'), b.get('password')
        if not isinstance(password, str):
            raise MarketError('Password must contain 10 to 128 characters.')
        self.market.create_user(ctx.token, username, password, role, sid)
        return 201, {'ok': True}, None

    # ---- static files
    def static(self, path):
        rel = path.lstrip('/') or 'index.html'
        if any(part.startswith('.') for part in rel.split('/')) or '\\' in rel or '\x00' in rel:
            raise HttpError(404, 'not_found', 'Not found.', 'الصفحة غير موجودة.')
        target = (WEB_ROOT / rel).resolve()
        try:
            target.relative_to(WEB_ROOT.resolve())
        except ValueError:
            raise HttpError(404, 'not_found', 'Not found.', 'الصفحة غير موجودة.') from None
        if target.is_dir():
            target = target / 'index.html'
        ctype = MIME.get(target.suffix.lower())
        if ctype is None or not target.is_file():
            raise HttpError(404, 'not_found', 'Not found.', 'الصفحة غير موجودة.')
        data = target.read_bytes()
        self._headers(200, ctype, len(data), cache='no-cache')
        if self.command != 'HEAD':
            self.wfile.write(data)


class MarketServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, market, verbose=True, demo_accounts=True):
        super().__init__(address, Handler)
        self.market, self.verbose, self.demo_accounts = market, verbose, demo_accounts
        host, port = self.server_address[:2]
        self.allowed_hosts = None
        if host in ('127.0.0.1', '::1', 'localhost'):       # DNS-rebinding guard for local use
            self.allowed_hosts = {f'{n}:{port}' for n in ('127.0.0.1', 'localhost', '[::1]')}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--host', default='127.0.0.1', help='address to bind (default: this computer only)')
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--db', type=Path, default=BASE / 'fish_market.db')
    parser.add_argument('--dataset', type=Path, default=BASE / 'data' / 'seed_data.json')
    parser.add_argument('--open', action='store_true', help='open the browser when ready')
    parser.add_argument('--hide-demo-accounts', action='store_true', help='do not offer demo log-ins on the sign-in panel')
    parser.add_argument('--quiet', action='store_true')
    args = parser.parse_args(argv)

    market = WebMarket(args.db)
    try:
        if market.initialize_demo(args.dataset):
            print('Demo dataset loaded.')
    except (OSError, ValueError, KeyError, MarketError) as exc:
        print(f'Could not load the demo dataset: {exc}', file=sys.stderr)
        market.close()
        return 1
    server = MarketServer((args.host, args.port), market, verbose=not args.quiet,
                          demo_accounts=not args.hide_demo_accounts)
    shown = 'localhost' if args.host in ('127.0.0.1', '::1') else args.host
    url = f'http://{shown}:{server.server_address[1]}'
    print(f'Mukalla Fish Market website is running at {url}')
    if args.host not in ('127.0.0.1', '::1', 'localhost'):
        print('WARNING: bound to a network address. Anyone on this network can reach the site.')
    print('Press Ctrl+C to stop.')
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nStopping.')
    finally:
        server.server_close()
        market.close()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
