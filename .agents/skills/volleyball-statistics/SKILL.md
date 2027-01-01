---
name: volleyball-statistics
description: Validate Volleyball Match Tracker changes to match scoring, rally recording, rotations, substitutions, log correction/replay, set or match completion, and calculated volleyball statistics using independent synthetic fixtures.
---

# Volleyball statistics verification

- Inspect the active rules and data model first. Current implementation tracks set scores, event result, serveBefore, lineupBefore/After, controls and substitutions. Complete configurable rule profiles and standalone libero rules are future work, not presumed behavior.
- Construct a hand-calculated sequence with known start serve and lineup, positive/neutral actions, winning/losing rally decisions and substitutions. Check event snapshots, point totals, rally IDs, rotation order and replay after deleting/editing a prior event; preserve each set's boundary and legacy unknown rotation data.
- Compare advanced technical metrics with manual calculations: attack point rate = points/attempts; attack efficiency = (points-errors)/attempts; ace and service error rates use service attempts; perfect reception uses reception attempts; side-out uses completed rallies with opponent serve; breakpoint uses completed rallies with own serve. No divide-by-zero result; simple actions don't become technical attempts. Manual points affect team score, not individual metrics. Never assume unrecorded actions.
- Include deuce, deciding set, best-of-3/5, unknown start serve, manual corrections and match/set aborts as applicable. Avoid generalizing competition rules beyond implemented profiles.
- Add/execute deterministic tests and report fixture, expected result, actual result, and any uncertainty or historical limitation. Use the independent volleyball-analyst when available.
