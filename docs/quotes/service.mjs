export function shippingLabel(zip, quote) {
  const cents = quote(zip)
  if (!cents) return 'Unavailable'
  if (cents === 0) return 'Free'
  return '$' + (cents / 100).toFixed(2)
}
