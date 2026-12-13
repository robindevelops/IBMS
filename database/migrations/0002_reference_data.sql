-- Reference data (database design §8): not business data.
-- Roles, permissions, a starting chart of accounts and the single walk-in party.
-- No customers, bills, payments or balances are created here.

-- An inactive system user owns seeded rows. It cannot log in: '!' is not a valid password hash.
INSERT INTO users (id, username, full_name, password_hash, is_active)
VALUES ('00000000-0000-7000-8000-000000000001', 'system', 'System', '!', false);

INSERT INTO permissions (code, description) VALUES
  ('customers.view',            'See customers, khata and balances'),
  ('customers.manage',          'Add and edit customers'),
  ('customers.opening_balance', 'Enter a customer''s opening balance brought forward from paper'),
  ('bills.view',                'See bills'),
  ('bills.create',              'Record new bills'),
  ('bills.cancel',              'Cancel a saved bill'),
  ('payments.view',             'See payments received'),
  ('payments.create',           'Record payments received and allocate them to bills'),
  ('payments.reverse',          'Reverse a payment entered by mistake'),
  ('accounts.view',             'See cash, bank and wallet accounts'),
  ('accounts.manage',           'Add cash, bank and wallet accounts'),
  ('users.manage',              'Add users and change their roles'),
  ('audit.view',                'See the audit log');

INSERT INTO roles (id, code, name) VALUES
  ('00000000-0000-7000-8000-000000000101', 'OWNER',      'Owner'),
  ('00000000-0000-7000-8000-000000000102', 'ADMIN',      'Administrator'),
  ('00000000-0000-7000-8000-000000000103', 'ACCOUNTANT', 'Accountant'),
  ('00000000-0000-7000-8000-000000000104', 'SALES',      'Counter / salesman');

-- Owner: everything
INSERT INTO role_permissions (role_id, permission_code)
SELECT '00000000-0000-7000-8000-000000000101', code FROM permissions;

-- Administrator: everything except cancelling bills and reversing payments (security plan: owner only)
INSERT INTO role_permissions (role_id, permission_code)
SELECT '00000000-0000-7000-8000-000000000102', code FROM permissions WHERE code NOT IN ('bills.cancel', 'payments.reverse');

-- Accountant: records and views, no cancelling, no user management
INSERT INTO role_permissions (role_id, permission_code)
SELECT '00000000-0000-7000-8000-000000000103', code FROM permissions
WHERE code IN ('customers.view','customers.manage','customers.opening_balance','bills.view','bills.create','payments.view','payments.create','accounts.view','audit.view');

-- Counter / salesman: day-to-day bills and payments
INSERT INTO role_permissions (role_id, permission_code)
SELECT '00000000-0000-7000-8000-000000000104', code FROM permissions
WHERE code IN ('customers.view','customers.manage','bills.view','bills.create','payments.view','payments.create');

-- Starting chart of accounts. Bank accounts and mobile wallets are added by the owner
-- with their real names; none are invented here.
INSERT INTO accounts (id, code, name, type, parent_id, is_postable, requires_party, money_kind) VALUES
  ('00000000-0000-7000-8000-000000001100', '1100', 'Cash in Shop',                    'ASSET',     NULL, true,  false, 'CASH'),
  ('00000000-0000-7000-8000-000000001200', '1200', 'Bank Accounts',                   'ASSET',     NULL, false, false, NULL),
  ('00000000-0000-7000-8000-000000001250', '1250', 'Mobile Wallets',                  'ASSET',     NULL, false, false, NULL),
  ('00000000-0000-7000-8000-000000001300', '1300', 'Accounts Receivable (Customers)', 'ASSET',     NULL, true,  true,  NULL),
  ('00000000-0000-7000-8000-000000002300', '2300', 'Sales Tax Payable',               'LIABILITY', NULL, true,  false, NULL),
  ('00000000-0000-7000-8000-000000003100', '3100', 'Owner Capital',                   'EQUITY',    NULL, true,  false, NULL),
  ('00000000-0000-7000-8000-000000003200', '3200', 'Owner Drawings',                  'EQUITY',    NULL, true,  false, NULL),
  ('00000000-0000-7000-8000-000000003900', '3900', 'Opening Balance Equity',          'EQUITY',    NULL, true,  false, NULL),
  ('00000000-0000-7000-8000-000000004100', '4100', 'Sales',                           'INCOME',    NULL, true,  false, NULL),
  ('00000000-0000-7000-8000-000000004190', '4190', 'Sales Returns & Discounts',       'INCOME',    NULL, true,  false, NULL),
  ('00000000-0000-7000-8000-000000004300', '4300', 'Other Income (loading, cutting, delivery)', 'INCOME', NULL, true, false, NULL);

-- The single walk-in party for counter bills with no khata.
INSERT INTO parties (id, code, name, party_type, is_walk_in, created_by)
VALUES ('00000000-0000-7000-8000-000000010000', 'CUS-00000', 'Walk-in Customer', 'RETAIL', true, '00000000-0000-7000-8000-000000000001');
INSERT INTO customer_profiles (party_id) VALUES ('00000000-0000-7000-8000-000000010000');
