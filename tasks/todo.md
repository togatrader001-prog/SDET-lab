# SDET Labs backlog

Each row gives a learner outcome, prerequisites and the acceptance test. See [sprint reviews and definition of done](plan.md).

## Sprint 1 · Receipt evidence

- [x] S01 Predict three totals in Lesson 01. No prerequisite. Enter $54.99, $50 and $50.01. All predictions match the promise while the actual $55 middle receipt is flagged. Reject malformed and empty input. Test the integrated Storefront feedback.
- [x] S02 Compare before and after a fix. Requires S01. Keep the first measured receipts across store reload, explicitly capture a second set, and show the $55 to $50 change with the two controls unchanged. Test partial runs and ensure an untried basket never appears to pass.
- [x] S03 Prepare a reproducible bug report. Requires S01. Generate selectable plain text from observed baskets with steps, expected and actual cents, impact and a learner explanation. Test that missing evidence is labeled and that no external submission occurs.

## Sprint 2 · Test effectiveness

- [x] S04 Challenge a real Node test. Independent. In docs/storefront provide a documented Node command that runs the learner test against disposable correct and defective pricing copies. Test that the starter passes both and a boundary assertion fails only on the defective copy. Leave originals unchanged.
- [x] S05 Diagnose misleading failures. Requires S04. Classify a failing control, syntax error, zero tests and timeout separately from a caught defect. Verify each classification with small fixtures.
- [x] S06 Explain coverage in Lesson 01. Requires S05. Let the learner interpret their real command results, distinguish missing assertions from valid detection and choose the next case. Test feedback for a surviving defect and an invalid control. Keep terminal results explicitly self-reported.

## Sprint 3 · Stock and release judgment

- [x] S07 Reproduce the last-item complaint. Independent of S04–S06. Add a separate opt-in stock scenario using a shared inventory module and the store UI. Test stock of zero, one and two against a documented rule. Preserve normal checkout.
- [x] S08 Protect inventory state. Requires S07. Supply a weak Node starter and optional worked regression. Verify last-item failure before correction, success after, and unchanged stock after rejection in disposable fixtures.
- [x] S09 Make a release decision. Requires S03, S06 and S08. Show evidence for both tickets and let the learner record a recommendation and residual risk. Test incomplete evidence, a passing retest and regression of a previously passing case.

## Sprint 4 · Lesson 02 dispatch desk

- [x] S10 Replay duplicate payments. Independent. Send E1 twice as separate objects and E2 once through a real worker. Show two shipments for A and one for B against the expected one each. Reset to a clean queue. Link the shared editable module and Node starter.
- [x] S11 Investigate a missing shipment. Requires S10. Compare direct calls and subscribed events with a selectable disconnected listener. Show which calls reached fulfillment and let the learner diagnose why a direct test stays green.
- [x] S12 Trace a delayed retry. Requires S10. Step through E1, E2, then a delayed E1. Let learners reorder deliveries and compare actual fulfillment calls with their predicted shipment list. Show the first divergence.

## Sprint 5 · Lesson 05 carrier quotes

- [x] S13 Investigate a free delivery shown as unavailable. In a working quote desk, choose routes returning zero, a paid quote or no route. Show the exact value and the resulting customer label from an editable module shared with a real Node starter.
- [x] S14 Observe the carrier call. Requires S13. Swap the quote provider for a controllable stub, inspect actual call arguments and return values, and detect a wrong destination even when the displayed price matches.
- [x] S15 Handle a carrier outage. Requires S13. Reproduce a failed lookup, retry successfully and distinguish transport failure from an unavailable route without leaving stale price information.

## Delivery log

Baseline f83413e. Two earlier triggers delivered zero stories.

S01 delivered in dfe38ae. Storefront checks 5/5, npm test 7/7 and committed diff check passed. Offline DOM only. Next step is S02 before and after comparison.

S02 delivered in 3eb3d80. Storefront and pricing checks 10/10, npm test 7/7 and committed diff check passed. Offline only. Captures survive store reload within the lesson. Next is S03 bug reporting.

S03 delivered in 3da4dd0. Storefront and pricing checks 13/13, npm test 7/7 and committed diff check passed. Offline only. Copy the report before leaving the lesson.

Sprint 1 review — All three stories passed. The original overcharge and corrected retest remain distinct in the report. A green starter still cannot tell the learner whether their test protects the boundary. Start Sprint 2 with S04 and demonstrate both the weak starter and an effective regression against the same two implementations.

S04 delivered in dd147f9. Storefront, challenge and pricing checks 21/21, npm test 7/7 and committed diff check passed. The starter passed both copies and missed the defect. The boundary test failed only on the defective copy. Next is S05 diagnostic feedback.

S05 delivered in 27223c5. Storefront, challenge and pricing checks 26/26, npm test 7/7 and committed diff check passed. Mixed errors cannot earn detection. Next is S06 interpreting challenge results in Lesson 01.

S06 delivered in c62b1a0. Storefront, challenge and pricing checks 29/29, npm test 7/7 and committed diff check passed. Offline feedback matched all seven Node outcomes.

Sprint 2 review — Learners can distinguish a weak test from a detected shipping defect or an invalid run. Next, S07 introduces state changes. Ask learners to verify remaining stock after both accepted and rejected purchases.

S07 delivered in 230413b. Storefront checks 35/35, npm test 7/7 and committed diff check passed offline. Stock one reproduced the rejection. The corrected fixture sold the last item and kept zero stock on rejection. Next is S08 learner regression testing.

S08 delivered in 385bcc1. Offline storefront checks 39/39, npm test 7/7 and committed diff check passed. The worked regression caught both last-item failures and rejected stock corruption. Next is S09 release review.

S09 delivered in ece63f2. Gemini reported 45 focused and 7 repository checks passing offline. Sprint 3 review — the two tickets now support a release decision. The learner still has to transfer terminal results manually. Sprint 4 expands beyond Lesson 01 using interactive tickets, visual spies and event replay from roadmap ideas #22, #9 and #10.

S10 delivered in f0d9896. Four focused offline checks passed. The retry reproduced A,A,B and the fixed worker yielded A,B. Next is S11 comparing direct calls with subscriptions.

S11 delivered in 4100956. Five focused offline checks passed. Disconnecting the listener left the direct test green but prevented event delivery. Next is S12 delayed retries.

S12 delivered in 9ecff8c. Six focused offline checks passed. Sprint 4 review — moving the retry changed the first erroneous shipment from step three to step two. Sprint 5 expands to visual test doubles (roadmap #9) and interactive tickets (#22) in Lesson 05. Dispatch test effectiveness remains a later option.

S13 delivered in 39f2117. Four offline smoke checks passed. Zero cents incorrectly showed Unavailable while the corrected fixture showed Free. Next is S14 observing carrier calls.

S14 delivered in 8c4ed79. Six offline checks passed. The spy exposed ZIP 90210 instead of 33601 despite the matching price. Next is S15 outage recovery.

S15 delivered in f88c399. Eight focused offline checks passed. Sprint 5 review — the Quote desk distinguishes a zero quote, no route and an outage. A failed lookup clears the stale price and the retry records a fresh result. All 15 stories complete. Runs paused by request.
