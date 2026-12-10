/**
 * The text of an NBS IPS QR code (the "IPS skeniraj" in every Serbian bank's
 * app), for a donation to the account the server names (GET /api/donate,
 * backend app/donate.py). The rules are the NBS's recommendations for a code
 * of kind PR: tags in this order, `|` between them and none at the end, the
 * account in 18 figures, the amount in dinars with a decimal comma, and no
 * empty optional tag.
 */

/** The payment purpose (napomena) the payer's bank records, and the payee sees on the statement; it starts with the app's name so the payment is easy to spot. At most 35 characters. */
export const PURPOSE = 'Karpul donacija'
/** A cashless payment ordered by a person (Annex 3 of the NBS decision). */
export const PAYMENT_CODE = '289'
/** What the sheet offers, in dinars; the middle one is picked at first. */
export const AMOUNTS = [200, 500, 1000] as const

/** `RSD500,00`: the currency, then the amount with a decimal comma. */
export function ipsAmount(dinars: number): string {
  const paras = Math.round(dinars * 100)
  return `RSD${Math.floor(paras / 100)},${String(paras % 100).padStart(2, '0')}`
}

/** How people write an account: `840-0000000955845-10` -> `840-955845-10`. */
export function showAccount(digits: string): string {
  if (!/^\d{18}$/.test(digits)) return digits
  return `${digits.slice(0, 3)}-${digits.slice(3, 16).replace(/^0+(?=\d)/, '')}-${digits.slice(16)}`
}

/** The whole code's text. A `|` in a name would end its tag, so it is dropped. */
export function ipsText({ account, name, dinars }: { account: string; name: string; dinars: number }): string {
  const payee = name.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70)
  return ['K:PR', 'V:01', 'C:1', `R:${account}`, `N:${payee}`, `I:${ipsAmount(dinars)}`, `SF:${PAYMENT_CODE}`, `S:${PURPOSE}`].join('|')
}
