# Architecture decision records

Add a new record instead of editing an accepted one. Format: context, decision, consequences.

## ADR-001: CRDTs (Yrs), not operational transformation
**Context.** Concurrent edits must merge without a central sequencer, including edits made offline.
**Decision.** Use Yrs (the Rust port of Yjs, YATA algorithm). Say "CRDT updates" in the report and viva, not "operational transformations".
**Consequences.** Merges are automatic and commutative. Deleted content leaves tombstones, so documents grow; acceptable at project scale.

## ADR-002: one CRDT crate for server and browser through WebAssembly
**Decision.** `crates/sync-crdt` is compiled natively and with wasm-bindgen for the browser. Both pin the same `yrs` version. A parity test guards it.
**Consequences.** One implementation of block ops, projection and restore. Wasm is not claimed to be faster than JavaScript. wasm-pack moved out of the archived rustwasm organisation; if it does not install, build with `cargo build --target wasm32-unknown-unknown` plus `wasm-bindgen-cli` of the same version as the `wasm-bindgen` crate.

## ADR-003: throttled snapshots instead of an update log
**Decision.** Write the full document state at most every 5 seconds per dirty document and on the last disconnect.
**Consequences.** Far fewer database writes. A crash loses nothing while a client stays connected, because clients resend missing updates on reconnect.

## ADR-004: blocks stored as a derived projection
**Decision.** `crdt_snapshot` is the source of truth; `documents.blocks` is rebuilt at every snapshot and is read-only.
**Consequences.** Listings, previews and search do not need the CRDT. Block is a weak entity in the ER diagram.

## ADR-005: version history as a separate collection (supersedes the v4 "not built" decision)
**Context.** The team added version history to the scope; the Figma frames 18 to 24b define it.
**Decision.** `document_versions` stores compressed full snapshots with `version_number`, `change_type` (AUTOMATIC, MANUAL, RESTORE), `label`, `restored_from`, `created_by`. Automatic versions at most every 10 minutes, newest 50 kept; manual and restore kept. A restore first stores the current content as a RESTORE version, then applies the target content as a normal CRDT edit.
**Consequences.** History is never rewritten and a restore can be undone. Storage grows with versions, so snapshots are zstd-compressed and automatic versions are capped. `revision` (snapshot counter) and `version_number` are separate numbers.

## ADR-006: REST through a Next.js rewrite, WebSockets direct with tickets
**Context.** The web app (Vercel) and the API (Render) are on different domains. Browsers increasingly block third-party cookies, and Vercel rewrites do not proxy WebSockets.
**Decision.** The browser calls `/api/*` on the web domain, which Next.js rewrites to the API, so the session cookie is first-party. For WebSockets the browser gets a 30-second single-use ticket over REST and connects directly to the API host; the server checks the ticket and the `Origin` header.
**Consequences.** No cookies on the WebSocket and no tokens in long-lived URLs or logs. The API must allow the web origin in `ALLOWED_ORIGINS`.

## ADR-007: roles stored in the embedded members array
**Decision.** `workspaces.members[{user_id, role, joined_at}]`; the owner is an ADMIN member and is locked.
**Consequences.** One read gives membership and role. Live sessions are updated in process on role change.

## ADR-008: server-computed fractional order for tasks and blocks
**Decision.** Tasks: the server computes `order` from neighbours; renumber when gaps get tiny. Blocks: the client computes `order` inside the CRDT (the CRDT handles concurrency); ties break on `block_id`.
**Consequences.** No list rewrite on every move; card moves are last-write-wins per card.

## ADR-009: no due dates, nested documents, workspace deletion or public links
**Context.** The Figma file shows due dates on cards and nested documents in the sidebar as design references, and its scope notes exclude public sharing, workspace deletion, version deletion and diffs.
**Decision.** Not modeled. Cards show the creation date; the sidebar list is flat; the danger zone links to document and task deletion only.

## ADR-010: dark theme only
**Decision.** Ship the dark theme from the Figma tokens. Keep colours in CSS variables so a light theme could be added later.

## ADR-011: server integration tests use `MONGODB_URI`, not testcontainers
**Decision.** Integration tests run against the MongoDB at `MONGODB_URI` (default `mongodb://localhost:27017`): a native `mongod` 8.0 locally and a `mongo:8.0` service container in CI, each test in a database of its own; no test starts containers itself, so they need no Docker.

## ADR-012: automatic versions (FR15, task 4.2) are future work
**Context.** The project has one developer and a deadline of Friday 20 November 2026. The remaining work was estimated at about 59 hours for 36 available (`docs/ROADMAP.md` section 4), and the automatic versions worker (a 10-minute timer, a "last editor leaves" trigger, retention of the newest 50) is the least visible part of version history: the demo shows saving a named version, listing versions and restoring one.
**Decision.** The worker is not built for the submission. Versions are manual (`MANUAL`) and restore (`RESTORE`) only. The `AUTOMATIC` change type stays in the schema (`DATA_MODEL.md`) and in the generated types, so adding the worker later changes no contract.
**Consequences.** FR15 is unmet and is listed as future work in `PRD.md`. The "Automatic version" flow in `ARCHITECTURE.md` section 3.4 is the design for it. Until it exists no version is ever pruned, so `restored_from_kept` is always true. Data-model invariant 5 (at most 50 automatic versions) has nothing to check. Reversing this decision means implementing task 4.2 as written in the roadmap.

