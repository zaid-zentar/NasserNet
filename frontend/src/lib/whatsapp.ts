/** wa.me link for a store number, optionally with a prefilled message. */
export function whatsappLink(number: string | undefined, text = '') {
  const n = (number ?? '').replace(/\D/g, '')
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}
