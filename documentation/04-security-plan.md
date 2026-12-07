# Task 8: Security Plan

## 1. What we are protecting, and from whom

| Asset | Why it matters |
|---|---|
| Customer khata and balances | Money owed to the business; disputes |
| Supplier balances and prices | Negotiating position |
| Cost prices and profit | Competitors, staff |
| Cash records | Theft detection |
| Customer personal data (phones, CNIC, NTN) | Privacy, trust |
| The database as a whole | The business's memory |

| Threat | Realistic example |
|---|---|
| **Insider misuse** (most likely) | An employee cancels a cash invoice after the customer leaves and pockets the cash; inflates a stock adjustment; gives unauthorized discounts |
| Shared or weak passwords | Everyone logs in as "admin" at the counter |
| Lost or stolen phone/PC with an active session | Someone opens the owner's dashboard |
| Internet attackers | Automated scans, password guessing, exploits of unpatched software |
| Data loss | Disk failure, ransomware, accidental deletion, VPS provider problem |
| Developer mistakes | A bug that exposes data or corrupts balances |

**Insiders are the biggest real risk for a shop**, so approvals, audit logs and immutability matter as much as firewalls.

## 2. Authentication

| Control | Design |
|---|---|
| Accounts | **One account per person**. No shared logins. This is the foundation of accountability |
| Password storage | **argon2id** (memory-hard hashing). Passwords are never stored or logged in plain text |
| Password policy | Minimum 10 characters; checked against a list of common passwords; no forced rotation (rotate only on suspicion) |
| 2FA | TOTP (Google Authenticator etc.) **mandatory for Owner and Admin**, optional for others; recovery codes printed and kept by the owner |
| Brute force | Per-account and per-IP rate limiting with progressive delays; lockout notification to the owner |
| Sessions | Random 256-bit ID in an `httpOnly`, `Secure`, `SameSite=Lax` cookie; stored hashed in DB; idle timeout (e.g. 8 h on counter PCs, 30 min for owner on mobile, configurable); absolute timeout; "log out all devices" |
| Counter PCs | Quick user switch; screen auto-locks after inactivity; optional short PIN to re-unlock for the same user within the session |
| Password reset | Only by Owner/Admin in the app (no email reset flow initially, which is one less attack path) |

## 3. Authorization (RBAC)

**Server-side, deny-by-default:** every API endpoint declares the permission it needs. Endpoints without a declaration are refused. Data-level filters apply too (e.g. a salesman sees only their own drafts; cost and profit fields are stripped from responses for roles without `costs.view`).

### Role matrix (starting point, owner to adjust)

| Capability | Owner | Admin | Accountant | Salesman | Inventory Mgr | Machine Op |
|---|---|---|---|---|---|---|
| Create & post sales | ✅ | ✅ | ✅ | ✅ | – | – |
| Discount beyond own limit | ✅ | approve | – | request | – | – |
| Cancel posted invoice | ✅ | request | request | – | – | – |
| Sales returns | ✅ | ✅ | ✅ | request | – | – |
| View cost price / profit | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Change selling prices | ✅ | request | – | – | – | – |
| Purchases | ✅ | ✅ | ✅ | – | ✅ (draft) | – |
| Stock adjustments | ✅ | request | – | – | request | – |
| Receive customer payments | ✅ | ✅ | ✅ | ✅ (counter) | – | – |
| Pay suppliers / expenses | ✅ | ✅ | ✅ | – | – | – |
| Journal vouchers | ✅ | – | ✅ (approval) | – | – | – |
| Financial reports | ✅ | ✅ | ✅ | – | – | – |
| Machine jobs | ✅ | ✅ | view | create | – | ✅ (own jobs) |
| Users & roles | ✅ | ✅ (not Owner role) | – | – | – | – |
| Backdate entries | ✅ | request | request | – | – | – |
| Lock periods | ✅ | – | ✅ | – | – | – |
| Audit log | ✅ | ✅ | – | – | – | – |

"request" = can initiate, but it goes to the **Approvals** inbox for Owner (or a designated approver).

### Approval workflow
Sensitive actions create an `approval_request` instead of executing. The approver sees the before/after and the requester's reason, then approves or rejects. On approval, the action runs **as a normal posting** (all rules still apply), and both people are recorded. Requests expire after a set time. **Nobody can approve their own request.**

## 4. Immutability: nobody can erase history

