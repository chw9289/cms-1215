https://github.com/chw9289/cms-1215/issues/1

## Problem Statement

The sidebar menu is hard-coded in the Angular app. Every new page needs a code change and a deploy to appear in the menu, and labels, icons and order can only be changed by a developer. Visibility is all-or-nothing per group: the 系統管理 group is shown only to the Admin role, and every other entry is shown to every signed-in user. There is no way to decide, per AppRole, which pages a user should see. Hiding is also the only protection: any signed-in user can open a hidden page by typing its URL.

## Solution

The menu moves into the database as a two-level tree of menu groups and menu items, each with a Traditional Chinese and an English label, an icon, a display order and an active flag. Admins maintain the tree on a Menu editor page and decide which menu items each AppRole can see on a Menu authorization page.

When a user signs in, the sidebar shows only the active items granted to any of their roles, grouped under their active groups. The Admin role always sees every active item. Pages that belong to a menu item the user cannot see are blocked in the browser, and the default landing page becomes the first page the user can see.

## User Stories

1. As a signed-in user, I want the sidebar to show only the pages I am allowed to use, so that I am not confused by entries I cannot work with.
2. As a signed-in user with several roles, I want to see every item granted to any of my roles, so that I can do all the work my roles allow.
3. As a signed-in user, I want a menu group to disappear when none of its items are visible to me, so that I don't see empty headings.
4. As a signed-in user, I want menu labels shown in both Traditional Chinese and English (e.g. "課程 Course"), so that the menu looks the same as it does today.
5. As a signed-in user, I want menu groups and items to appear in the order the Admin set, so that the menu is predictable.
6. As a signed-in user, I want each menu entry to keep its icon, so that I can scan the menu quickly.
7. As a signed-in user, I want menu groups to stay expandable and collapsible as they are today, so that I can focus on the section I use.
8. As a signed-in user, I want to be sent to the first page I can see after signing in, so that I never land on a page I am not allowed to use.
9. As a signed-in user with no visible menu items, I want to land on My Profile, so that I still have a working page and can sign out.
10. As a signed-in user, I want a page that belongs to a menu item I cannot see to be blocked even if I type its URL, so that hiding an item actually keeps me out of its page.
11. As a signed-in user, I want a blocked page to send me back to my landing page with a 「無權限」 message, so that I understand what happened.
12. As a signed-in user, I want the list, new, detail and edit pages of a feature to all be covered by that feature's single menu item, so that access is consistent across the feature.
13. As a signed-in user, I want pages that are not in the menu (such as My Profile) to stay open to me, so that my account features keep working.
14. As a signed-in user, I want to see an error message and an empty sidebar if the menu fails to load, and for menu pages to stay blocked, so that a failure never shows me more than I'm allowed to see.
15. As a signed-in user, I want grant changes to take effect when I reload the page, so that I don't have to sign out to pick them up.
16. As an Admin, I want to see every active menu item without needing grants, so that I can never lock myself out.
17. As an Admin, I want a Menu editor page under 系統管理 that shows all groups and their items as one tree, including inactive entries, so that I can see the whole menu at once.
18. As an Admin, I want to create a menu group with a Chinese label, an English label and an optional icon, so that I can add a new section.
19. As an Admin, I want to edit a menu group's labels, icon and active flag, so that I can rename, restyle or hide a section.
20. As an Admin, I want to delete an empty menu group, so that I can remove sections that are no longer used.
21. As an Admin, I want deleting a group that still has items to be refused with a clear message, so that I don't remove items by accident.
22. As an Admin, I want to create a menu item in a group with Chinese and English labels, a route and an optional icon, so that a new page appears in the menu.
23. As an Admin, I want to edit a menu item's labels, route, icon, group and active flag, so that I can fix or move entries.
24. As an Admin, I want to move an item to another group by changing its group, so that I can reorganise the menu.
25. As an Admin, I want to delete a menu item, with its grants removed too, so that no orphan grants are left behind.
26. As an Admin, I want to deactivate a group or item instead of deleting it, so that I can hide it temporarily and keep its grants.
27. As an Admin, I want inactive groups and items hidden from everyone, including me, so that deactivating really takes an entry out of the menu.
28. As an Admin, I want to reorder groups, and items within a group, with up and down buttons, so that I control the menu order.
29. As an Admin, I want a route to be validated as a single path segment starting with "/" (e.g. "/courses"), so that menu entries always match real pages.
30. As an Admin, I want a duplicate route to be refused with a clear message, so that two items never claim the same page.
31. As an Admin, I want a live preview of the icon class I type (e.g. "pi pi-book"), so that I can check the icon before saving.
32. As an Admin, I want my own sidebar to refresh straight after I save a change in the Menu editor, so that I can see the result at once.
33. As an Admin, I want a Menu authorization page under 系統管理 where I pick a role and see a checkbox tree of all groups and items, so that I can see at a glance what that role can see.
34. As an Admin, I want inactive groups and items marked as inactive in the authorization tree, so that I know which grants have no effect right now.
35. As an Admin, I want to tick or untick items for a role and save them in one go, so that changing a role's menu is quick and atomic.
36. As an Admin, I want the Admin role shown as "all items (built-in)" and read-only on the authorization page, so that I don't think its grants matter.
37. As an Admin, I want the Menu editor and Menu authorization entries to stay Admin-only, and shown as locked to Admin, even if someone grants them to another role, so that only Admins can change the menu.
38. As an Admin, I want deleting an AppRole to remove that role's menu grants too, so that role deletion keeps working.
39. As an Admin, I want granting an unknown item or the Admin role to be refused, so that grants stay meaningful.
40. As a non-Admin user, I want every menu maintenance and authorization API call to be refused, so that only Admins can change the menu.
41. As an existing user, I want to see the same menu after the migration as before (首頁 and 課程管理 for everyone, 系統管理 for Admins), so that the rollout changes nothing for me.
42. As an Admin, I want two new entries under 系統管理 (選單管理 Menu, 選單權限 Menu Auth) after the migration, so that I can reach the new pages.
43. As a developer, I want the migration and seed script to be safe to run more than once, so that every environment can be set up the same way.
44. As a developer adding a feature, I want to add its menu entry by inserting a row in the menu SQL script instead of editing the Angular app, so that the menu has a single source of truth.
45. As a developer adding a feature, I want a new menu item to start with no grants, so that it is Admin-only until an Admin grants it to roles.

