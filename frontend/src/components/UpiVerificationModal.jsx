import React, { useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import StatusBadge from './StatusBadge.jsx'
import { Button, Field, Modal, formatDate, formatMoney } from './ui.jsx'

/**
 * Shared manual payment verification modal for Organization representatives and Administrators.
 * Enforces explicit bank/merchant statement verification before marking any donation VERIFIED.
 */
export default function UpiVerificationModal({ donation, open, onClose, onUpdated }) {
  const { user } = useAuth()
  const toast = useToast()
  const isAdmin = user?.role === 'admin'
  const [remarks, setRemarks] = useState('')
  const [checkedBank, setCheckedBank] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [evidence, setEvidence] = useState([])
  const [auditEntries, setAuditEntries] = useState([])
  const [loadingExtras, setLoadingExtras] = useState(false)

  useEffect(() => {
    if (!open || !donation) return
    setRemarks('')
    setCheckedBank(false)
    setEvidence([])
    setAuditEntries([])
    setLoadingExtras(true)
    Promise.all([
      api.documentsList('payment', donation.id).catch(() => ({ documents: [] })),
      api.upiDonationAudit(donation.id).catch(() => ({ entries: [] }))
    ])
      .then(([docsRes, auditRes]) => {
        setEvidence(docsRes?.documents || [])
        setAuditEntries(auditRes?.entries || [])
      })
      .finally(() => setLoadingExtras(false))
  }, [open, donation?.id])

  const openEvidence = async (docId) => {
    try {
      const res = await api.documentUrl(docId)
      if (res?.url) window.open(res.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const submitDecision = async (decision) => {
    if (!donation) return
    if (remarks.trim().length < 3) {
      toast.error('Please enter verification remarks (at least 3 characters).')
      return
    }
    if (decision === 'verified' && !checkedBank) {
      toast.error('Confirm that you matched this reference against authorized bank or merchant records.')
      return
    }
    setSubmitting(true)
    try {
      const updated = await api.reconcileUpiDonation(donation.id, {
        decision,
        reconciliation_note: remarks.trim()
      })
      toast.success(
        decision === 'verified'
          ? 'Payment verified and recorded.'
          : decision === 'failed'
            ? 'Payment marked as failed.'
            : 'Payment submission rejected.'
      )
      onUpdated?.(updated)
      onClose?.()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  if (!donation) return null
  const canVerify = isAdmin && donation.status === 'submitted_for_verification'
  const canFail = isAdmin && ['pending', 'submitted_for_verification'].includes(donation.status)

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title={`Verify Direct UPI Donation #${donation.id}`}
      subtitle="Compare the submitted UTR against your authorized bank statement or merchant ledger before approving."
      wide
    >
      <div className="space-y-5">
        <dl className="grid gap-3 rounded-xl border border-line bg-bg p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs text-ink-muted">Status</dt>
            <dd className="mt-1"><StatusBadge status={donation.status} /></dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Amount</dt>
            <dd className="mt-1 font-display text-lg font-bold text-teal-700">{formatMoney(donation.amount_paise / 100)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Donation Reference</dt>
            <dd className="mt-1 font-mono text-xs">{donation.donation_reference || donation.receipt}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Organization</dt>
            <dd className="mt-1 font-semibold text-ink">{donation.organization_display_name || donation.organization_name || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Purpose / Need</dt>
            <dd className="mt-1 text-ink">{donation.need_title || donation.purpose || 'General support'}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">UPI Transaction Ref / UTR</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-ink">{donation.transaction_reference || 'Not submitted'}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Donor Payment Date</dt>
            <dd className="mt-1 text-ink">{donation.payment_date || 'Not provided'}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Donor</dt>
            <dd className="mt-1 text-ink">{donation.donor_name || donation.donor_email || `User #${donation.user_id}`}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Verified / Reviewed By</dt>
            <dd className="mt-1 text-ink">{donation.verified_by_email || (donation.reviewed_by ? `Admin #${donation.reviewed_by}` : '—')}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Verification Timestamp</dt>
            <dd className="mt-1 text-ink">{donation.reviewed_at ? formatDate(donation.reviewed_at) : '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-muted">Donor Remarks</dt>
            <dd className="mt-1 text-ink-muted">{donation.donor_remarks || '—'}</dd>
          </div>
        </dl>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Uploaded payment evidence (optional — never sufficient alone)</h3>
          {loadingExtras ? (
            <p className="text-xs text-ink-muted">Loading evidence…</p>
          ) : !evidence.length ? (
            <p className="text-xs text-ink-muted">No optional evidence uploaded.</p>
          ) : (
            <ul className="space-y-1.5">
              {evidence.map((doc) => (
                <li key={doc.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs">
                  <span className="truncate font-medium text-ink">{doc.original_name || doc.kind}</span>
                  <Button type="button" variant="ghost" className="px-2 py-1 text-xs" onClick={() => openEvidence(doc.id)}>
                    Open file
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!isAdmin && ['pending', 'submitted_for_verification'].includes(donation.status) && (
          <p className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
            Only authorized CareBridge administrators can verify or reject Direct UPI payment claims after checking authorized bank or merchant records.
          </p>
        )}

        {(canVerify || canFail) && (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <label className="flex items-start gap-2 text-xs text-amber-900">
              <input
                type="checkbox"
                checked={checkedBank}
                onChange={(e) => setCheckedBank(e.target.checked)}
                className="mt-0.5 accent-teal-700"
              />
              <span>
                I have independently checked the authorized bank statement or merchant transaction record and confirmed the exact amount, recipient, and UTR reference. Screenshots or donor-entered UTRs alone are never sufficient proof.
              </span>
            </label>
            <Field label="Verification remarks (required)">
              <textarea
                className="field min-h-[76px]"
                maxLength={500}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Matched bank statement credit line on 2026-12-25, UTR verified, exact amount received."
              />
            </Field>
            <div className="flex flex-wrap justify-end gap-2">
              {canFail && (
                <Button type="button" variant="ghost" disabled={submitting} onClick={() => submitDecision('failed')}>
                  Mark Failed
                </Button>
              )}
              {canVerify && (
                <>
                  <Button type="button" variant="danger" disabled={submitting} onClick={() => submitDecision('rejected')}>
                    Reject Payment
                  </Button>
                  <Button type="button" loading={submitting} disabled={!checkedBank || remarks.trim().length < 3} onClick={() => submitDecision('verified')}>
                    Verify Payment
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Verification audit history</h3>
          {loadingExtras ? (
            <p className="text-xs text-ink-muted">Loading audit history…</p>
          ) : !auditEntries.length ? (
            <p className="text-xs text-ink-muted">No status transitions recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line bg-white">
              {auditEntries.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-ink">
                      {entry.action.replace(/^upi\./, '').replace(/_/g, ' ')}
                      {entry.previous_status ? ` · ${entry.previous_status} → ${entry.new_status}` : ` · ${entry.new_status}`}
                    </p>
                    {entry.remarks && <p className="mt-0.5 text-ink-muted">{entry.remarks}</p>}
                  </div>
                  <span className="text-ink-muted">
                    {entry.actor_role || 'system'} · {formatDate(entry.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  )
}
