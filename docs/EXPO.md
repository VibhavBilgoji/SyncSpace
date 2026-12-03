# Expo guide

Workspace **SyncSpace Expo** on https://syncspace-amber.vercel.app.

| Window | Account | Role |
|---|---|---|
| **A** (left) | `vibhav@syncspace.demo` | Admin |
| **B** (right) | `sparsh@syncspace.demo` | Editor |
| spare | `suyash@syncspace.demo` | Viewer |

The password is `DEMO_PASSWORD` in the gitignored `.env.production.local`. Do not type it on the projector with "show password" tools.

## Checklist

**Tonight**
- [ ] `.\scripts\expo-local.ps1 -Prepare`, then `.\scripts\expo-local.ps1 -Check` (must pass). This is the offline fallback.
- [ ] Charger packed.

**At the venue, 15 minutes before**
- [ ] In a spare PowerShell window: `.\scripts\expo-local.ps1 -KeepLiveAwake` and leave it open. It pings the live API every 10 minutes (the GitHub schedule fires too rarely to rely on). It should print `awake`.
- [ ] Two **separate sessions**: window A a normal Edge window, window B an **InPrivate** window (two normal windows share one sign-in).
- [ ] Sign in to both, open **SyncSpace Expo**, snap left and right (Win + Left, Win + Right). Zoom 100 %.
- [ ] Notifications off (Focus assist), screen never sleeps, other tabs closed.
- [ ] Both windows on **All documents** (in a half-width window the menu is behind **☰**).

## The 3 minutes

**0:00. What it is, and the schema.** In **A**: ☰, **Settings & Members**.
*Say:* "A collaborative workspace on MongoDB. A workspace is one document, with its members and their roles embedded in an array, because they are always read together and there are few of them. Documents, versions, tasks and audit rows are separate collections, because they grow without limit."

**0:30. Live co-editing.** In **A** and **B**: ☰, **All documents**, **Product Requirements**. In **A** type at the end of a paragraph; in **B** select a few words.
*Point at:* the other person's coloured cursor and name, and the avatars. *Say:* "Both browsers edit a CRDT, the same Rust code compiled to WebAssembly. Two people typing at once both keep their text."

**1:00. Snapshot and derived blocks, throttled writes.** Point at `Revision: rev_N · Saved to MongoDB · Active Sockets: 2`.
(A freshly seeded document shows `rev_0` until its first save; type something and it counts up.) *Say:* "The source of truth is the binary CRDT snapshot in the document. The `blocks` array beside it is derived from the snapshot at every write, for previews and queries, and nothing edits it directly. We do not write per keystroke: the server holds the open document in memory and writes at most every few seconds, and when the last person leaves. Hundreds of edits become one write, and the revision counts writes."

**1:30. Versions.** In **A**: **Version History**, **Create Named Version**, name it `Expo`, **Save version**. Change some text. **Restore** on the `Expo` card, **Confirm & Restore**.
*Point at:* both windows change together; a new RESTORE card. *Say:* "Versions are a separate collection of compressed snapshots, numbered by an atomic counter on the document. A restore first saves what it replaces, so it can be undone."

**2:00. Roles, enforced by the server.** In **A**: ☰, **Settings & Members**, set **Sparsh Pai Bir** to **VIEWER**, **Change role**. In **B** press F5 and open the document.
*Point at:* the **Viewer · read-only** badge and banner. *Say:* "The interface hides the controls, but that is not the protection: the server checks the role on every request and every WebSocket frame, and closes the open socket when a role changes." Set Sparsh back to **EDITOR**, F5 in **B**.

**2:30. Board and audit trail.** In **A** and **B**: ☰, **All boards**, open the board. In **A** drag a card to the next column; it moves in **B**. In **A**: ☰, **Audit Trail**.
*Point at:* the role changes, the version save and restore, the task move. *Say:* "The audit trail is append-only: one row for every important action, written by the server, and no code path updates or deletes it. A test enforces that."

**If asked.** *Why MongoDB?* Documents with nested blocks and embedded members fit the data model; the CRDT state is an opaque binary. *Indexes?* Unique email, unique workspace slug, `(document_id, version_number)` unique, tasks by board, status and order, audit by workspace and time.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Waking up the server, this takes up to a minute…" | Wait: it continues by itself (a very cold start has taken over 80 seconds). Warm it 15 minutes ahead and keep `-KeepLiveAwake` running. |
| "Reconnecting..." | Wait a few seconds; then F5. Edits made meanwhile are kept and merge. |
| Both windows show the same user | B is not InPrivate. |
| No internet | Switch to the offline stack below. |

## Offline (no Wi-Fi)

1. `.\scripts\expo-local.ps1` (needs `-Prepare` done once while online, and the MongoDB service running).
2. Use **http://localhost:3000** in both windows; same accounts, same password, same "SyncSpace Expo" data (its own local database, so changes made online are not there).
3. Ctrl+C in the script window stops everything.

If the script reports a busy port, close the window that runs the other server.
