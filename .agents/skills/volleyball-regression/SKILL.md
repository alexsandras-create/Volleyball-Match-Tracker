---
name: volleyball-regression
description: Run the Volleyball Match Tracker quality gate after feature changes, bug fixes, dependency or cache changes, and before a pull request or release. Check automated regressions, real browser flows, offline persistence, data integrity, UX and independent review.
---

# Volleyball regression gate

1. Read the repository AGENTS.md, inspect the intended change and baseline. Never run destructive checks on live data, use isolated fictional browser contexts.
2. Run `npm run test:static`, `npm run test:logic` and `npm run test:browser`; if Playwright is unavailable follow the development setup in AGENTS.md or state the blocker. Verify every new/changed behavior with a focused test.
3. For live capture inspect 2-step and 3-step input, action feedback, score, serve, lineup, substitutions, log edit/delete, undo and previous/next/aborted sets. For stats changes additionally use volleyball-statistics.
4. For storage/cache changes test normal reload, service worker activation then network-off reload, backup/restore, malformed imports and storage errors; avoid destructive tests on production. For UI changes verify phone portrait, tablet landscape and desktop layouts, keyboard/focus and touch usability.
5. Ask the QA and independent code-review specialist, if available, for their findings; use UX, data or performance specialist when relevant. Reconcile evidence; fix and rerun affected tests. Avoid delegating conflicting edits.
6. Report test commands and actual outcomes (pass/fail/not run), what is untested, new risks and whether anything blocks a release. Do not claim real-device or cloud coverage from a Chromium-only check. Never merge/deploy without authorization.
