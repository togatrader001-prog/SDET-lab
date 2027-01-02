export function createWorker(fulfill) {
  const seen = new Set()
  function handle(event) {
    fulfill(event.orderId)
  }
  function listen(source) {
    source.on('paid', handle)
  }
  return { handle, listen }
}
