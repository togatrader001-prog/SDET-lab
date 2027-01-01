# Storefront Pricing Exercise — Solution

## 1. Run the starter test

Open the storefront folder in VS Code. From its integrated terminal run Node's built-in test runner:

```sh
node --test pricing.test.mjs
```

The starter `$10.00` (`1000` cents) test passes even though `pricing.mjs` overcharges orders at exactly `$50.00` (`5000` cents).

## 2. Add the boundary regression test

Add these tests to `pricing.test.mjs` to check one cent below, right at, and one cent above the `$50.00` free-shipping threshold:

```js
test('charges $5.00 shipping one cent below the $50.00 threshold', () => {
  assert.deepEqual(quote(4999), {
    subtotal: 4999,
    shipping: 500,
    total: 5499,
  });
});

test('grants free shipping at exactly $50.00', () => {
  assert.deepEqual(quote(5000), {
    subtotal: 5000,
    shipping: 0,
    total: 5000,
  });
});

test('grants free shipping one cent above the $50.00 threshold', () => {
  assert.deepEqual(quote(5001), {
    subtotal: 5001,
    shipping: 0,
    total: 5001,
  });
});
```

## 3. Expected red output (before the fix)

Run `node --test pricing.test.mjs`. The `4999` and `5001` tests pass, while the `5000` test fails because `quote(5000)` still adds `500` cents of shipping:

```text
✔ charges $5.00 shipping on a $10.00 order
✔ charges $5.00 shipping one cent below the $50.00 threshold
✖ grants free shipping at exactly $50.00
✔ grants free shipping one cent above the $50.00 threshold
ℹ tests 4
ℹ suites 0
ℹ pass 3
ℹ fail 1

failing tests:

test at pricing.test.mjs:24:1
✖ grants free shipping at exactly $50.00
  AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
  + actual - expected

    {
  +   shipping: 500,
  -   shipping: 0,
      subtotal: 5000,
  +   total: 5500
  -   total: 5000
    }
```

## 4. Fix `pricing.mjs`

Change `>` to `>=` in `docs/storefront/pricing.mjs`, then reload the store in Lesson 01:

```js
  const shipping =
    subtotalCents === 0 || subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS
      ? 0
      : STANDARD_SHIPPING_CENTS;
```

Rerun `node --test pricing.test.mjs`. All 4 tests should now pass (`pass 4`, `fail 0`). Because the storefront page imports the same `pricing.mjs` module, reloading the storefront will also show `$0.00` shipping on a `$50.00` cart.

## 5. Transfer variation

Try applying the same boundary-testing pattern to a second pricing rule or guard:

1. **Free-gift / bulk-discount threshold:** Suppose orders of `$100.00` (`10000` cents) or more receive a `$10.00` (`1000` cents) discount. Write tests for `9999`, `10000`, and `10001` cents *before* implementing the rule so a `>` vs `>=` mistake cannot slip through.
2. **Input validation checks:** Add tests in `pricing.test.mjs` verifying that `quote(0)` returns `{ subtotal: 0, shipping: 0, total: 0 }`, `quote(-1)` throws a `RangeError`, and `quote(49.99)` or `quote('5000')` throws a `TypeError`:

```js
test('rejects invalid cent inputs', () => {
  assert.throws(() => quote(-1), RangeError);
  assert.throws(() => quote(49.99), TypeError);
  assert.throws(() => quote('5000'), TypeError);
});
```
