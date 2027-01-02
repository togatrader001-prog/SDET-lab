# Lesson 05 Quote Desk Exercise

Open `docs/quotes` in VS Code and run Node's built-in test runner from its integrated terminal:

```sh
node --test service.test.mjs
```

Both `service.test.mjs` and the Lesson 05 **Quote desk** activity import the same `service.mjs` file.

1. Run `node --test service.test.mjs` before editing `service.mjs` — the single paid-quote starter passes even though a `0`-cent free delivery returns `'Unavailable'`.
2. Add a test checking both `() => null` (`'Unavailable'`) and `() => 0` (`'Free'`) with the same ZIP code.
3. Watch the zero-dollar assertion fail (`Actual: 'Unavailable'`), then narrow `if (!cents)` to `if (cents === null)` in `service.mjs`.
4. Rerun `node --test service.test.mjs` until green, then click **Reload service ↻** in the Lesson 05 Quote desk to verify the free zone now shows **Free** while the out-of-area route remains **Unavailable**.
