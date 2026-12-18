# Access matrix — Role-based access control (QA run 2026-12-18)

Roles: **Anon** (no token), **User** (`user1@example.com`, role `User`), **Admin** (`admin@example.com`, role `Admin`).
Rule key: **A** = Admin only (`[Authorize(Policy=Admin)]`) · **S** = any signed-in user · **K** = API key only (`X-Api-Key`) · **P** = public.
Expected: A → 401 / 403 / allowed · S → 401 / allowed / allowed · K → 401 with any JWT.
"Allowed" = not 401/403 (writes were sent malformed JSON or id 999999, so 400/404 is the allowed outcome and nothing was written).

## 1. Frontend routes

| Route | Anon | User (user1) | Admin | How enforced |
|---|---|---|---|---|
| `/featured-promo-items` | → /login | open (granted) | open | menuGuard (menu grant) |
| `/token-dashboard` | → /login | open (granted) | open | menuGuard |
| `/token-usages` | → /login | open, no 使用者 filter | open, with 使用者 filter | menuGuard + API own-data rule |
| `/api-keys` | → /login | open (granted) | open | menuGuard |
| `/courses`, `/courses/new` | → /login | open (granted) | open | menuGuard |
| `/partners`, `/partners/new` | → /login | open (granted) | open | menuGuard |
| `/course-groups`, `/course-groups/new` | → /login | open (granted) | open | menuGuard |
| `/publish-statuses`, `/new` | → /login | **blocked** → home + 無權限 toast (not granted) | open | menuGuard |
| `/app-roles`, `/new` | → /login | **blocked** → home | open | `requiredRole: Admin` |
| `/app-users`, `/new` | → /login | **blocked** → home | open | `requiredRole: Admin` |
| `/menu-groups` | → /login | **blocked** → home | open | `requiredRole: Admin` |
| `/menu-authorizations` | → /login | **blocked** → home | open | `requiredRole: Admin` |
| `/profile` | → /login | open | open | menuFree |
| `/login` (signed in) | form | → home | → home | guestGuard |
| unknown URL | → /login | → home | → home | landingGuard |
| `/login?returnUrl=//evil.example/x` | — | stays on localhost (home) | — | safeReturnUrl |

Sidebar — user1: 上稿作業, Token 使用量總覽, Token 使用量, 我的 API 金鑰, 課程, 合作廠商, 課程群組 (+ My Profile).
Admin: all of the above + 角色, 使用者, 發布狀態, 選單管理, 選單權限. Every route matched expectation: **PASS**.

## 2. API endpoints (status codes observed)

