# Storefront Pricing Exercise

Open this folder (`docs/storefront`) in VS Code and run Node's built-in tools from its integrated terminal.

## Run your test against your local `pricing.mjs`

```sh
node --test pricing.test.mjs
```

## Challenge your test against correct and defective copies

```sh
node challenge.mjs
```

`node challenge.mjs` copies your actual `pricing.test.mjs` into isolated temporary directories and runs it against two disposable versions of `pricing.mjs`:

1. **Correct pricing copy (control):** grants free shipping at `$50.00` (`5000` cents) and above (`>=`).
2. **Defective pricing copy (boundary defect):** uses a strict cutoff (`>`) and still charges `$5.00` shipping at exactly `$50.00`.

Key properties:

- **Your files stay untouched:** neither `pricing.mjs` nor `pricing.test.mjs` is modified, and the challenge keeps working even after you edit or fix `pricing.mjs`.
- **Weak starter vs. boundary regression:** the starter `$10.00` test passes both copies (`DEFECT NOT CAUGHT`, exit code `1`). After you add a boundary assertion at `$50.00` (`5000` cents), the suite passes the correct copy and fails an assertion only on the defective copy (`DEFECT CAUGHT`, exit code `0`).
- **Errors are not proof of detection:** a failing control, syntax error, runtime error, zero-test run, or timeout exits with code `1` and reports `NOT PROOF OF DETECTION`.
- **Cleanup and runtime limit:** each child run has a default `5000 ms` timeout (`--timeout <ms>` to override), and only the disposable temporary directories created by the challenge are removed afterwards.

See `solution.md` in this folder for the worked boundary tests and fix.
