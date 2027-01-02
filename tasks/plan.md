# SDET Labs sprint plan

The learner investigates a real complaint, writes a test that would prevent it, and explains what the evidence leaves open. Keep the five existing lessons usable throughout. Use the integrated Field Supply store, real source files and the learner's own terminal.

## Sprint goals and reviews

1. **Reproduce a shipping complaint (S01–S03).** Demonstrate three predictions, a single discrepancy at exactly $50, and a handoff another tester can reproduce. Repeat after the fix in an isolated fixture. The actual starter stays defective.
2. **Prove the test matters (S04–S06).** Demonstrate a weak green Node suite, a failing boundary regression, and a passing control. Explain the difference between a caught defect and a broken test.
3. **Investigate a second ticket (S07–S09).** Reproduce a last-item inventory error, protect stock with a regression test, and make a release recommendation supported by both tickets.

4. **Investigate duplicate shipments (S10–S12).** Bring the Lesson 02 event worker to life. Trace retries, observe calls and distinguish a broken subscription from a broken handler.

Work down [the board](todo.md) in order, one active story at a time. Keep blocked stories open with a reason. After each sprint, review the main learner difficulty and draw the next set from the Drive roadmap.

## Definition of done

- Prioritize usable features. Run one focused check per changed behavior, reusing fixtures. Avoid large test harnesses and duplicate coordinator runs. Reserve broader suites for sprint boundaries, shared or risky changes and suspected regressions. Keep learner exercises intact.
- Use synthetic data offline. Build in isolation and include only corresponding course outputs. Distinguish actual observations from self-reported results.
- Preserve the intentional starter defect, lesson URLs, saved work and unfinished edits. No server starts or substitute previews. Keep changes local. Commit only story files with the story ID in the subject. To roll back, revert the individual story commit after checking for dependent work.
- The coordinator checks the board item only after verifying the commit and test evidence. Append the short hash, checks and next action. A trigger, plan, quota check or agent exit alone delivers zero stories.
