import React, { useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import UpiQrCard from '../components/UpiQrCard.jsx'
import UpiVerificationModal from '../components/UpiVerificationModal.jsx'
import { Button, EmptyState, ErrorState, Field, Modal, PageHeader, StatCard, StatSkeleton, TableSkeleton, formatDate, formatMoney } from '../components/ui.jsx'
import { IconBuilding, IconCheck, IconDonations, IconDownload, IconShield, IconX } from '../components/icons.jsx'
import { buildUpiUri, downloadUpiAcknowledgementPdf } from '../lib/upi.js'

const STATUS_TABS = [
  ['', 'All'],
  ['pending', 'Pending'],
  ['submitted_for_verification', 'Submitted'],
  ['verified', 'Success (Verified)'],
  ['rejected', 'Rejected'],
  ['expired', 'Expired']
]

export default function AdminUpiDonations() {
  const toast = useToast()
  const [filters, setFilters] = useState({
    status: '',
    organization_id: '',
    donor_id: '',
    min_rupees: '',
    max_rupees: ''
  })
  const [inspectDonation, setInspectDonation] = useState(null)
  const [reviewModal, setReviewModal] = useState(null)
  const [reviewNote, setReviewNote] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)
  const [qrPreview, setQrPreview] = useState(null)
  const [expiring, setExpiring] = useState(false)

  const queryParams = useMemo(() => ({
    status: filters.status || undefined,
    organization_id: filters.organization_id || undefined,
    donor_id: filters.donor_id || undefined,
    min_amount_paise: filters.min_rupees === '' ? undefined : Math.round(Number(filters.min_rupees) * 100),
    max_amount_paise: filters.max_rupees === '' ? undefined : Math.round(Number(filters.max_rupees) * 100)
  }), [filters])

  const donations = useAsync(() => api.adminUpiDonations(queryParams), [queryParams])
  const settings = useAsync(() => api.adminUpiSettings(), [])
  const duplicates = useAsync(() => api.duplicateUpiReferences(), [])
  const audit = useAsync(() => api.upiAuditHistory(), [])

  const refreshAll = () => {
    donations.reload({ silent: true })
    settings.reload({ silent: true })
    duplicates.reload({ silent: true })
    audit.reload({ silent: true })
  }

  const submitReview = async (event) => {
    event.preventDefault()
    if (!reviewModal) return
    const { item, decision } = reviewModal
    if ((decision === 'rejected' || decision === 'inactive') && !reviewNote.trim()) {
      toast.error('A reason is required.')
      return
    }
    setReviewSaving(true)
    try {
      await api.reviewUpiSettings(item.organization_id, { decision, note: reviewNote.trim() || null })
      toast.success(
        decision === 'approved'
          ? 'Organization UPI approved.'
          : decision === 'inactive'
            ? 'Organization UPI deactivated.'
            : 'Organization UPI rejected.'
      )
      setReviewModal(null)
      refreshAll()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setReviewSaving(false)
    }
  }

  const expireStale = async () => {
    setExpiring(true)
    try {
      const res = await api.expireStaleUpiDonations()
      toast.success(`Expired ${res.expired_count || 0} stale pending donation(s).`)
      refreshAll()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setExpiring(false)
    }
  }

  const downloadReceipt = async (item) => {
    try {
      const receipt = await api.upiReceipt(item.id)
      downloadUpiAcknowledgementPdf(receipt)
      toast.success('Verified receipt PDF downloaded.')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const summary = donations.data?.summary || {}
  const orgReports = donations.data?.organization_reports || []

  return (
    <Layout title="UPI Donation Management">
      <PageHeader
        icon={IconDonations}
        title="UPI Donation Management"
        subtitle="Approve or deactivate organization UPI registrations, verify donor UTR/RRN submissions against authorized bank records, and review the complete payment audit log."
        actions={
          <Button variant="ghost" loading={expiring} onClick={expireStale}>
            Expire stale pending
          </Button>
        }
      />

      {donations.loading && !donations.data ? (
        <StatSkeleton count={4} />
      ) : (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Verified total" value={formatMoney((summary.verified_amount_paise || 0) / 100)} icon={IconDonations} tone="green" />
          <StatCard label="Success (verified)" value={summary.verified_count ?? 0} icon={IconCheck} tone="teal" />
          <StatCard label="Awaiting verification" value={summary.submitted_count ?? 0} icon={IconShield} tone="sky" />
          <StatCard label="Rejected / Expired / Pending" value={`${summary.rejected_count ?? 0} / ${summary.expired_count ?? 0} / ${summary.pending_count ?? 0}`} icon={IconX} tone="gray" />
        </div>
      )}

      {/* Organization UPI approval requests */}
      <section className="card mb-6 overflow-hidden">
        <div className="border-b border-line px-4 py-3 font-display text-sm font-semibold text-ink">
          Organization UPI Registration Requests
        </div>
        {settings.loading ? (
          <TableSkeleton rows={3} cols={4} />
        ) : settings.error ? (
          <ErrorState message={settings.error} onRetry={settings.reload} />
        ) : !settings.data?.settings?.length ? (
          <p className="p-5 text-center text-sm text-ink-muted">No organizations have submitted UPI payment details yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-sm">
              <thead>
                <tr className="border-b border-line bg-teal-50/60 text-left text-xs text-ink-muted">
                  <th className="px-4 py-3">Organization / Account holder</th>
                  <th className="px-4 py-3">UPI ID</th>
                  <th className="px-4 py-3">QR Preview</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {settings.data.settings.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-ink">{item.organization_name}</p>
                      <p className="text-xs text-ink-muted">Holder: {item.organization_display_name || item.organization_name}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs">{item.upi_id}</td>
                    <td className="px-4 py-3.5">
                      <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setQrPreview(item)}>
                        Preview QR
                      </Button>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={item.status} />
                      {item.review_note && <p className="mt-1 max-w-xs text-xs text-ink-muted">{item.review_note}</p>}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {item.status === 'pending' && (
                        <div className="flex justify-end gap-2">
                          <Button className="px-3 py-1.5 text-xs" onClick={() => { setReviewModal({ item, decision: 'approved' }); setReviewNote('') }}>
                            Approve
                          </Button>
                          <Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => { setReviewModal({ item, decision: 'rejected' }); setReviewNote('') }}>
                            Reject
                          </Button>
                        </div>
                      )}
                      {item.status === 'approved' && (
                        <Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => { setReviewModal({ item, decision: 'inactive' }); setReviewNote('') }}>
                          Deactivate
                        </Button>
                      )}
                      {item.status === 'inactive' && (
                        <Button className="px-3 py-1.5 text-xs" onClick={() => { setReviewModal({ item, decision: 'approved' }); setReviewNote('') }}>
                          Reactivate
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Donations list with filters */}
      <section className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <span className="font-display text-sm font-semibold text-ink">Direct UPI Donations &amp; Verification</span>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_TABS.map(([value, label]) => (
              <button
                key={value || 'all'}
                type="button"
                onClick={() => setFilters((c) => ({ ...c, status: value }))}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filters.status === value ? 'bg-teal-700 text-white' : 'bg-white text-ink-muted ring-1 ring-line hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Organization ID">
            <input className="field" type="number" min="1" value={filters.organization_id} onChange={(e) => setFilters((c) => ({ ...c, organization_id: e.target.value }))} />
          </Field>
          <Field label="Donor user ID">
            <input className="field" type="number" min="1" value={filters.donor_id} onChange={(e) => setFilters((c) => ({ ...c, donor_id: e.target.value }))} />
          </Field>
          <Field label="Minimum INR">
            <input className="field" type="number" min="0" step="0.01" value={filters.min_rupees} onChange={(e) => setFilters((c) => ({ ...c, min_rupees: e.target.value }))} />
          </Field>
          <Field label="Maximum INR">
            <input className="field" type="number" min="0" step="0.01" value={filters.max_rupees} onChange={(e) => setFilters((c) => ({ ...c, max_rupees: e.target.value }))} />
          </Field>
        </div>

        {donations.loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : donations.error ? (
          <ErrorState message={donations.error} onRetry={donations.reload} />
        ) : !donations.data?.donations?.length ? (
          <EmptyState icon={IconDonations} title="No matching Direct UPI donations" text="Adjust filters or wait for donors to initiate UPI donations." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-line bg-teal-50/60 text-left text-xs text-ink-muted">
                  <th className="px-4 py-3">Reference / Donor</th>
                  <th className="px-4 py-3">Organization / Need</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">UTR / RRN</th>
                  <th className="px-4 py-3">Status / Verified by</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {donations.data.donations.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3.5">
                      <p className="font-mono text-xs font-semibold text-ink">{item.donation_reference || item.receipt}</p>
                      <p className="text-xs text-ink-muted">{item.donor_name || item.donor_email || `User #${item.user_id}`}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-ink">{item.organization_display_name || item.organization_name}</p>
                      <p className="text-xs text-ink-muted">{item.need_title || item.purpose || 'General support'}</p>
                      {item.upi_id && <p className="font-mono text-[11px] text-ink-muted">{item.upi_id}</p>}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-teal-700">{formatMoney(item.amount_paise / 100)}</td>
                    <td className="px-4 py-3.5 font-mono text-xs">
                      {item.transaction_reference || 'Not submitted'}
                      {item.payment_date && <p className="font-sans text-[11px] text-ink-muted">Paid: {item.payment_date}</p>}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={item.status} />
                      {item.verified_by_email && (
                        <p className="mt-1 text-[11px] text-ink-muted">
                          By {item.verified_by_email} · {formatDate(item.reviewed_at)}
                        </p>
                      )}
                      {item.verification_note && <p className="mt-0.5 max-w-xs text-xs text-ink-muted">{item.verification_note}</p>}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {item.status === 'verified' && (
                          <Button variant="ghost" className="px-2.5 py-1.5 text-xs" onClick={() => downloadReceipt(item)}>
                            <IconDownload className="h-3.5 w-3.5" /> Receipt
                          </Button>
                        )}
                        <Button
                          variant={item.status === 'submitted_for_verification' ? 'primary' : 'ghost'}
                          className="px-3 py-1.5 text-xs"
                          onClick={() => setInspectDonation(item)}
                        >
                          {item.status === 'submitted_for_verification' ? 'Verify / Reject' : 'Inspect'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Organization-wise verified report */}
      {orgReports.length > 0 && (
        <section className="card mb-6 overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3 font-display text-sm font-semibold text-ink">
            <IconBuilding className="h-4 w-4 text-teal-700" /> Organization-wise Donation Report (Verified Only)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line bg-teal-50/60 text-left text-xs text-ink-muted">
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Verified amount</th>
                  <th className="px-4 py-3">Verified</th>
                  <th className="px-4 py-3">Submitted</th>
                  <th className="px-4 py-3">Pending</th>
                  <th className="px-4 py-3">Rejected</th>
                </tr>
              </thead>
              <tbody>
                {orgReports.map((row) => (
                  <tr key={row.organization_id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3 font-semibold text-ink">{row.organization_name}</td>
                    <td className="px-4 py-3 font-semibold text-teal-700">{formatMoney(row.verified_amount_paise / 100)}</td>
                    <td className="px-4 py-3">{row.verified_count}</td>
                    <td className="px-4 py-3">{row.submitted_count}</td>
                    <td className="px-4 py-3">{row.pending_count}</td>
                    <td className="px-4 py-3">{row.rejected_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="border-b border-line px-4 py-3 font-display text-sm font-semibold text-ink">Duplicate UTR / RRN Attempts</div>
          {duplicates.loading ? (
            <TableSkeleton rows={2} cols={2} />
          ) : !duplicates.data?.attempts?.length ? (
            <p className="p-4 text-sm text-ink-muted">No duplicate UTR attempts recorded.</p>
          ) : (
            <div className="divide-y divide-line">
              {duplicates.data.attempts.map((a) => (
                <div key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-xs">
                  <span>Donation #{a.donation_id} · User #{a.actor_user_id} · UTR …{a.transaction_reference_suffix}</span>
                  <span className="text-ink-muted">{formatDate(a.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card overflow-hidden">
          <div className="border-b border-line px-4 py-3 font-display text-sm font-semibold text-ink">Payment Audit Log</div>
          {audit.loading ? (
            <TableSkeleton rows={3} cols={2} />
          ) : !audit.data?.events?.length ? (
            <p className="p-4 text-sm text-ink-muted">No UPI audit events yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {audit.data.events.slice(0, 20).map((ev) => (
                <div key={ev.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-xs">
                  <span>
                    <strong className="text-ink">{ev.action.replace(/^upi\./, '').replace(/_/g, ' ')}</strong> · #{ev.entity_id} · {ev.actor_role || 'system'}
                  </span>
                  <span className="text-ink-muted">{formatDate(ev.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <UpiVerificationModal
        donation={inspectDonation}
        open={!!inspectDonation}
        onClose={() => setInspectDonation(null)}
        onUpdated={refreshAll}
      />

      <Modal
        open={!!reviewModal}
        onClose={reviewSaving ? undefined : () => setReviewModal(null)}
        title={
          reviewModal?.decision === 'approved'
            ? 'Approve organization UPI'
            : reviewModal?.decision === 'inactive'
              ? 'Deactivate organization UPI'
              : 'Reject organization UPI'
        }
        subtitle={reviewModal ? `${reviewModal.item.organization_name} · ${reviewModal.item.upi_id}` : ''}
      >
        {reviewModal && (
          <form onSubmit={submitReview} className="space-y-4">
            <Field label={reviewModal.decision === 'approved' ? 'Review note (optional)' : 'Reason (required)'}>
              <textarea
                className="field min-h-[80px]"
                maxLength={500}
                required={reviewModal.decision !== 'approved'}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
              />
            </Field>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="ghost" onClick={() => setReviewModal(null)} disabled={reviewSaving}>Cancel</Button>
              <Button type="submit" variant={reviewModal.decision === 'approved' ? 'primary' : 'danger'} loading={reviewSaving}>
                {reviewModal.decision === 'approved' ? 'Approve' : reviewModal.decision === 'inactive' ? 'Deactivate' : 'Reject'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={!!qrPreview}
        onClose={() => setQrPreview(null)}
        title="Organization UPI QR Preview"
        subtitle={qrPreview ? `${qrPreview.organization_display_name || qrPreview.organization_name} · ${qrPreview.upi_id}` : ''}
        wide
      >
        {qrPreview && (
          <UpiQrCard
            upiUri={qrPreview.upi_uri || buildUpiUri({ upiId: qrPreview.upi_id, organizationName: qrPreview.organization_display_name || qrPreview.organization_name })}
            upiId={qrPreview.upi_id}
            organizationName={qrPreview.organization_display_name || qrPreview.organization_name}
            fallbackSvgDataUri={qrPreview.qr_svg_data_uri}
            showNotice={false}
            compact
          />
        )}
      </Modal>
    </Layout>
  )
}