## Implementation Decisions

**Scope**
- Menu grants control what users see in the menu and which pages open in the browser. They are not API authorization. Apart from the new Admin-only endpoints, API endpoints are unchanged. Enforcing grants in the API is a follow-up, to be recorded in an ADR.

**Schema** (new SQL script, idempotent, follows the existing `pkid` / `{Table}_pkid` / `DisplayOrder` / constraint-naming conventions, no audit columns)

```sql
MenuGroup  (pkid int IDENTITY PK, LabelZh nvarchar(100), LabelEn nvarchar(100),
            Icon nvarchar(100) NULL, DisplayOrder int, IsActive bit DF 1)
MenuItem   (pkid int IDENTITY PK, MenuGroup_pkid int FK→MenuGroup,
            LabelZh, LabelEn, Route nvarchar(200), Icon NULL, DisplayOrder int, IsActive bit DF 1,
            IX_MenuItem_Route UNIQUE)
AppRoleMenuItem (RoleId nvarchar(200) FK→AppRole ON DELETE CASCADE,
                 MenuItem_pkid int FK→MenuItem ON DELETE CASCADE,
                 PK (RoleId, MenuItem_pkid))
```

- The tree is fixed at two levels: a group holds items, and only items have a route.
- The grant table uses the `RoleId` natural key, like `AppUserRole`.
- Deleting a group is not cascaded. A non-empty group cannot be deleted.

**Seed**
- Today's 3 groups and 7 items, with their labels, icons and order.
- Two new items under 系統管理: 選單管理 Menu (`/menu-groups`) and 選單權限 Menu Auth (`/menu-authorizations`).
- Every 首頁 and 課程管理 item is granted to every existing role except Admin. 系統管理 items get no grants and are visible through the Admin bypass, as today.

**Visibility rules**
- A user sees active items in active groups that are granted to any of their roles (union, with no deny rules). The roles come from the token's role claims.
- The Admin role sees every active item, with or without grants.
- Grants are per item only. A group is shown if at least one of its items is visible.
- Every item needs an explicit grant; there is no "visible to everyone" flag.
- Labels are rendered as `"{LabelZh} {LabelEn}"`. There is no language switch.
- These rules live in API code above the repository. The repository only returns the raw tree and the grants for the given roles.

**Route rules**
- A route is required and has the form `/segment`: a leading slash, one path segment, no query string. Routes are unique.
- The browser guard matches the first URL segment, so the `/courses` item also covers `/courses/new`, `/courses/:id` and `/courses/:id/edit`.
- Routes not covered by any menu item (e.g. `/profile`) stay open to every signed-in user.
- An inactive item's route is blocked for everyone except Admins.
- The Menu editor and Menu authorization pages always require the Admin role, in addition to the menu check.

**API contract** (kebab-case plural, routes use `pkid`)

| Endpoint | Who | Purpose |
|---|---|---|
| `GET /api/menu-groups/mine` | signed in | The caller's filtered tree, sorted, empty groups left out: `[{pkid, labelZh, labelEn, icon, items:[{pkid, labelZh, labelEn, route, icon}]}]` |
| `GET /api/menu-groups` | Admin | Full tree, inactive entries included |
| `POST /api/menu-groups`, `PUT /api/menu-groups/{id}`, `DELETE /api/menu-groups/{id}` | Admin | Maintain groups |
| `POST /api/menu-items`, `PUT /api/menu-items/{id}`, `DELETE /api/menu-items/{id}` | Admin | Maintain items (`menuGroupPkid` in the body) |
| `PUT /api/menu-groups/order` with body `[pkid…]` | Admin | Reorder all groups by sending the full ordered list |
| `PUT /api/menu-groups/{id}/item-order` with body `[pkid…]` | Admin | Reorder the items of one group |
| `GET /api/app-roles/{id}/menu-items`, `PUT /api/app-roles/{id}/menu-items` with body `[menuItemPkid…]` | Admin | Read or replace one role's grants (`id` is the AppRole `pkid`) |

