import { jsPDF } from 'jspdf'

export const UPI_NOTICE_TEXT =
  'Scan this QR using your UPI application. Before paying, verify the organization name and amount shown in your UPI app. Your donation will remain pending until the transaction is verified.'

const UPI_ID_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,253}[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,61}[A-Za-z0-9])?$/

export function isValidUpiId(value) {
  if (typeof value !== 'string') return false
  const cleaned = value.trim()
  if (!cleaned || cleaned.includes('..') || /\s/.test(cleaned)) return false
  const parts = cleaned.split('@')
  if (parts.length !== 2) return false
  const [local, handle] = parts
  if (local.length < 2 || handle.length < 2) return false
  return UPI_ID_RE.test(cleaned)
}

export function buildUpiUri({ upiId, organizationName, amountRupees, reference = '', purpose = '' }) {
  const pa = String(upiId || '').trim()
  if (!isValidUpiId(pa)) return ''
  const pn = String(organizationName || 'CareBridge').replace(/\s+/g, ' ').trim().slice(0, 50) || 'CareBridge'
  const cleanRef = String(reference || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 35)
  const noteParts = []
  const cleanPurpose = String(purpose || '').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (cleanPurpose) noteParts.push(cleanPurpose)
  noteParts.push(cleanRef ? `Ref ${cleanRef}` : 'CareBridge donation')
  const tn = noteParts.join(' | ').slice(0, 80)

  const params = [['pa', pa], ['pn', pn]]
  if (amountRupees !== undefined && amountRupees !== null && amountRupees !== '') {
    const num = Number(amountRupees)
    if (Number.isFinite(num) && num >= 1) params.push(['am', num.toFixed(2)])
  }
  params.push(['cu', 'INR'])
  params.push(['tn', tn])
  if (cleanRef) params.push(['tr', cleanRef])

  return 'upi://pay?' + params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
}

export function downloadDataUrl(dataUrl, filename = 'carebridge-upi-qr.png') {
  if (!dataUrl) return
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
}

export async function copyToClipboard(text) {
  if (!text) return false
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export function downloadUpiAcknowledgementPdf(receipt) {
  const isVerified = String(receipt.status || '').toLowerCase() === 'verified'
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const margin = 18
  const pageWidth = doc.internal.pageSize.getWidth()

  doc.setFillColor(isVerified ? 15 : 180, isVerified ? 118 : 83, isVerified ? 110 : 9)
  doc.rect(0, 0, pageWidth, 30, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.text(receipt.platform_name || 'CareBridge AI', margin, 13)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text(
    isVerified
      ? 'VERIFIED DIRECT UPI DONATION RECEIPT'
      : 'PENDING PAYMENT ACKNOWLEDGEMENT (NOT A VERIFIED RECEIPT)',
    margin,
    22
  )

  doc.setTextColor(19, 42, 63)
  let y = 46
  const rows = [
    ['Receipt / Reference', receipt.receipt_number || receipt.donation_reference || '—'],
    ['Organization Name', receipt.organization || '—'],
    ['Donor Name', receipt.donor_name || '—'],
    ['Donation Amount', `${receipt.currency || 'INR'} ${Number(receipt.amount_rupees || 0).toFixed(2)}`],
    ['Payment Status', isVerified ? 'SUCCESS (VERIFIED)' : String(receipt.payment_status || receipt.status || 'PENDING').toUpperCase()],
    ['Payment Method', receipt.payment_method || (isVerified ? 'Direct UPI' : 'Direct UPI (Pending Verification)')],
    ['Organization UPI ID', receipt.upi_id || '—'],
    ['Purpose / Need', receipt.purpose || receipt.need || 'General support'],
    ['UTR / RRN', receipt.utr_number || receipt.payment_reference || 'Not submitted'],
    ['Payment Date', receipt.payment_date || '—'],
    ['Verification Date', isVerified ? (receipt.verified_date || receipt.date || '—') : 'Pending administrator verification'],
    ['Verified By', isVerified ? (receipt.verified_by_email || 'Authorized administrator') : '—'],
    ['Verification Remarks', receipt.verification_note || '—']
  ]

  doc.setFontSize(10)
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(82, 98, 112)
    doc.text(label, margin, y)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(19, 42, 63)
    const wrapped = doc.splitTextToSize(String(value), pageWidth - margin * 2 - 64)
    doc.text(wrapped, margin + 64, y)
    y += Math.max(8, wrapped.length * 5 + 3)
    doc.setDrawColor(230, 236, 238)
    doc.line(margin, y - 2, pageWidth - margin, y - 2)
  }

  y += 8
  doc.setFillColor(isVerified ? 240 : 254, isVerified ? 253 : 243, isVerified ? 250 : 199)
  doc.roundedRect(margin, y, pageWidth - margin * 2, 26, 3, 3, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(isVerified ? 15 : 146, isVerified ? 118 : 64, isVerified ? 110 : 14)
  doc.text(isVerified ? 'VERIFICATION & TAX NOTICE' : 'PENDING PAYMENT NOTICE', margin + 4, y + 7)
  doc.setFont('helvetica', 'normal')
  const notice =
    receipt.notice ||
    (isVerified
      ? 'This verified donation receipt confirms a manually verified Direct UPI payment sent directly to the organization\'s authorized bank account. It is NOT a tax-exemption (80G) receipt unless the organization separately satisfies applicable statutory requirements.'
      : 'This document is only a pending payment acknowledgement. It does NOT confirm that funds have been received or verified. A verified donation receipt is issued only after an administrator reconciles the UTR/RRN against bank records.')
  doc.text(doc.splitTextToSize(notice, pageWidth - margin * 2 - 8), margin + 4, y + 13)

  const safeRef = String(receipt.receipt_number || receipt.donation_reference || 'donation').replace(/[^a-zA-Z0-9_-]/g, '')
  const prefix = isVerified ? 'carebridge-verified-receipt' : 'carebridge-pending-acknowledgement'
  doc.save(`${prefix}-${safeRef}.pdf`)
  return doc
}
