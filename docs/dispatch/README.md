# Lesson 02 Dispatch Desk Exercise

Open `docs/dispatch` in VS Code and run Node's built-in test runner from its integrated terminal:

```sh
node --test worker.test.mjs
```

Both `worker.test.mjs` and the Lesson 02 **Dispatch desk** activity import the same `worker.mjs` file.

1. Run `node --test worker.test.mjs` before editing `worker.mjs` — the single-payment starter passes even though retrying `E1` ships order `A` twice.
2. Add a replay test sending `E1` (`A`), a retry of `E1` as a new object (`{ ...payment }`), and `E2` (`B`), expecting `['A', 'B']`.
3. Watch the test fail with actual `['A', 'A', 'B']`, then guard duplicate event IDs in `worker.mjs` using `seen`.
4. Rerun `node --test worker.test.mjs` until green, then click **Reload worker ↻** in the Lesson 02 Dispatch desk to confirm `['A', 'B']` live.

The original Lesson 02 exercise files in `exercises/02-worker/` remain unchanged.
