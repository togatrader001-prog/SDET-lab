# SDET Labs sprint plan

The learner investigates a real complaint, writes a test that would prevent it, and explains what the evidence leaves open. Keep the five existing lessons usable throughout. Use the integrated Field Supply store, real source files and the learner's own terminal.

## Sprint goals and reviews

1. **Reproduce a shipping complaint (S01–S03).** Demonstrate three predictions, a single discrepancy at exactly $50, and a handoff another tester can reproduce. Repeat after the fix in an isolated fixture. The actual starter stays defective.
2. **Prove the test matters (S04–S06).** Demonstrate a weak green Node suite, a failing boundary regression, and a passing control. Explain the difference between a caught defect and a broken test.
3. **Investigate a second ticket (S07–S09).** Reproduce a last-item inventory error, protect stock with a regression test, and make a release recommendation supported by both tickets.

Work down [the board](todo.md) in order. A sprint can span multiple runs. Use one active story at a time. Start with the first unmet acceptance check. Inspect Git history for already delivered work before beginning. Keep a blocked story open with its precise blocker and take an independent ready story when safe. Split work that cannot be checked in one small pass. After each review, record the biggest remaining learner difficulty and adjust the next sprint accordingly. After S09 draw the next set from the Drive roadmap.

## Definition of done

- Deliver a usable change and an automated check that would catch a regression. Exercise actual application logic. Show expected and observed results. Never claim to have observed the learner's terminal.
- Run the focused test, `npm test`, and `git diff --check`. For UI changes verify the integrated course with synthetic data offline, including lesson navigation and saved progress. Build in isolation and include only corresponding course outputs. Record any unverified browser behavior.
- Preserve the intentional starter defect, lesson URLs, saved work and unfinished edits. No server starts or substitute previews. Keep changes local. Commit only story files with the story ID in the subject. To roll back, revert the individual story commit after checking for dependent work.
- The coordinator checks the board item only after verifying the commit and test evidence. Append the short hash, checks and next action. A trigger, plan, quota check or agent exit alone delivers zero stories.