|---|---|---|---|---|---|
| POST /api/auth/login | P | (skipped: rate-limited, tested separately) | | | |
| PUT /api/auth/profile | S | 401 | 400 | 400 | PASS |
| POST /api/auth/change-password | S | 401 | 400 | 400 | PASS |
| POST /api/auth/reset-password | A | 401 | 403 | 400 | PASS |
| GET /api/app-roles | A | 401 | 403 | 200 | PASS |
| POST /api/app-roles/query | A | 401 | 403 | 400 | PASS |
| GET /api/app-roles/999999 | A | 401 | 403 | 404 | PASS |
| POST /api/app-roles | A | 401 | 403 | 400 | PASS |
| PUT /api/app-roles | A | 401 | 403 | 400 | PASS |
| DELETE /api/app-roles/999999 | A | 401 | 403 | 404 | PASS |
| GET /api/app-roles/999999/menu-items | A | 401 | 403 | 404 | PASS |
| PUT /api/app-roles/999999/menu-items | A | 401 | 403 | 400 | PASS |
| GET /api/app-users | A | 401 | 403 | 200 | PASS |
| POST /api/app-users/query | A | 401 | 403 | 400 | PASS |
| GET /api/app-users/999999 | A | 401 | 403 | 404 | PASS |
| POST /api/app-users | A | 401 | 403 | 400 | PASS |
| PUT /api/app-users | A | 401 | 403 | 400 | PASS |
| DELETE /api/app-users/999999 | A | 401 | 403 | 404 | PASS |
| GET /api/menu-groups/mine | S | 401 | 200 | 200 | PASS |
| GET /api/menu-groups | A | 401 | 403 | 200 | PASS |
| POST /api/menu-groups | A | 401 | 403 | 400 | PASS |
| PUT /api/menu-groups/999999 | A | 401 | 403 | 400 | PASS |
| DELETE /api/menu-groups/999999 | A | 401 | 403 | 404 | PASS |
| PUT /api/menu-groups/order | A | 401 | 403 | 400 | PASS |
| PUT /api/menu-groups/999999/item-order | A | 401 | 403 | 400 | PASS |
| POST /api/menu-items | A | 401 | 403 | 400 | PASS |
| PUT /api/menu-items/999999 | A | 401 | 403 | 400 | PASS |
| DELETE /api/menu-items/999999 | A | 401 | 403 | 404 | PASS |
| GET /api/lookups/app-users | A | 401 | 403 | 200 | PASS |
| GET /api/lookups/app-roles | A | 401 | 403 | 200 | PASS |
| GET /api/lookups/publish-statuses | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/partners | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/course-groups | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/courses | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/certifications | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/job-categories | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/training-centers | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/models | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/agent-types | S | 401 | 200 | 200 | PASS |
| GET /api/lookups/promotions | S | 401 | 200 | 200 | PASS |
| GET /api/courses | S | 401 | 200 | 200 | PASS |
| POST /api/courses/query | S | 401 | 400 | 400 | PASS |
| GET /api/courses/999999 | S | 401 | 404 | 404 | PASS |
| POST /api/courses | S | 401 | 400 | 400 | PASS |
| PUT /api/courses | S | 401 | 400 | 400 | PASS |
| DELETE /api/courses/999999 | S | 401 | 404 | 404 | PASS |
| GET /api/course-groups | S | 401 | 200 | 200 | PASS |
| POST /api/course-groups/query | S | 401 | 400 | 400 | PASS |
| GET /api/course-groups/999999 | S | 401 | 404 | 404 | PASS |
| POST /api/course-groups | S | 401 | 400 | 400 | PASS |
| PUT /api/course-groups | S | 401 | 400 | 400 | PASS |
| DELETE /api/course-groups/999999 | S | 401 | 404 | 404 | PASS |
| GET /api/partners | S | 401 | 200 | 200 | PASS |
| POST /api/partners/query | S | 401 | 400 | 400 | PASS |
| GET /api/partners/999999 | S | 401 | 404 | 404 | PASS |
| POST /api/partners | S | 401 | 400 | 400 | PASS |
| PUT /api/partners | S | 401 | 400 | 400 | PASS |
| DELETE /api/partners/999999 | S | 401 | 404 | 404 | PASS |
| GET /api/publish-statuses | S | 401 | 200 | 200 | PASS |
| POST /api/publish-statuses/query | S | 401 | 400 | 400 | PASS |
| GET /api/publish-statuses/999999 | S | 401 | 404 | 404 | PASS |
| POST /api/publish-statuses | S | 401 | 400 | 400 | PASS |
| PUT /api/publish-statuses | S | 401 | 400 | 400 | PASS |
| DELETE /api/publish-statuses/999999 | S | 401 | 404 | 404 | PASS |
| GET /api/courses/999999/pdf | S | 401 | 404 | 404 | PASS |
| POST /api/featured-promo-items/query | S | 401 | 400 | 400 | PASS |
| GET /api/featured-promo-items/999999 | S | 401 | 404 | 404 | PASS |
| POST /api/featured-promo-items | S | 401 | 400 | 400 | PASS |
| PUT /api/featured-promo-items | S | 401 | 400 | 400 | PASS |
| DELETE /api/featured-promo-items/999999 | S | 401 | 404 | 404 | PASS |
| POST /api/featured-promo-items/999999/move-up | S | 401 | 404 | 404 | PASS |
| POST /api/featured-promo-items/999999/move-down | S | 401 | 404 | 404 | PASS |
| GET /api/api-keys | S | 401 | 200 | 200 | PASS |
| POST /api/api-keys | S | 401 | 400 | 400 | PASS |
| DELETE /api/api-keys/999999 | S | 401 | 404 | 404 | PASS |
| GET /api/token-usages | S | 401 | 400 | 400 | PASS |
| GET /api/token-usages/dashboard | S | 401 | 400 | 400 | PASS |
| POST /api/client-errors | S | 401 | 400 | 400 | PASS |
| PUT /api/token-usage-reports/qa-session | K | 401 | 401 | 401 | PASS |


`POST /api/auth/login` was not swept (rate-limited to 10/window); it was exercised by the logins themselves (200 for both accounts, 401 for a wrong field name).

## 3. Extra probes

| Probe | Expected | Observed | Result |
|---|---|---|---|
| user1 JWT with payload role changed to Admin (original signature) | 401 | 401 | PASS |
| `alg: none` token claiming Admin | 401 | 401 | PASS |
| Tampered signature | 401 | 401 | PASS |
| Payload `exp` in the past (re-signed impossible, sig invalid) | 401 | 401 | PASS |
| Garbage token | 401 | 401 | PASS |
| Bogus `X-Api-Key` on a JWT endpoint (`/api/courses`) | 401 | 401 | PASS |
| user1 JWT on `PUT /api/token-usage-reports/*` (API-key only) | 401 | 401 | PASS |
| user1 `GET /api/token-usages?userId=admin@example.com` | only user1 rows | 0 rows (admin: 6 rows of admin) | PASS |
| user1 `GET /api/token-usages/dashboard?userId=admin@example.com` | user1 totals only | all KPIs 0 (admin: $157.29) | PASS |
| user1 `GET /api/lookups/agent-types` | user1's only | `[]` (admin: 6 types) | PASS |
| user1 revoke someone else's API key | 404, no effect | static: `UPDATE … WHERE pkid=@pkid AND UserId=@userId` (not live-probed, to avoid revoking a real key) | PASS (static) |
| Admin `POST /api/auth/reset-password` user1 | 204 | 204 (used to unblock user1's login) | PASS |

## 4. Known design gap (not a bug)

Menu grants are UI authorization only (ADR 0001). user1 has **no** 發布狀態 grant and the page is blocked,
but `GET/POST/PUT/DELETE /api/publish-statuses` all accept user1's token (200/400/404 above). The same holds for
every non-Admin data API: any signed-in user can read and write courses, partners, course-groups, featured promo
items and publish statuses by calling the API directly. API-level permissions are a documented follow-up in the ADR.
