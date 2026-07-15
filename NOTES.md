# Submission Notes

## Coverage

```
All files        |   95.56 |     88.5 |   93.33 |   95.13
 src             |   69.23 |       75 |       0 |   69.23   (app.js — server bootstrap/error handler)
 src/routes      |     100 |    91.66 |     100 |     100
 src/services    |     100 |    94.73 |     100 |     100
 src/utils       |   89.65 |       85 |     100 |   89.65
```

54 tests, all passing. `app.js`'s uncovered lines are the `app.listen(...)`
call and the generic error-handling middleware — neither is exercised by
Supertest hitting the exported `app` directly, and I didn't think it was
worth mocking `process.env.PORT`/forcing a thrown error just to chase the
number up. Everything that has actual logic (routes, service, validators)
is fully or near-fully covered.

## `PATCH /tasks/:id/assign` — design decisions

- **Validation order:** I validate the request body (`assignee` present,
  string, non-empty after trimming) *before* checking whether the task
  exists, so a malformed request against a bogus id returns 400 rather than
  404. This matches the existing pattern in `PUT /:id` (validate, then look
  up). It's a judgment call — you could argue 404 should win so you don't
  leak "this would've been a validation error" info about a resource that
  doesn't exist — but I went with input-validation-first for consistency
  with the rest of the codebase.
- **Empty string assignee:** rejected with 400. An empty/whitespace-only
  name isn't a meaningful assignment — this mirrors how `title` is already
  validated (non-empty after trim).
- **Re-assigning an already-assigned task:** allowed, and simply overwrites
  the previous assignee. I considered rejecting re-assignment (forcing an
  "unassign" step first), but that adds a workflow constraint the
  assignment doesn't ask for and doesn't match how task trackers usually
  behave (reassigning is a normal, common action, not an error case).
  I noted the tradeoff here rather than silently picking one.
- **`assignee` trimmed before storage:** so `"  Alex  "` is stored as
  `"Alex"`, consistent with treating surrounding whitespace as
  insignificant the same way the title validation effectively does.
- **Task shape:** added `assignee: null` to `create()` so every task has a
  consistent shape from creation (rather than the field only appearing
  after first assignment), matching the documented task shape style.

## What I'd test next with more time

- Concurrency: the store is a plain in-memory array with no locking —
  worth thinking about (even if just documenting) what happens under
  concurrent writes once this is more than a take-home.
- `GET /tasks` with `status` **and** `page`/`limit` together — currently
  the route treats these as mutually exclusive (`status` short-circuits
  before pagination is considered), which may or may not be intended.
- Input size/type limits (e.g. extremely long `title`/`description`,
  non-object JSON bodies, wrong `Content-Type`).
- A dedicated `GET /tasks/:id` endpoint doesn't exist yet — not asked for,
  but it's a gap I'd flag before shipping since clients often need to
  re-fetch a single task after a partial update.

## What surprised me

- The pagination bug (`page * limit`) is a good example of a bug that's
  invisible unless you actually assert on *which* records come back, not
  just the count — `getPaginated(1, 10)` still returns exactly 10 items
  whether or not the offset is right, so a shallow "returns an array of
  length limit" test would have missed it entirely.
- `getByStatus`'s use of `.includes()` instead of `===` is the kind of bug
  that's easy to write and easy to not notice, because the current set of
  valid statuses doesn't create an obvious collision — it only shows up
  once you start testing with values that aren't in `VALID_STATUSES`.

## Questions I'd ask before shipping this to production

- Is the in-memory store intentional for this stage, or is a real
  datastore coming? That changes how much I'd invest in fixing bugs #3/#4
  above vs. just flagging them.
- Should invalid `status`/`page`/`limit` query params on `GET /tasks`
  return 400, or is silently falling back to "no filter"/defaults the
  desired behavior? Right now it's inconsistent — pagination gracefully
  defaults invalid input, but `getByStatus` doesn't validate at all.
- Any auth/ownership model coming for `assignee`? Right now it accepts any
  free-text string with no verification the assignee is a real user.
