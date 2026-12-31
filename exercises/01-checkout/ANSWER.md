# Shipping at exactly $50

Run `node --test practice.test.mjs` inside 01-checkout. The starter only checks a $10 cart. Leave this page open and type below the starter in practice.test.mjs.

```js
test('shipping becomes free at 5000 cents', () => {
  assert.equal(total(4999), 5499)
  assert.equal(total(5000), 5000)
  assert.equal(total(5001), 5001)
})
```

1. The name describes a rule. Node runs the function inside the braces.
2. The first argument is what checkout returned. The second is your prediction, 4999 plus 500.
3. At exactly 5000 shipping costs zero. Save and repeat the command. Actual 5500, expected 5000. The extra 500 is one shipping charge.
4. The last check runs only once the previous one passes. It guards the free side.
5. The closing brace ends the function and the parenthesis closes test.

## One edit

In checkout.mjs change `subtotal > 5000` to `subtotal >= 5000`. Save and rerun. Expect two passing tests. Explain why a $50.01 cart alone would miss this mistake. Try a $49 cart next. Expect 5400 cents.

