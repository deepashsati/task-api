# Bug Report

Found by writing tests against `taskService.js` and the `/tasks` routes and
comparing observed behavior to what the API docs and task shape imply.

---

## 1. Pagination is off by one page (FIXED)

**Where:** `src/services/taskService.js`, `getPaginated(page, limit)`

**Expected:** `page=1` should return the first `limit` tasks (offset 0).

**Actual (before fix):** `offset = page * limit`, so `page=1, limit=10`
skips the first 10 tasks and starts on what a user would call "page 2."
`page=0` was the only way to get the true first page, which contradicts
the docs/examples (`?page=1&limit=10`) and is the query users will
actually send.

**How I found it:** Wrote a test creating 25 tasks and asserting that
`getPaginated(1, 10)[0]` equals the first task returned by `getAll()`.
It failed — page 1 returned tasks 11-20 instead of 1-10.

**Fix:** Changed the offset calculation to `(page - 1) * limit`, treating
`page` as 1-indexed (matching the query-string convention already used in
the route and docs). Updated/added tests in both `taskService.test.js` and
`tasks.routes.test.js` to assert page 1 starts at the first task and page 2
picks up where page 1 left off.

---

## 2. `completeTask` silently overwrites the task's priority

**Where:** `src/services/taskService.js`, `completeTask(id)`

**Expected:** Marking a task complete should only change `status` and
`completedAt`. Priority is unrelated to completion and shouldn't change.

**Actual:** The spread includes `priority: 'medium'` unconditionally, so a
`high`-priority task silently becomes `medium` priority the moment it's
completed. There's no reason given in the code for this, and it looks like
a leftover/copy-paste default rather than intentional behavior.

**How I found it:** Wrote a test creating a `high` priority task, completing
it, and asserting the priority was preserved. It failed — the returned task
had `priority: 'medium'`.

**Suggested fix:** Drop `priority: 'medium'` from the spread in
`completeTask` so the existing priority is preserved:

```js
const updated = {
  ...task,
  status: 'done',
  completedAt: new Date().toISOString(),
};
```

I left this one unfixed (per the assignment, only one fix was required) but
added a test (`BUG: completing a task overwrites its original priority`)
that documents and pins the current behavior so it flips to a real
regression test the moment someone applies the one-line fix above.

---

## 3. `getByStatus` matches on substring, not exact value

**Where:** `src/services/taskService.js`, `getByStatus(status)`

```js
const getByStatus = (status) => tasks.filter((t) => t.status.includes(status));
```

**Expected:** `?status=done` should return tasks whose status is exactly
`"done"`.

**Actual:** `String.prototype.includes` does substring matching, not
equality. This mostly "accidentally works" today because the three valid
statuses (`todo`, `in_progress`, `done`) don't happen to overlap much, but
it's still wrong: e.g. querying `?status=progress` returns all
`in_progress` tasks even though `"progress"` isn't a valid status, and the
route never validates the `status` query param against `VALID_STATUSES` in
the first place. This is a correctness landmine if a future status is added
that's a substring of another (or a client sends a typo/garbage value and
silently gets a non-empty, misleading result instead of a 400).

**How I found it:** Wrote a test querying `getByStatus('progress')` (not a
valid status) and it returned results anyway.

**Suggested fix:** Use exact comparison (`t.status === status`) and
validate the `status` query param in the route against `VALID_STATUSES`,
returning 400 for an invalid value instead of an empty or misleading list.

---

## 4. `PUT /tasks/:id` lets clients overwrite immutable fields

**Where:** `src/services/taskService.js`, `update(id, fields)` /
`src/routes/tasks.js`, `PUT /:id`

**Expected:** A client should only be able to update user-editable fields
(`title`, `description`, `status`, `priority`, `dueDate`). `id`,
`createdAt`, and `completedAt` should be server-controlled.

**Actual:** `update` does `{ ...tasks[index], ...fields }` with no
whitelist, and `validateUpdateTask` doesn't reject unknown fields. A
`PUT /tasks/:id` body containing `{ "id": "whatever", "createdAt":
"2000-01-01" }` will silently overwrite those fields, including changing a
task's `id` to a value that may collide with (or orphan) another task.

**How I found it:** Inspecting `update`'s spread while writing tests for
`PUT /tasks/:id` — no test currently exercises this because it's a
"doesn't happen in the happy path" bug, which is exactly the kind of thing
that's easy to miss without deliberately testing malicious/unexpected
input.

**Suggested fix:** Whitelist the fields pulled from `fields` before
merging, e.g. destructure only `title, description, status, priority,
dueDate` out of the request body in `update`, the same way `create`
already does.

---

## Summary of what was fixed vs. documented

| # | Bug | Status |
|---|-----|--------|
| 1 | Pagination offset (`page * limit`) | **Fixed**, tests added |
| 2 | `completeTask` resets priority to `medium` | Documented + pinned with a test |
| 3 | `getByStatus` substring matching | Documented + pinned with a test |
| 4 | `PUT` allows overwriting `id`/`createdAt`/`completedAt` | Documented (no test added — not currently exercised, noted as a gap) |
