import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import DataTable from '../components/DataTable.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import UpiQrCard from '../components/UpiQrCard.jsx'
import UpiVerificationModal from '../components/UpiVerificationModal.jsx'
import { Button, EmptyState, ErrorState, Field, Modal, PageHeader, Pill, StatCard, StatSkeleton, TableSkeleton, formatDate, formatMoney } from '../components/ui.jsx'
import { IconBuilding, IconDonations, IconDownload, IconPlus, IconSettings } from '../components/icons.jsx'
import { fileToBase64 } from '../lib/documents.js'
import { downloadUpiAcknowledgementPdf } from '../lib/upi.js'

const CATEGORIES = [
  ['education', 'Education'],
  ['food', 'Food'],
  ['healthcare', 'Healthcare'],
  ['clothing', 'Clothing'],
  ['learning_materials', 'Learning Materials'],
  ['general_support', 'General Support']
]

const SUGGESTED = [100, 500, 1000, 2000]
const TODAY_ISO = () => new Date().toISOString().slice(0, 10)

function OnlineDonationModal({ open, onClose, options, initialOrganizationId, initialNeedId, initialDirectPayment, onConfirmed }) {
  const toast = useToast()
  const availableOrganizations = options.organizations || []
  const [organizationId, setOrganizationId] = useState('')
  const [supportRequestId, setSupportRequestId] = useState('')
  const [category, setCategory] = useState('general_support')
  const [donationMessage, setDonationMessage] = useState('')
  const [amount, setAmount] = useState(500)
  const [custom, setCustom] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [directPayment, setDirectPayment] = useState(null)
  const [transactionReference, setTransactionReference] = useState('')
  const [paymentDate, setPaymentDate] = useState(TODAY_ISO())
  const [donorRemarks, setDonorRemarks] = useState('')
  const [evidenceFile, setEvidenceFile] = useState(null)
  const [evidenceUploaded, setEvidenceUploaded] = useState(false)
  const [evidenceError, setEvidenceError] = useState('')

  useEffect(() => {
    if (!open) return
    const selected = availableOrganizations.find((org) => String(org.id) === String(initialOrganizationId)) || availableOrganizations[0]
    setOrganizationId(selected?.id ? String(selected.id) : '')
    setSupportRequestId(initialNeedId ? String(initialNeedId) : '')
    setCategory('general_support')
    setDonationMessage('')
    setAmount(500)
    setCustom(false)
    setError('')
    setDirectPayment(initialDirectPayment || null)
    setTransactionReference('')
    setPaymentDate(TODAY_ISO())
    setDonorRemarks('')
    setEvidenceFile(null)
    setEvidenceUploaded(false)
    setEvidenceError('')
  }, [open, availableOrganizations, initialOrganizationId, initialNeedId, initialDirectPayment])

  const organization = availableOrganizations.find((org) => String(org.id) === String(organizationId))
  const needs = organization?.needs || []
  const selectedNeed = needs.find((need) => String(need.id) === String(supportRequestId))
  const validAmount = Number(amount) >= 1 && Number(amount) <= 50000

  useEffect(() => {
    if (supportRequestId && !organization?.needs?.some((need) => String(need.id) === String(supportRequestId))) {
      setSupportRequestId('')
    }
  }, [organizationId, organization, supportRequestId])

  const donate = async (event) => {
    event.preventDefault()
    setError('')
    if (!validAmount || !organizationId) {
      setError('Choose an organization and enter a valid donation amount between ₹1 and ₹50,000.')
      return
    }
    setSubmitting(true)
    try {
      const purpose = donationMessage.trim() || selectedNeed?.title || CATEGORIES.find(([v]) => v === category)?.[1] || 'General support'
      const payment = await api.createUpiDonation({
        organization_id: Number(organizationId),
        need_id: supportRequestId ? Number(supportRequestId) : null,
        amount_rupees: Number(amount),
        purpose: purpose.slice(0, 120),
        idempotency_key: globalThis.crypto?.randomUUID ? `upi-${globalThis.crypto.randomUUID()}` : `upi-${Date.now()}-${Math.random().toString(36).slice(2)}`
      })
      setDirectPayment(payment)
      onConfirmed()
      setSubmitting(false)
    } catch (err) {
      setError(err.message)
      setSubmitting(false)
    }
  }

  const submitReference = async () => {
    if (!directPayment || !transactionReference.trim()) return
    setSubmitting(true)
    setEvidenceError('')
    try {
      const submitted = await api.submitUpiReference(directPayment.id, {
        transaction_reference: transactionReference.trim(),
        payment_date: paymentDate || undefined,
        amount_rupees: directPayment.amount_paise / 100,
        donor_remarks: donorRemarks.trim() || undefined
      })
      setDirectPayment((current) => ({ ...current, ...submitted }))
      onConfirmed()
      toast.success('Reference submitted. The organization or admin must verify it against bank records.')
      if (evidenceFile) {
        try {
          await api.documentUpload({
            owner_type: 'payment',
            owner_id: directPayment.id,
            kind: 'payment_evidence',
            filename: evidenceFile.name,
            content_type: evidenceFile.type,
            data_base64: await fileToBase64(evidenceFile)
          })
          setEvidenceUploaded(true)
          setEvidenceFile(null)
        } catch (uploadError) {
          setEvidenceError(`Reference submitted, but optional evidence upload failed: ${uploadError.message}`)
        }
      }
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal open={open} onClose={submitting ? undefined : onClose} title="Donate via Direct UPI" subtitle="Choose a verified organization and an approved resource need to generate a Direct UPI QR." wide>
      <form onSubmit={directPayment ? (event) => event.preventDefault() : donate} className="space-y-5">
        {!directPayment && (
          <div className="rounded-xl border border-teal-100 bg-teal-50/60 p-3 text-xs text-ink-muted">
            <strong>Direct UPI QR – Real Money</strong> transfers directly from your bank account to the approved organization&apos;s UPI-linked bank account using Google Pay, PhonePe, Paytm, or BHIM. CareBridge never holds or distributes funds.
          </div>
        )}

        {!directPayment && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Organization">
                <select className="field" required value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
                  <option value="">Select organization</option>
                  {options.organizations?.map((org) => <option key={org.id} value={org.id}>{org.organization_display_name || org.name}</option>)}
                </select>
              </Field>
              <Field label="Approved support request (optional)">
                <select className="field" value={supportRequestId} onChange={(event) => setSupportRequestId(event.target.value)} disabled={!needs.length}>
                  <option value="">General organization support</option>
                  {needs.map((need) => <option key={need.id} value={need.id}>#{need.id} · {need.title}</option>)}
                </select>
              </Field>
            </div>
            {organization?.needs?.length === 0 && <p className="text-xs text-ink-muted">This organization has no approved open support requests. You may still send general support.</p>}
            <Field label="Donation category">
              <select className="field" value={category} onChange={(event) => setCategory(event.target.value)}>
                {CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Donation purpose / note (optional)">
              <textarea className="field min-h-[72px]" maxLength={500} value={donationMessage} onChange={(event) => setDonationMessage(event.target.value)} placeholder="e.g. Monthly meals for hostel students" />
            </Field>
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold text-ink">Donation amount (INR)</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {SUGGESTED.map((value) => (
                  <button key={value} type="button" onClick={() => { setAmount(value); setCustom(false) }}
                    className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${!custom && amount === value ? 'border-teal-600 bg-teal-50 text-teal-800' : 'border-line bg-white text-ink hover:border-teal-300'}`}>
                    ₹{value.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={custom} onChange={(event) => setCustom(event.target.checked)} className="accent-teal-700" />
              Enter a custom amount
            </label>
            {custom && <Field label="Custom amount (INR)"><input className="field" type="number" min="1" max="50000" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>}
            <div className="rounded-xl border border-line bg-bg p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Donation summary</p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">{organization?.organization_display_name || organization?.name || 'Organization'}</p>
                  <p className="text-xs text-ink-muted">{CATEGORIES.find(([value]) => value === category)?.[1]} · {selectedNeed ? selectedNeed.title : 'General support'}</p>
                </div>
                <p className="font-display text-xl font-bold text-teal-700">{formatMoney(amount)}</p>
              </div>
            </div>
          </>
        )}

        {directPayment && (
          <section className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4 sm:p-5" aria-label="Direct UPI payment">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-ink">Pay directly with UPI</h3>
                <p className="mt-0.5 text-xs text-ink-muted">Real bank-to-bank payment to the approved organization&apos;s UPI account.</p>
              </div>
              <StatusBadge status={directPayment.status || 'pending'} />
            </div>

            {directPayment.status === 'pending' ? (
              <>
                <UpiQrCard
                  upiUri={directPayment.upi_uri}
                  upiId={directPayment.upi_id}
                  organizationName={directPayment.organization_display_name || organization?.organization_display_name || organization?.name}
                  amountPaise={directPayment.amount_paise}
                  reference={directPayment.donation_reference || directPayment.receipt}
                  purpose={directPayment.purpose}
                  fallbackSvgDataUri={directPayment.qr_svg_data_uri}
                  uploadedQrPath={directPayment.has_uploaded_qr ? `/payments/upi/options/${directPayment.organization_id}/qr-image` : null}
                />

                <div className="mt-5 space-y-3 border-t border-teal-200/70 pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">After completing payment in your UPI app</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="UPI transaction reference / UTR">
                      <input className="field font-mono" required minLength={6} maxLength={64} value={transactionReference} onChange={(event) => setTransactionReference(event.target.value)} placeholder="12-digit UTR / UPI reference" autoComplete="off" />
                    </Field>
                    <Field label="Payment date">
                      <input className="field" type="date" max={TODAY_ISO()} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
                    </Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Amount paid (INR)">
                      <input className="field bg-bg font-semibold" type="text" readOnly value={formatMoney(directPayment.amount_paise / 100)} />
                    </Field>
                    <Field label="Payment evidence (optional)">
                      <input className="field" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setEvidenceFile(event.target.files?.[0] || null)} />
                    </Field>
                  </div>
                  <Field label="Remarks (optional)">
                    <input className="field" maxLength={500} value={donorRemarks} onChange={(event) => setDonorRemarks(event.target.value)} placeholder="e.g. Paid via Google Pay / PhonePe" />
                  </Field>
                  <p className="text-xs text-ink-muted">
                    Submitting your UTR or screenshot does <strong>not</strong> automatically verify the payment. The organization or an administrator must confirm the credit in authorized bank or merchant records.
                  </p>
                  {evidenceUploaded && <p className="text-xs text-green-700">Payment evidence uploaded securely.</p>}
                  {evidenceError && <p role="alert" className="text-xs text-red-700">{evidenceError}</p>}
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>Pay later</Button>
                    <Button type="button" loading={submitting} disabled={transactionReference.trim().length < 6} onClick={submitReference}>
                      Submit reference for verification
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-xl bg-white p-4 text-sm ring-1 ring-line">
                <p className="font-semibold text-ink">Payment status: <StatusBadge status={directPayment.status} /></p>
                <p className="mt-2 text-xs text-ink-muted">
                  Reference <code className="font-mono font-semibold">{directPayment.transaction_reference}</code> has been submitted. Your donation will remain <strong>submitted for verification</strong> until an authorized organization representative or administrator independently confirms receipt from bank or merchant records.
                </p>
                <div className="mt-4 flex justify-end"><Button type="button" onClick={onClose}>Done</Button></div>
              </div>
            )}
          </section>
        )}

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {!directPayment && (
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="ghost" onClick={onClose} disabled={submitting}>Cancel</Button>
            <Button type="submit" loading={submitting} disabled={!validAmount || !organizationId}>
              <IconDonations className="h-4 w-4" />Create UPI payment
            </Button>
          </div>
        )}
      </form>
    </Modal>
  )
}

export default function Donations() {
  const { user } = useAuth()
  const toast = useToast()
  const canRecord = ['admin', 'organization', 'donor'].includes(user.role)
  const manual = useAsync(() => api.listDonations(), [])
  const upiOptions = useAsync(() => user.role === 'donor' ? api.upiDonationOptions() : Promise.resolve({ organizations: [] }), [user.role])
  const upiPayments = useAsync(() => user.role === 'donor' ? api.myUpiDonations() : Promise.resolve({ donations: [], summary: {} }), [user.role])
  const upiImpact = useAsync(() => user.role === 'donor' ? api.upiImpact() : Promise.resolve({ allocations: [] }), [user.role])
  const organizationUpiSummary = useAsync(() => user.role === 'organization' ? api.organizationUpiDonations() : Promise.resolve(null), [user.role])
  const organizationUpiAudit = useAsync(() => user.role === 'organization' ? api.upiAuditHistory() : Promise.resolve({ events: [] }), [user.role])

  const organizations = useMemo(
    () => [...(upiOptions.data?.organizations || [])].sort((a, b) => a.name.localeCompare(b.name)),
    [upiOptions.data]
  )

  const [onlineOpen, setOnlineOpen] = useState(false)
  const [initialOrganizationId, setInitialOrganizationId] = useState('')
  const [initialNeedId, setInitialNeedId] = useState('')
  const [initialDirectPayment, setInitialDirectPayment] = useState(null)
  const [donorStatusFilter, setDonorStatusFilter] = useState('all')
  const [saving, setSaving] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [verifyDonation, setVerifyDonation] = useState(null)
  const [allocModal, setAllocModal] = useState(null)
  const [allocForm, setAllocForm] = useState({ amount: '', outcome: '' })
  const [allocSaving, setAllocSaving] = useState(false)
  const [f, setF] = useState({ donor_id: '', need_id: '', amount: '', resource_description: '' })
  const donors = useAsync(() => canRecord ? api.listDonors() : Promise.resolve([]), [canRecord])
  const needs = useAsync(() => api.listNeeds(), [])
  const set = (key) => (event) => setF((current) => ({ ...current, [key]: event.target.value }))
  const manualTotal = useMemo(() => (manual.data || []).reduce((sum, item) => sum + Number(item.amount || 0), 0), [manual.data])
  const recommendedNeeds = useMemo(() => organizations.flatMap((org) => (org.needs || []).map((need) => ({ ...need, organization_id: org.id, organization_name: org.organization_display_name || org.name }))).slice(0, 6), [organizations])

  const filteredDonorUpi = useMemo(() => {
    const rows = upiPayments.data?.donations || []
    if (donorStatusFilter === 'all') return rows
    if (donorStatusFilter === 'pending') return rows.filter((r) => ['pending', 'submitted_for_verification'].includes(r.status))
    return rows.filter((r) => r.status === donorStatusFilter)
  }, [upiPayments.data, donorStatusFilter])

  const submitManual = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      await api.createDonation({
        donor_id: f.donor_id ? Number(f.donor_id) : null,
        need_id: f.need_id ? Number(f.need_id) : null,
        amount: f.amount === '' ? null : Number(f.amount),
        resource_description: f.resource_description || null
      })
      toast.success('Donation recorded.')
      setManualOpen(false)
      setF({ donor_id: '', need_id: '', amount: '', resource_description: '' })
      manual.reload({ silent: true })
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  const onlineConfirmed = () => {
    upiPayments.reload({ silent: true })
    upiImpact.reload({ silent: true })
    manual.reload({ silent: true })
  }

  const resumeUpiDonation = async (payment) => {
    try {
      const qr = await api.upiDonationQr(payment.id)
      setInitialOrganizationId(String(payment.organization_id))
      setInitialNeedId(payment.need_id ? String(payment.need_id) : '')
      setInitialDirectPayment({ ...payment, ...qr })
      setOnlineOpen(true)
    } catch (err) { toast.error(err.message) }
  }

  const downloadAck = async (payment) => {
    try {
      const receipt = await api.upiReceipt(payment.id)
      downloadUpiAcknowledgementPdf(receipt)
      toast.success('Verified donation receipt PDF downloaded.')
    } catch (err) {
      toast.error(err.message)
    }
  }

  const downloadPendingAck = (payment) => {
    downloadUpiAcknowledgementPdf({
      platform_name: 'CareBridge AI',
      receipt_number: payment.donation_reference || payment.receipt,
      donation_reference: payment.donation_reference || payment.receipt,
      organization: payment.organization_display_name || payment.organization_name,
      donor_name: user.name || user.email,
      amount_rupees: payment.amount_paise / 100,
      currency: payment.currency || 'INR',
      status: payment.status,
      payment_method: 'Direct UPI (Pending Administrator Verification)',
      purpose: payment.need_title || payment.purpose || 'General support',
      utr_number: payment.transaction_reference || 'Not submitted',
      payment_date: payment.payment_date || '—'
    })
    toast.info('Pending payment acknowledgement downloaded (not a verified receipt).')
  }

  const submitAllocation = async (event) => {
    event.preventDefault()
    if (!allocModal) return
    const amountNum = Number(allocForm.amount)
    if (!Number.isFinite(amountNum) || amountNum <= 0 || !allocForm.outcome.trim()) {
      toast.error('Enter a valid amount and confirmed outcome.')
      return
    }
    setAllocSaving(true)
    try {
      await api.createUpiAllocation(allocModal.id, {
        amount_paise: Math.round(amountNum * 100),
        need_id: allocModal.need_id || null,
        outcome: allocForm.outcome.trim()
      })
      toast.success('Confirmed allocation and outcome recorded.')
      setAllocModal(null)
      organizationUpiSummary.reload({ silent: true })
      organizationUpiAudit.reload({ silent: true })
    } catch (err) {
      toast.error(err.message)
    } finally {
      setAllocSaving(false)
    }
  }

  const upiSummary = upiPayments.data?.summary || {}
  const verifiedDonorTotal = upiSummary.verified_amount_paise || 0

  const onlineActions = user.role === 'donor'
    ? <Button onClick={() => { setInitialOrganizationId(''); setInitialNeedId(''); setInitialDirectPayment(null); setOnlineOpen(true) }} disabled={!organizations.length}><IconPlus className="h-4 w-4" />Donate now</Button>
    : user.role === 'organization'
      ? <Link to="/settings?tab=payments" className="btn-soft inline-flex items-center gap-1.5"><IconSettings className="h-4 w-4" /> UPI Payment Settings</Link>
      : null
  const manualAction = canRecord
    ? <Button variant="ghost" onClick={() => setManualOpen(true)}><IconPlus className="h-4 w-4" />Record donation</Button>
    : null

  return (
    <Layout title="Donations">
      <PageHeader icon={IconDonations} title="Donations"
        subtitle={user.role === 'donor' ? 'Support verified organizations directly via UPI QR (real bank-to-bank transfer).' : user.role === 'organization' ? 'Manage Direct UPI verification, confirmed donations, and donation-to-need tracking.' : 'Monitor recorded gifts and Direct UPI donations.'}
        actions={<>{manualAction}{onlineActions}</>} />

      {user.role === 'donor' && (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Verified total donated" value={upiPayments.loading ? '–' : formatMoney(verifiedDonorTotal / 100)} icon={IconDonations} tone="green" />
            <StatCard label="Pending / submitted UPI" value={upiPayments.loading ? '–' : upiSummary.pending_count ?? 0} icon={IconBuilding} tone="sky" />
            <StatCard label="Verified UPI donations" value={upiPayments.loading ? '–' : upiSummary.verified_count ?? 0} icon={IconDonations} tone="teal" />
            <StatCard label="Approved organizations" value={upiOptions.loading ? '–' : organizations.length} icon={IconBuilding} tone="rose" />
          </div>
          {upiOptions.error && <ErrorState message={upiOptions.error} onRetry={upiOptions.reload} />}
          {!upiOptions.loading && !upiOptions.error && organizations.length === 0 && (
            <div className="mb-5"><EmptyState icon={IconBuilding} title="No organizations are ready for Direct UPI donations" text="Organizations appear here once their official UPI ID has been approved by an administrator." /></div>
          )}
          <div className="mb-5 grid gap-4 md:grid-cols-2">
            {organizations.map((org) => (
              <div key={org.id} className="card p-5">
                <div className="flex items-start justify-between gap-3"><div><Pill tone="green">Verified</Pill><h2 className="mt-2 font-display text-base font-semibold text-ink">{org.organization_display_name || org.name}</h2></div><IconBuilding className="h-5 w-5 text-teal-700" /></div>
                <p className="mt-2 line-clamp-2 text-sm text-ink-muted">{org.description || 'Approved organization support.'}</p>
                <div className="mt-3 flex flex-wrap gap-1.5"><Pill tone="green">Direct UPI QR</Pill></div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[...new Set((org.needs || []).map((need) => need.category).filter(Boolean))].map((category) => <Pill key={category} tone="sky">{category}</Pill>)}
                  {!(org.needs || []).length && <Pill tone="gray">General support</Pill>}
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  <p className="text-xs text-ink-muted">{org.needs?.length || 0} open support request(s)</p>
                  <Button onClick={() => { setInitialDirectPayment(null); setInitialNeedId(''); setInitialOrganizationId(String(org.id)); setOnlineOpen(true) }}><IconDonations className="h-4 w-4" />Donate now</Button>
                </div>
              </div>
            ))}
          </div>
          <section className="mb-5">
            <h2 className="mb-3 font-display text-base font-semibold text-ink">Approved resource needs</h2>
            {recommendedNeeds.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {recommendedNeeds.map((need) => (
                  <div key={`${need.organization_id}-${need.id}`} className="card flex items-center justify-between gap-3 p-4">
                    <div>
                      <p className="font-semibold text-ink">{need.title || need.category}</p>
                      <p className="text-xs text-ink-muted">{need.organization_name}{need.category ? ` · ${need.category}` : ''}</p>
                    </div>
                    <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { setInitialDirectPayment(null); setInitialOrganizationId(String(need.organization_id)); setInitialNeedId(String(need.id)); setOnlineOpen(true) }}>
                      Support need
                    </Button>
                  </div>
                ))}
              </div>
            ) : <p className="card p-4 text-sm text-ink-muted">No open approved needs are available right now. General organization support may still be available.</p>}
          </section>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-ink">Direct UPI donation history</h2>
            <div className="flex flex-wrap gap-1.5">
              {[['all', 'All'], ['pending', 'Pending'], ['verified', 'Success'], ['rejected', 'Rejected'], ['expired', 'Expired']].map(([key, label]) => (
                <button key={key} type="button" onClick={() => setDonorStatusFilter(key)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${donorStatusFilter === key ? 'bg-teal-700 text-white' : 'bg-white text-ink-muted ring-1 ring-line hover:text-ink'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {upiPayments.loading ? <StatSkeleton count={2} /> : upiPayments.error ? <ErrorState message={upiPayments.error} onRetry={upiPayments.reload} /> : (
            <div className="card overflow-hidden">
              {!filteredDonorUpi.length ? <EmptyState icon={IconDonations} title="No Direct UPI donations here" text="Choose an organization with an approved UPI ID to pay directly from your bank account." /> : (
                <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-sm">
                  <thead><tr className="border-b border-line bg-teal-50/60 text-left text-xs text-ink-muted"><th className="px-4 py-3">Organization / need</th><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">UTR / payment date</th><th className="px-4 py-3">Updated</th><th className="px-4 py-3" /></tr></thead>
                  <tbody>{filteredDonorUpi.map((payment) => (
                    <tr key={payment.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-3.5 font-semibold text-ink">{payment.organization_display_name || payment.organization_name || 'Organization'}<p className="text-xs font-normal text-ink-muted">{payment.need_title || payment.purpose || 'General support'}</p></td>
                      <td className="px-4 py-3.5 font-mono text-xs text-ink-muted">{payment.donation_reference || payment.receipt}</td>
                      <td className="px-4 py-3.5 font-semibold text-teal-700">{formatMoney(payment.amount_paise / 100)}</td>
                      <td className="px-4 py-3.5"><StatusBadge status={payment.status} />{payment.verification_note && <p className="mt-1 max-w-xs text-xs text-ink-muted">{payment.verification_note}</p>}</td>
                      <td className="px-4 py-3.5 font-mono text-xs">{payment.transaction_reference || 'Not submitted'}{payment.payment_date && <p className="font-sans text-[11px] text-ink-muted">{payment.payment_date}</p>}</td>
                      <td className="px-4 py-3.5 text-ink-muted">{formatDate(payment.reviewed_at || payment.submitted_at || payment.created_at)}</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {payment.status === 'pending' && <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => resumeUpiDonation(payment)}>View QR / Submit UTR</Button>}
                          {['pending', 'submitted_for_verification'].includes(payment.status) && <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => downloadPendingAck(payment)}>Pending Ack</Button>}
                          {payment.status === 'verified' && <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => downloadAck(payment)}><IconDownload className="h-3.5 w-3.5" /> Verified Receipt</Button>}
                        </div>
                      </td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </div>
          )}

          <section className="mt-5">
            <h2 className="mb-3 font-display text-base font-semibold text-ink">My confirmed impact</h2>
            {upiImpact.error ? <ErrorState message={upiImpact.error} onRetry={upiImpact.reload} /> : (
              <div className="card p-4">
                <p className="font-semibold text-ink">{formatMoney((upiImpact.data?.confirmed_amount_paise || 0) / 100)} allocated and confirmed</p>
                {!upiImpact.data?.allocations?.length ? <p className="mt-1 text-sm text-ink-muted">Impact appears only after an organization confirms a verified donation allocation and records its outcome.</p> : (
                  <ul className="mt-3 divide-y divide-line">{upiImpact.data.allocations.map((allocation, index) => <li key={`${allocation.need_id}-${allocation.confirmed_at}-${index}`} className="py-3 text-sm"><p className="font-semibold text-ink">{allocation.organization_name}{allocation.need_name ? ` · ${allocation.need_name}` : ''}</p><p className="mt-1 text-ink-muted">{allocation.outcome}</p><p className="mt-1 text-xs text-ink-muted">{formatMoney(allocation.amount_paise / 100)} · Confirmed {formatDate(allocation.confirmed_at)}</p></li>)}</ul>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {user.role === 'organization' && (
        <section className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-ink">Direct UPI received donations &amp; verification</h2>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-ink-muted">UPI registration:</span>
              <StatusBadge status={organizationUpiSummary.data?.upi_setting_status || 'not_submitted'} />
            </div>
          </div>
          {organizationUpiSummary.loading ? <StatSkeleton count={4} /> : organizationUpiSummary.error ? <ErrorState message={organizationUpiSummary.error} onRetry={organizationUpiSummary.reload} /> : (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <StatCard label="Verified UPI total" value={formatMoney((organizationUpiSummary.data?.verified_amount_paise || 0) / 100)} icon={IconDonations} tone="green" />
                <StatCard label="Pending UPI amount" value={formatMoney((organizationUpiSummary.data?.pending_amount_paise || 0) / 100)} icon={IconDonations} tone="sky" />
                <StatCard label="Awaiting admin verify" value={organizationUpiSummary.data?.counts?.submitted_for_verification ?? 0} icon={IconDonations} tone="teal" />
                <StatCard label="Verified donations" value={organizationUpiSummary.data?.counts?.verified ?? 0} icon={IconDonations} tone="green" />
                <StatCard label="Rejected payments" value={organizationUpiSummary.data?.counts?.rejected ?? 0} icon={IconDonations} tone="gray" />
                <StatCard label="Expired requests" value={organizationUpiSummary.data?.counts?.expired ?? 0} icon={IconDonations} tone="gray" />
              </div>
              <div className="card overflow-hidden">
                {!organizationUpiSummary.data?.donations?.length ? <EmptyState icon={IconDonations} title="No Direct UPI donations yet" text="Configure and get your UPI ID approved under UPI Payment Settings to receive direct bank donations." /> : (
                  <div className="overflow-x-auto"><table className="w-full min-w-[960px] text-sm">
                    <thead><tr className="border-b border-line bg-teal-50/60 text-left text-xs text-ink-muted"><th className="px-4 py-3">Donation / donor</th><th className="px-4 py-3">Amount / need</th><th className="px-4 py-3">UTR / payment date</th><th className="px-4 py-3">Status / verified by</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
                    <tbody>{organizationUpiSummary.data.donations.map((payment) => (
                      <tr key={payment.id} className="border-b border-line last:border-0">
                        <td className="px-4 py-3.5 font-semibold text-ink">{payment.donor_name || `Donor #${payment.user_id}`}<p className="font-mono text-xs font-normal text-ink-muted">{payment.donation_reference || payment.receipt}</p></td>
                        <td className="px-4 py-3.5 font-semibold text-teal-700">{formatMoney(payment.amount_paise / 100)}<p className="text-xs font-normal text-ink-muted">{payment.need_title || payment.purpose || 'General support'}</p></td>
                        <td className="px-4 py-3.5 font-mono text-xs">{payment.transaction_reference || 'Not submitted'}{payment.payment_date && <p className="font-sans text-[11px] text-ink-muted">{payment.payment_date}</p>}</td>
                        <td className="px-4 py-3.5"><StatusBadge status={payment.status} />{payment.verified_by_email && <p className="mt-1 text-[11px] text-ink-muted">By {payment.verified_by_email}</p>}{payment.verification_note && <p className="mt-0.5 max-w-xs text-xs text-ink-muted">{payment.verification_note}</p>}</td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => setVerifyDonation(payment)}>
                              View details
                            </Button>
                            {payment.status === 'verified' && (
                              <Button variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { setAllocModal(payment); setAllocForm({ amount: (payment.amount_paise / 100).toFixed(2), outcome: '' }) }}>
                                Record allocation
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table></div>
                )}
              </div>

              {organizationUpiSummary.data?.need_breakdown?.length > 0 && (
                <>
                  <h3 className="mb-2 mt-5 font-display text-sm font-semibold text-ink">Donation-to-need tracking (verified only)</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {organizationUpiSummary.data.need_breakdown.map((item) => (
                      <div key={item.need_id ?? 'general'} className="card p-4">
                        <p className="text-sm font-semibold text-ink">{item.need_title}</p>
                        <p className="mt-1 font-display text-lg font-bold text-teal-700">{formatMoney(item.verified_amount_paise / 100)}</p>
                        <p className="text-xs text-ink-muted">{item.verified_count} verified donation(s)</p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <h3 className="mb-2 mt-5 font-display text-sm font-semibold text-ink">Confirmed allocation tracking</h3>
              <div className="card divide-y divide-line">
                {!organizationUpiSummary.data?.allocations?.length ? <p className="p-4 text-sm text-ink-muted">No organization-confirmed allocations or outcomes have been recorded.</p> : organizationUpiSummary.data.allocations.map((allocation, index) => <div key={`${allocation.donation_id}-${allocation.confirmed_at}-${index}`} className="flex flex-wrap justify-between gap-2 p-4 text-sm"><span><strong>Donation #{allocation.donation_id}</strong>{allocation.need_name ? ` · ${allocation.need_name}` : ''} · {allocation.outcome}</span><span className="text-ink-muted">{formatMoney(allocation.amount_paise / 100)} · {formatDate(allocation.confirmed_at)}</span></div>)}
              </div>

              <h3 className="mb-2 mt-5 font-display text-sm font-semibold text-ink">Payment verification history</h3>
              {organizationUpiAudit.loading ? <TableSkeleton rows={3} cols={2} /> : organizationUpiAudit.error ? <ErrorState message={organizationUpiAudit.error} onRetry={organizationUpiAudit.reload} /> : (
                <div className="card divide-y divide-line">
                  {!organizationUpiAudit.data?.events?.length ? <p className="p-4 text-sm text-ink-muted">No UPI verification actions have been recorded yet.</p> : organizationUpiAudit.data.events.slice(0, 20).map((event) => <div key={event.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>{event.action.replace(/^upi\./, '').replace(/_/g, ' ')} · #{event.entity_id} · {event.actor_role}</span><span className="text-xs text-ink-muted">{formatDate(event.created_at)}</span></div>)}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {user.role !== 'donor' && user.role !== 'organization' && (
        <>
          {manual.loading && !manual.data ? <StatSkeleton count={2} /> : null}
          {!manual.loading && !manual.error && manual.data && <div className="mb-5 grid gap-4 sm:grid-cols-2"><StatCard label="Recorded gifts" value={manual.data.length} icon={IconDonations} tone="rose" /><StatCard label="Recorded amount" value={formatMoney(manualTotal)} icon={IconDonations} tone="teal" /></div>}
        </>
      )}

      {user.role !== 'organization' && (
        <div className="mt-5 card p-4">
          <DataTable label="Recorded donations" caption="Recorded donations" rows={manual.data} loading={manual.loading} error={manual.error} onRetry={manual.reload} pageSize={10} initialSort={{ key: 'timestamp', dir: 'desc' }}
            searchPlaceholder="Search donations"
            filters={[{ key: 'status', label: 'Status', get: (item) => (item.status || 'unspecified').toLowerCase(), options: [...new Set((manual.data || []).map((item) => (item.status || 'unspecified').toLowerCase()))].sort().map((value) => ({ value, label: value.replace(/_/g, ' ') })) }]}
            columns={[
              { key: 'donor_name', header: 'Donor', sortValue: (item) => item.donor_name || '', render: (item) => item.donor_name || '–' },
              { key: 'need_name', header: 'For need', sortValue: (item) => item.need_name || '', render: (item) => item.need_name || '–' },
              { key: 'amount', header: 'Amount', sortValue: (item) => Number(item.amount || 0), render: (item) => formatMoney(item.amount) },
              { key: 'status', header: 'Status', sortValue: (item) => item.status || '', render: (item) => <StatusBadge status={item.status || 'unspecified'} /> },
              { key: 'timestamp', header: 'Date', sortValue: (item) => item.timestamp || '', render: (item) => formatDate(item.timestamp) }
            ]}
            detailTitle={(item) => `Donation #${item.id}`}
            detail={(item) => <dl className="space-y-3 text-sm">{[['Donor', item.donor_name || '–'], ['For need', item.need_name || '–'], ['Amount', formatMoney(item.amount)], ['Description', item.resource_description || '–'], ['Recorded', formatDate(item.timestamp)]].map(([label, value]) => <div key={label}><dt className="text-xs font-semibold text-ink-muted">{label}</dt><dd className="mt-0.5 text-ink">{value}</dd></div>)}</dl>}
            emptyTitle="No recorded donations" emptyText="Recorded in-kind and manual gifts will appear here." />
        </div>
      )}

      <OnlineDonationModal
        open={onlineOpen}
        onClose={() => setOnlineOpen(false)}
        options={{ organizations }}
        initialOrganizationId={initialOrganizationId}
        initialNeedId={initialNeedId}
        initialDirectPayment={initialDirectPayment}
        onConfirmed={onlineConfirmed}
      />

      <UpiVerificationModal
        donation={verifyDonation}
        open={!!verifyDonation}
        onClose={() => setVerifyDonation(null)}
        onUpdated={() => {
          organizationUpiSummary.reload({ silent: true })
          organizationUpiAudit.reload({ silent: true })
        }}
      />

      <Modal open={!!allocModal} onClose={allocSaving ? undefined : () => setAllocModal(null)} title="Record confirmed allocation / outcome" subtitle={allocModal ? `Donation #${allocModal.id} · ${formatMoney(allocModal.amount_paise / 100)}` : ''}>
        <form onSubmit={submitAllocation} className="space-y-4">
          <Field label="Amount allocated (INR)">
            <input className="field" type="number" min="0.01" step="0.01" required value={allocForm.amount} onChange={(e) => setAllocForm((c) => ({ ...c, amount: e.target.value }))} />
          </Field>
          <Field label="Confirmed outcome description">
            <textarea className="field min-h-[88px]" required maxLength={2000} value={allocForm.outcome} onChange={(e) => setAllocForm((c) => ({ ...c, outcome: e.target.value }))} placeholder="e.g. Purchased 20 school kits delivered to Grade 6 students." />
          </Field>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="ghost" onClick={() => setAllocModal(null)} disabled={allocSaving}>Cancel</Button>
            <Button type="submit" loading={allocSaving}>Save allocation</Button>
          </div>
        </form>
      </Modal>

      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="Record donation" subtitle="Record an in-kind or manually received donation.">
        <form onSubmit={submitManual} className="space-y-4">
          {user.role !== 'organization' && (
            <Field label="Donor (optional)">
              <select className="field" value={f.donor_id} onChange={set('donor_id')}>
                <option value="">No donor selected</option>
                {(donors.data || []).map((donor) => <option key={donor.id} value={donor.id}>{donor.name} (#{donor.id})</option>)}
              </select>
            </Field>
          )}
          <Field label="For need">
            <select className="field" value={f.need_id} onChange={set('need_id')} disabled={needs.loading || !!needs.error || !(needs.data || []).length}>
              <option value="">Select a need</option>
              {(needs.data || []).map((need) => <option key={need.id} value={need.id}>{need.category} (#{need.id})</option>)}
            </select>
          </Field>
          {needs.error && <div role="alert" className="text-sm text-red-700">Could not load needs: {needs.error} <Button type="button" variant="ghost" className="px-2 py-1 text-xs" onClick={() => needs.reload()}>Retry loading needs</Button></div>}
          {!needs.loading && !needs.error && !(needs.data || []).length && <p className="text-sm text-ink-muted">No needs are available for your organization.</p>}
          <Field label="Amount (optional)"><input className="field" type="number" min="0" step="0.01" value={f.amount} onChange={set('amount')} /></Field>
          <Field label="Description (optional)"><textarea className="field min-h-[72px]" maxLength={4000} value={f.resource_description} onChange={set('resource_description')} /></Field>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button type="button" variant="ghost" onClick={() => setManualOpen(false)} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={saving} disabled={needs.loading || !!needs.error || !(needs.data || []).length}>Save donation</Button>
          </div>
        </form>
      </Modal>
    </Layout>
  )
}