- Admin endpoints use the existing Admin authorization policy.
- Errors follow the existing style, with Chinese messages: 400 for invalid input (bad route format, unknown item pkid in grants, granting the Admin role), 404 when not found, 409 for a duplicate route or deleting a non-empty group.

**Frontend**
- A core menu service loads the caller's tree from `/mine` once after login or on app start, holds it as a signal, and can reload it. It exposes a loading, loaded or failed state.
- A core menu guard waits for that load. It blocks routes covered by a menu item the user cannot see, redirects to the landing page and shows a 「無權限」 toast. If the menu failed to load, it blocks every menu-covered route.
- The sidebar renders from the menu service, and the hard-coded `navGroups` list is removed. Group expand and collapse stays local and is not saved.
- `''` and `**` redirect to the first visible item's route, or to `/profile` if there is none.
- **Menu editor** (one page, not the standard list/detail/form set): a PrimeNG TreeTable of groups and items, a dialog to add and edit, up/down buttons that call the reorder endpoints, the group chosen from a dropdown in the item dialog, and a live icon preview. After a save it reloads the Admin's own sidebar.
- **Menu authorization**: a role dropdown, a checkbox tree of all groups and items with inactive ones marked, and Save to replace the role's grants. The Admin role is read-only, and the two menu admin items are shown as locked to Admin.
- Naming follows the project conventions (e.g. class `MenuEditor`, `MenuAuthorization`, no `.component` suffix).

**Conventions and docs**
- The feature conventions doc, the code-gen convention and the `crud` skill change from "add the entry to `navGroups`" to "insert the menu item (no grants) in the menu SQL script".
- New ADR: menu grants are UI authorization, not API authorization. New `GLOSSARY.md` entries: Menu group, Menu item, Menu grant.

## Testing Decisions

- A good test exercises external behaviour through the highest seam: HTTP requests and responses on the backend, and the API calls plus the rendered UI on the frontend. It does not assert on internal calls or private state.
- **Backend seam: the HTTP API, run in-process with fake repositories** (the same seam as the existing controller tests).
  - Add a fake menu repository and register it in the test factory.
  - Admin cases can use the default test sign-in, which is always Admin.
  - Non-Admin cases (role union, inactive filtering, 403 on Admin endpoints) use the real-JWT path that the existing reset-password tests use: create users with chosen roles, sign in, call with the token.
  - Because the visibility rules sit above the repository, the tests exercise the real rules, not a copy inside the fake.
  - Cover:
    - `/mine`: union across roles, Admin bypass, inactive groups and items hidden, empty groups dropped, ordering.
    - Create, edit and delete for groups and items, including 400 (route format), 404, and 409 (duplicate route, non-empty group).
    - Both reorder endpoints.
    - Grants: read and replace, unknown item → 400, Admin role → 400, cascade on item delete and on role delete.
    - 403 for a non-Admin on every Admin endpoint.
  - Prior art: the existing AppRoles and AppUsers controller tests, the reset-password tests (real JWT, roles) and the JWT authentication tests.
- **Frontend seam: the HTTP boundary** (mock the API calls with `HttpTestingController`, nothing deeper).
  - Menu service: loads `/mine`, reloads, and reports a failure.
  - Menu guard: allows a granted route, blocks and redirects for a hidden route, blocks on load failure, lets an Admin through on an inactive item. Prior art: the existing auth guard spec.
  - Sidebar and landing redirect: extend the existing app spec. Cover filtered groups, empty groups left out, first visible item as landing, `/profile` when nothing is visible.
  - Menu editor and Menu authorization: component specs plus their service specs, following the existing feature component specs.

## Out of Scope

- Enforcing menu grants in the API (any endpoint other than the new Admin-only ones). Existing controllers keep their current role checks.
- A language switch or any app-wide i18n. Labels stay rendered as "Zh En".
- Menus deeper than two levels, and group-level grants.
- Deny rules, per-user grants, or a "visible to all signed-in users" flag.
- Live push of menu or grant changes to open sessions. Changes apply on reload, and role membership changes still need a re-login.
- Picking routes from a list of known Angular routes.
- Saving the expand/collapse state of sidebar groups.
- Audit trail of menu changes (the `RowAudit` table stays unused).
- An Angular route guard for the existing Admin pages beyond what the menu rules give.

## Further Notes

- After the migration, a non-Admin role created later sees nothing until an Admin grants it items. This is intended.
- The landing-page change means a user without access to 上稿作業 no longer lands on `/featured-promo-items`.
- Delivery is planned as three commits on `feature-dynamic-menu`: (1) schema and seed, `/mine`, dynamic sidebar, guard and landing redirect; (2) Menu editor; (3) Menu authorization plus the docs and convention updates. The uncommitted reset-password work on that branch will be committed separately first.

