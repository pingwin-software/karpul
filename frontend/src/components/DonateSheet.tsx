import { useEffect, useState } from 'react'
import { useT } from '../lib/i18n'
import { AMOUNTS, ipsText, showAccount } from '../lib/ips'
import { qrPath, type QrPath } from '../lib/qr'
import type { DonateConfig } from '../lib/types'
import { CopyIcon } from './icons'
import { SegThumb } from './Segmented'
import { Sheet } from './Sheet'

interface Props {
  config: DonateConfig & { account: string; name: string }
  onClose: () => void
}

/**
 * A donation to whoever keeps Karpul running, by the NBS IPS QR code every
 * Serbian bank's app scans (lib/ips.ts). Three amounts to pick from; the code
 * follows the choice. On the phone people hold the screen they would scan, so
 * the account number is there to copy as well.
 */
export function DonateSheet({ config, onClose }: Props) {
  const t = useT()
  const [dinars, setDinars] = useState<number>(AMOUNTS[1])
  const [qr, setQr] = useState<QrPath | null>(null)
  const [copied, setCopied] = useState(false)
  const shown = showAccount(config.account)

  useEffect(() => {
    let live = true
    void qrPath(ipsText({ account: config.account, name: config.name, dinars })).then((p) => live && setQr(p))
    return () => {
      live = false
    }
  }, [config.account, config.name, dinars])

  async function copy() {
    try {
      await navigator.clipboard.writeText(shown)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* the number is on screen to select by hand */
    }
  }

  return (
    <Sheet
      id="donate-title"
      title={t.donate.title}
      onClose={onClose}
      className="donate"
      footer={
        <button type="button" className="btn btn-soft btn-block" onClick={copy}>
          <CopyIcon size={18} /> {copied ? t.donate.copied : t.donate.copy}
        </button>
      }
    >
      <div className="donate-qr" role="img" aria-label={t.donate.qrLabel(dinars)}>
        {qr && (
          <svg viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} shapeRendering="crispEdges">
            <rect x={-4} y={-4} width={qr.size + 8} height={qr.size + 8} fill="#fff" />
            <path d={qr.d} fill="#000" />
          </svg>
        )}
      </div>
      <p className="donate-hint">{t.donate.hint}</p>

      <div className="segmented donate-amounts" role="radiogroup" aria-label={t.donate.amount}>
        <SegThumb count={AMOUNTS.length} index={AMOUNTS.indexOf(dinars as (typeof AMOUNTS)[number])} />
        {AMOUNTS.map((a) => (
          <button key={a} type="button" role="radio" aria-checked={a === dinars} className={a === dinars ? 'seg seg-on' : 'seg'} onClick={() => setDinars(a)}>
            {t.donate.dinars(a)}
          </button>
        ))}
      </div>

      <dl className="donate-facts">
        <div className="donate-fact">
          <dt>{t.donate.payee}</dt>
          <dd>{config.name}</dd>
        </div>
        <div className="donate-fact">
          <dt>{t.donate.account}</dt>
          <dd className="donate-account">{shown}</dd>
        </div>
      </dl>
    </Sheet>
  )
}
