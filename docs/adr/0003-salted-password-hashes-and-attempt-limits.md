# 3. Passwords are stored as salted PBKDF2 and password attempts are rate limited

- Status: accepted
- Date: 2026-12-18
- Spec: `spec/auth/AppUser.md` (Password hashing)

## Context

`AppUser.PasswordHash` held SHA-256 of the password, unsalted, and login had no attempt limit. A copy of the table
would give away every password that is in a list of common passwords at once (equal passwords have equal hashes, and
SHA-256 is fast to compute), and anyone could keep guessing at `POST /api/auth/login`. The whole-project review of
2026-12-18 raised both; the owner chose to fix both.

Only this API reads `PasswordHash` (the `database/*.sql` scripts just define the column, `nvarchar(800)`).

## Decision

- Hash with PBKDF2-HMAC-SHA256 (in .NET, no new package), 600,000 iterations (OWASP's figure), a random 16-byte salt per
  hash, stored as `pbkdf2-sha256$<iterations>$<salt>$<hash>` so the iteration count can rise later.
- Keep accepting the old SHA-256 values and replace each one at that user's next successful login, without changing
  `PasswordUpdatedTime`: no forced reset, no signed-out sessions, no migration script.
- Limit login to 10 attempts per minute per client IP, and change-password to 10 per minute per signed-in user, with
  ASP.NET Core's rate limiter (429 + `Retry-After`). The numbers are in appsettings.
- No per-account lockout: it would let anyone lock a known user out by failing on purpose.

## Consequences

- A user who never logs in again keeps an unsalted hash. An Admin reset (or the user changing the password) replaces it.
- Every password check now costs about 0.1 s of CPU on the API (80 ms measured on the development machine), by
  design; the attempt limit keeps that from being used to load the server.
- Anything else that ever checks passwords against `AppUser` must use the same format.
- The limits are in memory per API process; behind a reverse proxy, forwarded headers must be set up or all clients
  share one IP limit (`docs/setup-notes.md`). Successful logins count toward the limit too, so an eleventh sign-in within
  the same minute from one shared IP (an office behind one address) gets a 429.
- Going back to plain SHA-256 is not possible for users who have already been upgraded: their old value is gone.
