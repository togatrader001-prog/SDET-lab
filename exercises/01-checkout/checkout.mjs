export function total(subtotal) {
  const shipping = subtotal > 5000 ? 0 : 500
  return subtotal + shipping
}
