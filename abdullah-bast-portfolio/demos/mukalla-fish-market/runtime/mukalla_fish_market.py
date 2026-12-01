"""Mukalla Fish Market: a standard-library-only, role-based OOP console app.
Python 3.10+. Dataset: data/seed_data.json. Run this file to start.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from getpass import getpass
import hashlib
import hmac
import json
from pathlib import Path
import secrets
import sqlite3

BASE = Path(__file__).resolve().parent
ROLES = {"manager", "employee", "seller", "customer"}
STAFF = {"manager", "employee"}
MAX_VALUE = Decimal("1000000000")


class MarketError(Exception):
    """An expected validation, permission or business-rule failure."""


def clean_text(value, label, limit=100):
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > limit:
        raise MarketError(f"{label} must contain 1 to {limit} characters.")
    value = value.strip()
    if any(ord(c) < 32 for c in value):
        raise MarketError(f"{label} contains control characters.")
    return value


def positive_id(value):
    if isinstance(value, bool) or not str(value).isdigit() or int(value) < 1 or int(value) > 2147483647:
        raise MarketError("ID must be a positive integer (maximum 2147483647).")
    return int(value)


def scaled(value, places, label, zero=False):
    """Reject non-finite, negative, over-precision and oversized inputs."""
    try:
        number = Decimal(str(value))
        if not number.is_finite() or number < 0 or (number == 0 and not zero) or number > MAX_VALUE:
            raise ValueError
        factor = 10 ** places
        integer = number * factor
        if integer != integer.to_integral_value():
            raise ValueError
        return int(integer)
    except (ValueError, InvalidOperation):
        raise MarketError(f"{label}: enter {'a non-negative' if zero else 'a positive'} number, "
                          f"at most {places} decimal places and <= {MAX_VALUE}.") from None


def total_minor(grams, price_minor):
    total = int((Decimal(grams) * Decimal(price_minor) / 1000).quantize(Decimal('1'), rounding=ROUND_HALF_UP))
    if total < 1 or total > 9000000000000000:
        raise MarketError("Sale total is outside the supported range.")
    return total


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 200000).hex()


@dataclass(frozen=True)
class Fish:
    fish_id: int
    name: str
    price_per_kg: Decimal
    quantity_kg: Decimal


@dataclass(frozen=True)
class Seller:
    seller_id: int
    name: str
    phone: str
    total_sales: Decimal


SCHEMA = """
CREATE TABLE IF NOT EXISTS sellers (
 seller_id INTEGER PRIMARY KEY CHECK(seller_id > 0), name TEXT NOT NULL,
 phone TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fishes (
 fish_id INTEGER PRIMARY KEY CHECK(fish_id > 0), name TEXT NOT NULL,
 price_minor INTEGER NOT NULL CHECK(price_minor > 0),
 quantity_g INTEGER NOT NULL CHECK(quantity_g >= 0),
 opening_g INTEGER NOT NULL CHECK(opening_g >= 0)
);
CREATE TABLE IF NOT EXISTS users (
 user_id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
 role TEXT NOT NULL CHECK(role IN ('manager','employee','seller','customer')),
 salt TEXT NOT NULL, password_hash TEXT NOT NULL,
 seller_id INTEGER UNIQUE REFERENCES sellers(seller_id),
 CHECK((role='seller' AND seller_id IS NOT NULL) OR (role!='seller' AND seller_id IS NULL))
);
CREATE TABLE IF NOT EXISTS sales (
 sale_id INTEGER PRIMARY KEY, fish_id INTEGER NOT NULL REFERENCES fishes(fish_id),
 seller_id INTEGER NOT NULL REFERENCES sellers(seller_id),
 employee_id INTEGER NOT NULL REFERENCES users(user_id), sold_at TEXT NOT NULL,
 quantity_g INTEGER NOT NULL CHECK(quantity_g > 0),
 price_minor INTEGER NOT NULL CHECK(price_minor > 0),
 total_minor INTEGER NOT NULL CHECK(total_minor > 0)
);
CREATE INDEX IF NOT EXISTS sales_seller_idx ON sales(seller_id);
CREATE VIEW IF NOT EXISTS seller_totals AS
 SELECT s.seller_id, s.name, s.phone, COALESCE(SUM(x.total_minor),0) AS total_minor
 FROM sellers s LEFT JOIN sales x ON x.seller_id=s.seller_id GROUP BY s.seller_id;
"""


class FishMarket:
    """Service permissions are enforced here, not only in console menus.

    Local classroom app: database file access itself is trusted. Sessions are
    held in memory and never accepted as caller-supplied roles or seller IDs.
    """
    def __init__(self, db_path=BASE / 'fish_market.db', market_name='Mukalla Fish Market'):
        self.market_name = market_name
        self._db = sqlite3.connect(str(db_path), timeout=10)
        self._db.row_factory = sqlite3.Row
        self._db.execute('PRAGMA foreign_keys=ON')
        self._db.executescript(SCHEMA)
        self._sessions = {}

    def close(self):
        self._sessions.clear()
        self._db.close()

    def _user(self, token, roles=ROLES):
        uid = self._sessions.get(token)
        user = self._db.execute('SELECT * FROM users WHERE user_id=?', (uid,)).fetchone()
        if user is None:
            raise MarketError('Please log in first.')
        if user['role'] not in roles:
            raise MarketError('Permission denied for this role.')
        return user

    def login(self, username, password):
        username = clean_text(username, 'Username', 40)
        user = self._db.execute('SELECT * FROM users WHERE username=?', (username,)).fetchone()
        salt = user['salt'] if user else '00' * 16
        digest = password_hash(password, salt)
        if user is None or not hmac.compare_digest(digest, user['password_hash']):
            raise MarketError('Invalid username or password.')
        token = secrets.token_urlsafe(32)
        self._sessions[token] = user['user_id']
        return token

    def logout(self, token):
        self._sessions.pop(token, None)

    def identity(self, token):
        user = self._user(token)
        return {'username': user['username'], 'role': user['role']}

    def _insert_user(self, username, password, role, seller_id=None):
        username = clean_text(username, 'Username', 40)
        if role not in ROLES:
            raise MarketError('Unknown role.')
        if not isinstance(password, str) or len(password) < 10 or len(password) > 128:
            raise MarketError('Password must contain 10 to 128 characters.')
        if (role == 'seller') != (seller_id is not None):
            raise MarketError('Seller accounts must link to exactly one seller.')
        salt = secrets.token_hex(16)
        self._db.execute('INSERT INTO users(username,role,salt,password_hash,seller_id) VALUES(?,?,?,?,?)',
                         (username, role, salt, password_hash(password, salt), seller_id))

    def create_user(self, token, username, password, role, seller_id=None):
        """Administrative support function beyond the supplied diagram."""
        self._user(token, {'manager'})
        if seller_id is not None:
            seller_id = positive_id(seller_id)
        try:
            with self._db:
                self._insert_user(username, password, role, seller_id)
        except sqlite3.IntegrityError:
            raise MarketError('Username/seller already linked, or seller does not exist.') from None

    def change_password(self, token, old_password, new_password):
        user = self._user(token)
        if not hmac.compare_digest(password_hash(old_password, user['salt']), user['password_hash']):
            raise MarketError('Current password is incorrect.')
        if not 10 <= len(new_password) <= 128:
            raise MarketError('Password must contain 10 to 128 characters.')
        salt = secrets.token_hex(16)
        with self._db:
            self._db.execute('UPDATE users SET salt=?,password_hash=? WHERE user_id=?',
                             (salt, password_hash(new_password, salt), user['user_id']))
        self._sessions = {t: uid for t, uid in self._sessions.items() if uid != user['user_id'] or t == token}

    @staticmethod
    def _fish(row):
        return Fish(row['fish_id'], row['name'], Decimal(row['price_minor']) / 100,
                    Decimal(row['quantity_g']) / 1000)

    @staticmethod
    def _seller(row):
        return Seller(row['seller_id'], row['name'], row['phone'], Decimal(row['total_minor']) / 100)

    def show_all_fishes(self, token):
        self._user(token, STAFF | {'customer'})
        return [self._fish(r) for r in self._db.execute('SELECT * FROM fishes ORDER BY fish_id')]

    def find_fish_by_id(self, token, fish_id):
        self._user(token, STAFF | {'customer'})
        row = self._db.execute('SELECT * FROM fishes WHERE fish_id=?', (positive_id(fish_id),)).fetchone()
        if row is None:
            raise MarketError('Fish not found.')
        return self._fish(row)

    def show_all_sellers(self, token):
        self._user(token, STAFF)
        return [self._seller(r) for r in self._db.execute('SELECT * FROM seller_totals ORDER BY seller_id')]

    def find_seller_by_id(self, token, seller_id):
        self._user(token, STAFF)
        return self._get_seller(positive_id(seller_id))

    def _get_seller(self, seller_id):
        row = self._db.execute('SELECT * FROM seller_totals WHERE seller_id=?', (seller_id,)).fetchone()
        if row is None:
            raise MarketError('Seller not found.')
        return self._seller(row)

    def own_details(self, token):
        return self._get_seller(self._user(token, {'seller'})['seller_id'])

    def view_sales(self, token, seller_id=None):
        user = self._user(token, STAFF | {'seller'})
        if user['role'] == 'seller':
            # A seller cannot select someone else's identity, even via the API.
            if seller_id is not None and positive_id(seller_id) != user['seller_id']:
                raise MarketError('You can only view your own sales.')
            seller_id = user['seller_id']
        if seller_id is not None:
            seller_id = positive_id(seller_id)
            self._get_seller(seller_id)
        query = '''SELECT x.*, f.name AS fish_name, s.name AS seller_name,
                   u.username AS recorded_by FROM sales x
                   JOIN fishes f ON f.fish_id=x.fish_id JOIN sellers s ON s.seller_id=x.seller_id
                   JOIN users u ON u.user_id=x.employee_id'''
        args = ()
        if seller_id is not None:
            query += ' WHERE x.seller_id=?'
            args = (seller_id,)
        return [dict(r) for r in self._db.execute(query + ' ORDER BY x.sale_id', args)]

    def add_fish(self, token, fish: Fish):
        self._user(token, STAFF)
        values = (positive_id(fish.fish_id), clean_text(fish.name, 'Fish name'),
                  scaled(fish.price_per_kg, 2, 'Price'), scaled(fish.quantity_kg, 3, 'Quantity', zero=True))
        try:
            with self._db:
                self._db.execute('INSERT INTO fishes VALUES(?,?,?,?,?)', (*values, values[3]))
        except sqlite3.IntegrityError:
            raise MarketError('Fish ID already exists.') from None

    def add_seller(self, token, seller_id, name, phone):
        self._user(token, STAFF)
        values = (positive_id(seller_id), clean_text(name, 'Seller name'), clean_text(phone, 'Phone', 30))
        try:
            with self._db:
                self._db.execute('INSERT INTO sellers VALUES(?,?,?)', values)
        except sqlite3.IntegrityError:
            raise MarketError('Seller ID already exists.') from None

    def _record_sale(self, fish_id, seller_id, grams, employee_id, sold_at):
        fish = self._db.execute('SELECT * FROM fishes WHERE fish_id=?', (fish_id,)).fetchone()
        if fish is None:
            raise MarketError('Fish not found.')
        self._get_seller(seller_id)
        total = total_minor(grams, fish['price_minor'])
        updated = self._db.execute('UPDATE fishes SET quantity_g=quantity_g-? WHERE fish_id=? AND quantity_g>=?',
                                   (grams, fish_id, grams))
        if updated.rowcount != 1:
            raise MarketError('Not enough quantity available.')
        cur = self._db.execute('''INSERT INTO sales(fish_id,seller_id,employee_id,sold_at,quantity_g,price_minor,total_minor)
                                  VALUES(?,?,?,?,?,?,?)''',
                               (fish_id, seller_id, employee_id, sold_at, grams, fish['price_minor'], total))
        return {'sale_id': cur.lastrowid, 'total_yer': Decimal(total) / 100,
                'remaining_kg': Decimal(fish['quantity_g'] - grams) / 1000}

    def sell_fish(self, token, fish_id, seller_id, quantity):
        user = self._user(token, {'employee'})
        fish_id, seller_id = positive_id(fish_id), positive_id(seller_id)
        grams = scaled(quantity, 3, 'Quantity')
        # All three include steps succeed together or roll back together.
        with self._db:
            self._db.execute('BEGIN IMMEDIATE')
            return self._record_sale(fish_id, seller_id, grams, user['user_id'],
                                     datetime.now(timezone.utc).isoformat(timespec='seconds'))

    def initialize_demo(self, dataset=BASE / 'data' / 'seed_data.json'):
        """Load a trusted project seed exactly once; never merge over live data."""
        if any(self._db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0]
               for table in ('users', 'fishes', 'sellers', 'sales')):
            return False
        data = json.loads(Path(dataset).read_text(encoding='utf-8'))
        with self._db:
            for row in data['sellers']:
                self._db.execute('INSERT INTO sellers VALUES(?,?,?)',
                                 (positive_id(row['seller_id']), clean_text(row['name'], 'Name'),
                                  clean_text(row['phone'], 'Phone', 30)))
            for row in data['fishes']:
                grams = scaled(row['opening_quantity_kg'], 3, 'Quantity', zero=True)
                self._db.execute('INSERT INTO fishes VALUES(?,?,?,?,?)',
                                 (positive_id(row['fish_id']), clean_text(row['name'], 'Name'),
                                  scaled(row['price_per_kg_yer'], 2, 'Price'), grams, grams))
            for row in data['users']:
                self._insert_user(row['username'], row['demo_password'], row['role'], row.get('seller_id'))
            for row in data['sales']:
                employee = self._db.execute('SELECT * FROM users WHERE username=?', (row['employee_username'],)).fetchone()
                if not employee or employee['role'] != 'employee':
                    raise MarketError('Seed sale must be recorded by an employee.')
                timestamp = datetime.fromisoformat(row['sold_at'])
                if timestamp.tzinfo is None:
                    raise MarketError('Seed timestamps must include a timezone.')
                self._record_sale(positive_id(row['fish_id']), positive_id(row['seller_id']),
                                  scaled(row['quantity_kg'], 3, 'Quantity'), employee['user_id'], timestamp.isoformat())
        return True


def print_fishes(rows):
    print('\nID    Fish                      Price (YER/kg)     Available (kg)')
    for f in rows:
        print(f'{f.fish_id:<6}{f.name:<26}{f.price_per_kg:>14,.2f}{f.quantity_kg:>19,.3f}')
    if not rows:
        print('No fish found.')


def print_sellers(rows):
    for s in rows:
        print(f'ID: {s.seller_id} | {s.name} | Phone: {s.phone} | Total: {s.total_sales:,.2f} YER')
    if not rows:
        print('No sellers found.')


def print_sales(rows):
    for r in rows:
        print(f"#{r['sale_id']} | {r['sold_at']} | {r['fish_name']} | Seller {r['seller_id']} | "
              f"{Decimal(r['quantity_g']) / 1000:.3f} kg | {Decimal(r['total_minor']) / 100:.2f} YER | {r['recorded_by']}")
    if not rows:
        print('No sales found.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', type=Path, default=BASE / 'fish_market.db')
    parser.add_argument('--dataset', type=Path, default=BASE / 'data' / 'seed_data.json')
    args = parser.parse_args()
    market = FishMarket(args.db)
    try:
        if market.initialize_demo(args.dataset):
            print('Demo dataset loaded. Accounts and instructions: README_AR.md')
        while True:
            print('\n=== Mukalla Fish Market ===\n1. Log in\n0. Exit')
            selection = input('Choice: ').strip()
            if selection == '0':
                break
            if selection != '1':
                print('Invalid choice.')
                continue
            try:
                token = market.login(input('Username: '), getpass('Password: '))
            except MarketError as exc:
                print(f'Error: {exc}')
                continue
            role = market.identity(token)['role']
            while True:
                print(f'\n--- {role.upper()} ---')
                menu = {'9': 'Change password', '0': 'Log out'}
                if role in STAFF | {'customer'}:
                    menu.update({'1': 'View fish, prices and quantities', '2': 'Search fish by ID'})
                if role in STAFF:
                    menu.update({'3': 'View sellers', '4': 'Search seller and view sales',
                                 '5': 'Add fish type', '6': 'Add seller'})
                if role == 'employee':
                    menu['7'] = 'Record sale'
                if role == 'manager':
                    menu['8'] = 'Create user account (administration)'
                if role == 'seller':
                    menu.update({'1': 'View own details', '2': 'View own sales'})
                for key in sorted(menu):
                    print(f'{key}. {menu[key]}')
                choice = input('Choice: ').strip()
                if choice == '0':
                    market.logout(token)
                    break
                try:
                    if choice not in menu:
                        raise MarketError('Invalid choice.')
                    if choice == '9':
                        old, new = getpass('Current password: '), getpass('New password (10+ chars): ')
                        if new != getpass('Confirm new password: '):
                            raise MarketError('Passwords do not match.')
                        market.change_password(token, old, new)
                        print('Password changed.')
                    elif role == 'seller':
                        if choice == '1':
                            print_sellers([market.own_details(token)])
                        else:
                            print_sales(market.view_sales(token))
                    elif choice == '1':
                        print_fishes(market.show_all_fishes(token))
                    elif choice == '2':
                        print_fishes([market.find_fish_by_id(token, input('Fish ID: '))])
                    elif choice == '3':
                        print_sellers(market.show_all_sellers(token))
                    elif choice == '4':
                        sid = input('Seller ID: ')
                        print_sellers([market.find_seller_by_id(token, sid)])
                        print_sales(market.view_sales(token, sid))
                    elif choice == '5':
                        fish = Fish(input('Fish ID: '), input('Fish name: '), input('Price YER/kg: '), input('Opening kg: '))
                        market.add_fish(token, fish)
                        print('Fish added.')
                    elif choice == '6':
                        market.add_seller(token, input('Seller ID: '), input('Name: '), input('Phone: '))
                        print('Seller added. A manager can create the linked login account.')
                    elif choice == '7':
                        fid, sid, kg = input('Fish ID: '), input('Seller ID: '), input('Quantity kg: ')
                        f = market.find_fish_by_id(token, fid)
                        s = market.find_seller_by_id(token, sid)
                        grams = scaled(kg, 3, 'Quantity')
                        print(f'{f.name} | {s.name} | {kg} kg | {Decimal(total_minor(grams, scaled(f.price_per_kg, 2, "Price"))) / 100:.2f} YER')
                        if input('Confirm sale? [y/N]: ').strip().lower() == 'y':
                            result = market.sell_fish(token, fid, sid, kg)
                            print(f"Sale #{result['sale_id']} saved. Total {result['total_yer']:.2f} YER. Remaining {result['remaining_kg']:.3f} kg.")
                        else:
                            print('Sale cancelled.')
                    elif choice == '8':
                        name = input('Username: ')
                        new_role = input('Role (manager/employee/seller/customer): ').strip().lower()
                        sid = input('Seller ID: ') if new_role == 'seller' else None
                        market.create_user(token, name, getpass('Password (10+ chars): '), new_role, sid)
                        print('User created.')
                except (MarketError, sqlite3.IntegrityError) as exc:
                    print(f'Error: {exc}')
    except (EOFError, KeyboardInterrupt):
        print('\nGoodbye.')
    finally:
        market.close()


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, MarketError, sqlite3.Error) as exc:
        print(f'Unable to run the market: {exc}')
        raise SystemExit(1)