- Posted financial and stock records can't be updated or deleted: enforced by **DB triggers** and by **revoking `UPDATE`/`DELETE` privileges** from the application's database role on ledger tables.
- Corrections are reversals with a reason, a user and a time.
- The **audit log** is append-only (same protection). It records logins, failed logins, permission changes, price changes, approvals, cancellations, and before/after for master data edits.
- Separate DB roles: `ibms_app` (restricted), `ibms_migrator` (schema changes, used only by deployment), `ibms_readonly` (reports/BI), and a superuser that is never used by the app.
- Even the Owner can't delete posted history through the app. Owner powers are *visibility* and *approval*, not erasure. (With direct server root access, anything is technically possible, which is why off-site backups and their own access controls matter.)

## 5. Application security

| Risk | Control |
|---|---|
| SQL injection | Parameterized queries only (Drizzle); raw SQL reviewed; no string-concatenated SQL |
| XSS | React escapes output by default; no `dangerouslySetInnerHTML` with user data; strict Content-Security-Policy |
| CSRF | SameSite cookies + CSRF token (double-submit) on state-changing requests; JSON-only API |
| Input validation | Zod schemas on every endpoint (types, ranges, lengths, decimal precision); business validation in services |
| Mass assignment | Explicit DTOs; never pass request bodies straight to the DB |
| IDOR (accessing others' records by ID) | UUIDs are not secret. Every query is checked against permissions and scope |
| File uploads | Allow-list (JPEG, PNG, PDF), size limit (e.g. 10 MB), content sniffing (magic bytes), random stored file names, stored outside the web root, served only through an authorized endpoint with `Content-Disposition`; images re-encoded to strip metadata |
| Rate limiting | At the proxy (global) and in the app (login, exports, PDF generation) |
| Secrets | `.env` on the server only (permissions 600), never in git or frontend bundles; a password manager for the master copy; rotate on staff departures |
| Headers | HSTS, CSP, X-Content-Type-Options, Referrer-Policy, frame-ancestors none |
| Dependencies | Lockfile, Dependabot/Renovate, `pnpm audit` in CI; prompt patching of critical advisories |
| Error handling | Generic messages to users; details only in server logs; no stack traces in responses |
| Logging hygiene | Never log passwords, session IDs, full CNIC; mask phone numbers in logs |
| Shared links (WhatsApp PDFs) | Signed, expiring, unguessable URLs; rate limited; contain only that document |

## 6. Infrastructure security

| Area | Control |
|---|---|
| Server access | SSH keys only, no password login, no root login; non-standard user with sudo; `fail2ban` |
| Firewall | Only ports 80/443 (and SSH restricted to known IPs or via Tailscale) open; PostgreSQL **never** exposed to the internet |
| OS | Ubuntu LTS (or Debian stable) with unattended security updates; monthly reboot window |
| Containers | Non-root containers, minimal images, pinned versions, read-only filesystem where possible |
| HTTPS | TLS certificates via Let's Encrypt (automatic renewal); HTTP redirects to HTTPS |
| Database | Strong unique passwords per role; `scram-sha-256` auth; only reachable on the internal Docker network |
| Admin tools | No phpMyAdmin/pgAdmin on the public internet; DB access via SSH tunnel only |
| Provider account | 2FA on the VPS provider, domain registrar, and backup storage accounts. **Whoever controls these controls the business data** |

## 7. Backups (security view)

- **Encrypted before leaving the server** (age/GPG or restic). The storage provider never sees plaintext.
- **Separate credentials:** the server can write new backups but **can't delete** old ones (object lock / append-only bucket policy). Ransomware or an attacker on the server can't destroy backup history.
- **Keys stored off-server:** in a password manager, plus a sealed paper copy kept by the owner.
- **Restore tested** weekly (automated) and quarterly (manual drill). See the architecture document.

## 8. Privacy

- Collect only what's needed (CNIC/NTN only when a tax invoice needs it).
- Limit who can export customer lists (export permission; exports are audited).
- Pakistan's personal data protection legislation should be checked with the consultant before go-live. *Not yet researched.*

## 9. Operational security (people and process)

1. Staff leaving → deactivate the account the same day (sessions revoked immediately).
2. Monthly owner review: audit log summary, cancelled invoices, stock adjustments, discounts given, cash over/short.
3. Separation of duties where staff numbers allow: the person who receives cash isn't the only person who can record it.
4. No developer access to production data without a reason that the owner knows about. Developer actions on production are logged.
5. An incident checklist (lost device, suspected breach, server down, data error) kept in `backups/RUNBOOK.md` once implementation starts.
