/**
 * A QR code as one SVG path, for `DonateSheet`. The encoder
 * (qrcode-generator, MIT) is loaded the first time a code is drawn, so the
 * board never carries it. Its text goes in as UTF-8, which the IPS code
 * requires (tag `C:1`); the library's own default would cut č to one byte.
 */
export interface QrPath {
  /** Modules per side, without the quiet zone. */
  size: number
  /** One `M x yh1v1h-1z` square per dark module. */
  d: string
}

export async function qrPath(text: string): Promise<QrPath> {
  const { default: qrcode } = await import('qrcode-generator')
  qrcode.stringToBytes = (s: string) => Array.from(new TextEncoder().encode(s))
  const qr = qrcode(0, 'M')
  qr.addData(text, 'Byte')
  qr.make()
  const size = qr.getModuleCount()
  let d = ''
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
  return { size, d }
}
