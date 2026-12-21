import i18next from 'i18next'

/** wa.me link for a store number, optionally with a prefilled message. */
export function whatsappLink(number: string | undefined, text = '') {
  const n = (number ?? '').replace(/\D/g, '')
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

/** wa.me link to a customer's Moroccan mobile (06…/07… becomes +2126…). */
export function customerWhatsapp(phone: string, text = '') {
  return whatsappLink(phone.replace(/^0/, '+212'), text)
}

/** Order confirmation message, written in the language the customer ordered in. */
export function confirmMessage(order: {
  lang: string
  publicCode: string
  total: number
  customer: { fullName: string }
}) {
  return i18next.t('admin.calls.whatsappText', {
    lng: order.lang,
    name: order.customer.fullName.split(' ')[0],
    code: order.publicCode,
    total: order.total,
  })
}
