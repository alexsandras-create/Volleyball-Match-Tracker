# Volleyball Match Tracker — development rules

## Scope and baseline
- This repository currently contains a dependency-free German-language PWA: `index.html` (UI, CSS, application logic), `sw.js` (offline cache), `manifest.webmanifest`, and `icon.svg`.
- Data is currently stored locally under `volleyball_tracker_data`, with mode under `volleyball_capture_mode`. Backups are JSON; exports CSV/XML. No backend has been provisioned.
- The current app is a working baseline. Do not silently rewrite it, change its data schema, add network calls, telemetry, cloud services or dependencies to runtime, or deploy it. Develop proposed architectural changes separately and obtain explicit agreement before migration.
- Treat requested features as distinct from the current implementation. The product requirements include future configurable rule profiles, guest/cloud separation, team-level permissions and offline sync; do not describe them as implemented. Ask for the current requirements document if a decision depends on it. Do not copy private requirements or real player data into this public repository.

## Working method
1. Inspect the relevant code and existing tests; reproduce a bug before fixing it when feasible. Write down the exact expected behavior and any assumptions.
2. Keep changes small and backwards compatible. Preserve the existing visual language and German labels unless asked to redesign. Use current official docs via Context7 when external APIs are involved.
3. For nontrivial changes, use the relevant specialist agent(s) from `.codex/agents/` if available. The primary agent owns implementation and reconciliation. Ask the independent reviewer to review the resulting diff and evidence; provide only the scope, acceptance criteria and diff, not suggested findings. Agents must not edit the same files concurrently. If agents are unavailable, explicitly perform those checks yourself. Use `$volleyball-regression` before handoff; use `$volleyball-statistics` for scoring, replay, rotation or metrics.
4. Run automated tests; for UI changes also test real browser interactions on touch/mobile and desktop. If a browser or dependency is unavailable, state that rather than claiming success. Do not weaken assertions merely to pass.
5. Present changes, failing/passing/not-run checks and remaining risks in German. Use separate branches/PRs for substantial changes; never merge, deploy or alter production data unless explicitly authorized.

## Non-negotiable behavior
- Simple capture: player → result (2 actions). Advanced: player → action → result (3). Positive technical actions that do not end a rally must never award a point. Non-scoring actions do not advance the rally.
- Rotate only when our side wins the right to serve from a known opponent serve; unknown initial serve does not trigger a speculative rotation. Clockwise order 1→6→5→4→3→2→1. Replay after correction/deletion must match the effective event order and controls. Keep historic lineups, player IDs, jersey numbers and match data stable.
- Test ordinary and deciding sets, win by two, match completion, interrupted games, removals, substitutions, edits, and reopening where supported. Explicitly distinguish proposed rule profiles and full libero enforcement from current behavior.
- Treat event data as the basis for derived metrics. For unavailable denominators show “–”; never manufacture a percentage. Do not conflate general/simple actions with technical action categories.
- Never risk silent data loss on refresh, offline reload, backup/restore, schema updates, or failed writes. Destructive operations require confirmation. Do not migrate local data to cloud automatically.
- Use only fictional fixtures. Never send names, match logs, backups, credentials, or personal performance data to external tools. No cross-team/central performance aggregation. Future auth/storage changes need a separate privacy and access-control review.

## Tests
- `npm run test:static` — fast, dependency-free syntax/manifest/cache checks.
- `npm run test:logic` — dependency-free tests of the existing app logic with mocked browser interfaces (not real browser coverage).
- `npm install --no-package-lock` then `npx playwright install chromium` — development-only test tooling.
- `npm run test:browser` — Chromium end-to-end + logic tests. If using a preinstalled Chromium set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to its executable path.
- `npm test` — all checks. Keep fixtures synthetic and browser contexts isolated.
- Every changed behavior gets a focused regression case. Add or adapt coverage alongside the feature; don't remove existing checks without explaining why.
