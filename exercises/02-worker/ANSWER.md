# A payment arrives twice

Run `node --test practice.test.mjs`. Type the first test, save and repeat. Then type the second and rerun before fixing anything.

```js
test('direct replay ships once', () => {
  const shipped = []
  const worker = createWorker(order => shipped.push(order))
  worker.handle(payment)
  worker.handle({ ...payment })
  assert.deepEqual(shipped, ['A'])
})

test('replay through the paid subscription ships once', () => {
  const shipped = []
  const worker = createWorker(order => shipped.push(order))
  const source = new EventEmitter()
  worker.listen(source)
  source.emit('paid', payment)
  source.emit('paid', { ...payment })
  assert.deepEqual(shipped, ['A'])
})
```

1. Each name says how the event reaches the worker.
2. Start an empty shipping log per test.
3. Give a fresh worker a fake fulfillment function. Each call appends the order ID.
4. In the first test, call the handler once, then pass a new object with the same fields. A retry can arrive as a separate object.
5. Compare every entry in order. Actual ['A','A'] means two shipments. Expected ['A'].
6. In the second test create a local event source and register the worker. Each emit synchronously delivers one message. This test also catches a misspelled subscription, which would leave the log empty.

## One edit

Replace the body of handle with this block.

```js
    if (seen.has(event.id)) return
    fulfill(event.orderId)
    seen.add(event.id)
```

Skip a completed ID, fulfill a new order, then record success. Rerun for three passes. Try E2 for B after both E1s and expect ['A','B']. Explain what the second test proves beyond the first. The set lasts only for this worker and assumes synchronous fulfillment.

