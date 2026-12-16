# Glossary

Domain terms used in this codebase, its specs and its tickets. Use these words; avoid the listed synonyms.

## Menu

**Menu group** (選單群組) — A heading in the sidebar that holds Menu items, e.g. 課程管理 Course. Has a Chinese and
an English label, an optional icon, a display order and an active flag. Has no route of its own. A Menu group is
shown to a user only when at least one of its Menu items is visible to them.
_Avoid_: section, category, nav group, parent menu.

**Menu item** (選單項目) — One sidebar link to a page, inside exactly one Menu group. Has Chinese and English labels,
a route (one path segment, e.g. `/courses`, unique), an optional icon, a display order and an active flag. Its route
also covers the page's sub-routes (`/courses/new`, `/courses/5/edit`).
_Avoid_: menu entry (fine in prose for "group or item"), link, page, function.

**Menu grant** (選單權限) — Permission for an AppRole to see one Menu item (a row in `AppRoleMenuItem`). A user sees
the union of the Menu grants of all their roles; there are no deny rules. The Admin role needs no Menu grants: it
sees every active Menu item. Menu grants are UI authorization only (see ADR 0001).
_Avoid_: permission, privilege, access right, menu authorization (that is the name of the Admin page).

**Inactive** — A Menu group or Menu item with its active flag off: hidden from everyone, Admin included, while its
Menu grants are kept. Use it to take an entry out of the menu temporarily instead of deleting it.
_Avoid_: disabled, hidden, archived.
