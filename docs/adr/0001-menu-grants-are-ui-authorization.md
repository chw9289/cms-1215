# 1. Menu grants are UI authorization, not API authorization

- Status: accepted
- Date: 2026-12-16
- Spec: #1 (`spec/menu/menu.spec.md`)

## Context

The sidebar moves from a hard-coded Angular list to the database (Menu group, Menu item), and Admins decide per
AppRole which Menu items a role can see (Menu grant). Before this, hiding a menu was the only protection: any
signed-in user could open a hidden page by URL, and most API endpoints check no roles (only Admin-only actions
use the `Admin` policy).

We had three options:

1. Menu grants only hide sidebar entries.
2. Menu grants hide sidebar entries **and** an Angular route guard blocks the pages of Menu items the user cannot see.
3. Option 2, and every API controller also checks that the caller can see the matching Menu item.

## Decision

Option 2. Menu grants decide what a user sees in the sidebar and which pages open in the browser. They are not
API authorization: the API filters `GET /api/menu-groups/mine` by them, but other endpoints do not consult them.

- The Admin role sees every active Menu item without grants, so nobody can lock Admins out of menu maintenance.
- Pages that maintain the menu itself are Admin-only in both the route and the API (`Admin` policy).

## Consequences

- A user who calls the API directly (Swagger, curl) can still reach data behind a Menu item they cannot see.
  This is the same as before this change; API enforcement is a separate follow-up.
- Option 3 was rejected for now: it would tie API security to UI structure (routes, groups) that Admins edit freely,
  and a renamed route would silently change what an endpoint allows.
- When API authorization is added, it should be its own permission model; it may reuse Menu grants as input but
  should not be defined by the menu tree.