## ADR-013: a role change reaches an open socket when it reconnects (live demotion is future work)
**Context.** `PRD.md` FR11 says that a role change or removal takes effect on open sessions immediately, which needs the hub to push `ROLE_CHANGED` to the live sockets of the user and to close removed users' sockets with 4003 (`ARCHITECTURE.md` section 3.8). That is task 3.3, and the schedule could not hold it (`ROADMAP.md`).
**Decision.** The hub reads the user's role once, when the socket connects, and checks it on every frame; it does not watch for changes. REST requests re-read membership on every call, so they are always current.
**Consequences.** A demoted editor can keep editing the document they already have open until their socket reconnects (a page reload, or any dropped connection); a removed user keeps an open socket until it reconnects, and then gets 4003. FR11 is only half met and is listed as future work in `PRD.md`. Adding it later means a registry of live connections per user in the hub and a call from the members handlers (`workspaces::handlers::change_member_role` and `remove_member`, where the spot is marked).

## ADR-014: a role change or removal closes the user's open document sockets (simple FR11)
**Context.** ADR-013 left live demotion as future work. The simple version turned out to be small: the hub already knows each connection's user.
**Decision.** After a role change (`PATCH /workspaces/:wid/members/:uid`) the hub closes that user's open document sockets in the workspace with a plain close (1000, "role changed"); after a removal it closes them with 4003. The browser reconnects with a new ticket, and the connect-time membership check applies the new role (or refuses the removed user). No `ROLE_CHANGED` frame is sent. Supersedes the "until it reconnects" wording of ADR-013; the role is still read once per connection.
**Consequences.** A demoted editor loses write access within one round trip instead of "at the next drop". Only document sockets exist; workspace sockets (board, task 5.x) must use `Hub::close_user` the same way when they arrive. Closing happens after the change is stored and audited, so a failure between the two leaves the old socket open until it reconnects (acceptable).


## ADR-015: sign in with GitHub, public repositories listed by the browser (FR20, FR21)
**Context.** The team wanted "sign in with GitHub" and every repository shown as a project. Passwords stay (the seeded demo accounts use them). A GitHub OAuth App needs a secret and an approval screen, so it must be optional, and a GitHub token with write power on private repositories must not live on a free demo server.
**Decision.** (1) The server implements the OAuth web flow itself: `GET /auth/github/start`, `GET /auth/github/callback` and `GET /auth/providers`, all through the web domain so the cookies are first-party. It asks only for `read:user user:email`, checks a random `state` kept in an HttpOnly cookie before it contacts GitHub, uses the access token for exactly two requests (`/user` and `/user/emails`) and **drops it: no token is stored or logged**. (2) A GitHub account is one SyncSpace user: found by the linked `github_id`; else, if somebody is signed in, that person; else the user with one of the account's **verified** email addresses; else a new user from the primary verified address. Never an unverified address. A conflict (the GitHub account or the user is already linked elsewhere) is refused. (3) Users get optional `password_hash`, `github_id` (sparse unique index) and `github_login`; a GitHub-only account has no password and a password login for it fails like any unknown email. (4) The Repositories page reads `GET https://api.github.com/users/<login>/repos` **from the browser, with no credential**: only public data, so no token is needed, the server needs no GitHub client, and the 60 per hour anonymous limit is per visitor. (5) The feature exists only when `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` and `PUBLIC_WEB_URL` are all set; with none of them the button is hidden and `start` answers 404.
**Consequences.** Private repositories are not listed (that would need the broad `repo` scope and a stored token; a new ADR if ever wanted). The server calls GitHub over HTTPS with reqwest and rustls (`ring`, the provider the MongoDB driver already uses). Tests run against a fake GitHub (Rust integration tests and `e2e/tools/mock-github.mjs`), never the real one. Repositories are not stored, so there is no sync and nothing to go stale.

## ADR-016: syntax highlighting is a coloured copy under the code block's textarea
**Context.** Code blocks were plain text. A code editor component or a contenteditable would replace the input that typing, selection, IME, remote cursors and the CRDT diff are built on.
**Decision.** The textarea stays the input, with transparent text, exactly over a `<pre aria-hidden>` that holds the highlighted copy; both share font metrics and do not wrap, the copy gives the block its size and one outer box scrolls sideways. Highlighting reads the block's text and never writes: no CRDT update can come from it. Highlighter: `prismjs` 1.30.0, pinned, with only the grammars offered, loaded lazily in its own chunk (about 16 kB gzipped) and rendered as React elements (no `innerHTML`). The language is the existing `properties.language`; no new field.
**Consequences.** Two layers must keep identical metrics (a browser test checks it). Blocks over 20 000 characters stay plain. No auto-detection; Tab still moves the focus.
