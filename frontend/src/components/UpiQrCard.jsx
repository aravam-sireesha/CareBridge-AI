import React, { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { api } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'
import { Button, formatMoney } from './ui.jsx'
import { IconCheck, IconCopy, IconDownload } from './icons.jsx'
import { UPI_NOTICE_TEXT, copyToClipboard, downloadDataUrl } from '../lib/upi.js'

/**
 * Generates and displays a scannable Direct UPI QR code locally using the `qrcode` package,
 * with copy UPI ID, PNG download, optional official uploaded QR toggle, and mobile deep-link.
 */
export default function UpiQrCard({
  upiUri,
  upiId,
  organizationName,
  amountPaise,
  reference,
  purpose,
  fallbackSvgDataUri,
  uploadedQrPath,
  compact = false,
  showNotice = true,
  label = 'Direct UPI QR'
}) {
  const toast = useToast()
  const [pngDataUrl, setPngDataUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const [showUploaded, setShowUploaded] = useState(false)
  const [uploadedBlobUrl, setUploadedBlobUrl] = useState('')

  useEffect(() => {
    let active = true
    if (!upiUri) {
      setPngDataUrl('')
      return undefined
    }
    QRCode.toDataURL(upiUri, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' }
    })
      .then((url) => {
        if (active) setPngDataUrl(url)
      })
      .catch(() => {
        if (active) setPngDataUrl('')
      })
    return () => { active = false }
  }, [upiUri])

  useEffect(() => {
    let active = true
    let objectUrl = ''
    if (!showUploaded || !uploadedQrPath) {
      setUploadedBlobUrl('')
      return undefined
    }
    api.fetchProtectedBlobUrl(uploadedQrPath)
      .then((url) => {
        objectUrl = url
        if (active) setUploadedBlobUrl(url)
        else URL.revokeObjectURL(url)
      })
      .catch(() => {
        if (active) setUploadedBlobUrl('')
      })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [showUploaded, uploadedQrPath])

  const generatedSrc = pngDataUrl || fallbackSvgDataUri || ''
  const activeSrc = showUploaded && uploadedBlobUrl ? uploadedBlobUrl : generatedSrc
  const amountText = amountPaise != null ? formatMoney(amountPaise / 100) : null

  const handleCopy = async () => {
    const ok = await copyToClipboard(upiId)
    if (ok) {
      setCopied(true)
      toast.success('UPI ID copied.')
      setTimeout(() => setCopied(false), 1800)
    } else {
      toast.error('Could not copy UPI ID. Please select and copy it manually.')
    }
  }

  const handleDownload = () => {
    const ext = pngDataUrl ? 'png' : 'svg'
    const safeRef = String(reference || organizationName || 'upi-qr').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40)
    downloadDataUrl(generatedSrc, `carebridge-${safeRef}.${ext}`)
  }

  return (
    <div className="space-y-3">
      <div className={`grid gap-4 ${compact ? 'sm:grid-cols-[152px_1fr]' : 'sm:grid-cols-[200px_1fr]'} sm:items-center`}>
        <div className="mx-auto flex flex-col items-center gap-2">
          {activeSrc ? (
            <img
              className={`${compact ? 'h-36 w-36' : 'h-48 w-48'} rounded-xl border border-line bg-white p-2 object-contain shadow-sm`}
              src={activeSrc}
              alt={`${label} for ${organizationName || 'organization'}${amountText ? ` (${amountText})` : ''}`}
            />
          ) : (
            <div className={`${compact ? 'h-36 w-36' : 'h-48 w-48'} grid place-items-center rounded-xl border border-dashed border-line bg-white text-xs text-ink-muted`}>
              QR unavailable
            </div>
          )}
          {uploadedQrPath && (
            <button
              type="button"
              onClick={() => setShowUploaded((v) => !v)}
              className="text-xs font-semibold text-teal-800 underline"
            >
              {showUploaded ? 'Show generated amount QR' : 'Show organization uploaded QR'}
            </button>
          )}
        </div>

        <div className="space-y-2 text-sm">
          {organizationName && (
            <p><span className="font-semibold text-ink">Organization:</span> <span className="text-ink">{organizationName}</span></p>
          )}
          {amountText && (
            <p><span className="font-semibold text-ink">Amount:</span> <span className="font-display font-bold text-teal-700">{amountText}</span> <span className="text-xs text-ink-muted">(INR)</span></p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">UPI ID:</span>
            <code className="rounded bg-white px-2 py-0.5 font-mono text-xs text-ink ring-1 ring-line">{upiId}</code>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink transition hover:border-teal-400 hover:text-teal-800"
            >
              {copied ? <><IconCheck className="h-3.5 w-3.5 text-green-600" /> Copied</> : <><IconCopy className="h-3.5 w-3.5" /> Copy UPI ID</>}
            </button>
          </div>
          {reference && (
            <p><span className="font-semibold text-ink">Reference:</span> <code className="font-mono text-xs">{reference}</code></p>
          )}
          {purpose && (
            <p><span className="font-semibold text-ink">Purpose:</span> <span className="text-ink-muted">{purpose}</span></p>
          )}

          <div className="flex flex-wrap gap-2 pt-2">
            {generatedSrc && (
              <Button type="button" variant="ghost" className="px-3 py-1.5 text-xs" onClick={handleDownload}>
                <IconDownload className="h-3.5 w-3.5" /> Download QR
              </Button>
            )}
            {upiUri && (
              <a
                href={upiUri}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800"
              >
                Pay using UPI
              </a>
            )}
          </div>
        </div>
      </div>

      {showNotice && (
        <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
          {UPI_NOTICE_TEXT}
        </p>
      )}
    </div>
  )
}
