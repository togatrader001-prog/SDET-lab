# Storefront Pricing Exercise

Open this folder (`docs/storefront`) in VS Code and run Node's built-in tools from its integrated terminal.

## Run your test against your local `pricing.mjs`

```sh
node --test pricing.test.mjs
```

## Challenge your test against correct and defective copies

```sh
node challenge.mjs
node challenge.mjs --timeout 5000
```

`node challenge.mjs` copies your actual `pricing.test.mjs` into isolated temporary directories and runs it against two disposable versions of `pricing.mjs`:

1. **Correct pricing copy (control):** grants free shipping at `$50.00` (`5000` cents) and above (`>=`).
2. **Defective pricing copy (boundary defect):** uses a strict cutoff (`>`) and still charges `$5.00` shipping at exactly `$50.00`.

### Challenge outcomes

| Outcome | Exit | Meaning |
| --- | --- | --- |
| `DEFECT CAUGHT` | `0` | Control passed and only the defective copy failed a clean assertion. |
| `DEFECT NOT CAUGHT` | `1` | Both copies passed (add a `$50.00` / `5000`-cent boundary assertion). |
| `CONTROL FAILED` | `1` | The correct control failed an assertion; fix expectations against the `$50.00` rule first. |
| `SYNTAX ERROR` | `1` | Node could not parse or link the test file (broken syntax or missing named export). |
| `ZERO TESTS EXECUTED` | `1` | No active `node:test` test ran (empty file, zero tests, or skipped/todo-only tests). |
| `TIMED OUT` | `1` | A run exceeded `--timeout` (default `5000 ms`) or a per-test timeout. |
| `RUNTIME ERROR` | `1` | A non-assertion error, bad import, hook failure, or mixed error interrupted the run. |

Key properties:

- **Your files stay untouched:** neither `pricing.mjs` nor `pricing.test.mjs` is modified, and the challenge keeps working even after you edit or fix `pricing.mjs`.
- **Mixed errors never count as detection:** if a failing assertion occurs alongside a runtime error, hook failure, or timeout, the run reports the error/timeout instead of `DEFECT CAUGHT`.
- **Cleanup and runtime limit:** each child run has a default `5000 ms` timeout (`--timeout <ms>` to override), and only the disposable temporary directories created by the challenge are removed afterwards.

See `solution.md` in this folder for the worked boundary tests and fix.
