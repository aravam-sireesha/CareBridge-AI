import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAuth, useLogout } from '../context/AuthContext.jsx'
import { useTheme } from '../context/ThemeContext.jsx'
import SecurityTab from '../components/SecurityTab.jsx'
import { ThemeSwitch } from '../components/ProfileMenu.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import DocumentsPanel from '../components/DocumentsPanel.jsx'
import AdminDocuments from '../components/AdminDocuments.jsx'
import { ownerFor } from '../lib/documents.js'
import StatusBadge from '../components/StatusBadge.jsx'
import KnowledgeModal from '../components/KnowledgeModal.jsx'
import { Button, ErrorState, Field, Modal, PageHeader, Pill, Skeleton, TableSkeleton, Tabs, formatDate, formatMoney } from '../components/ui.jsx'
import { IconBook, IconBuilding, IconCalendar, IconCheck, IconCopy, IconDatabase, IconDonations, IconKey, IconLogout, IconMoon, IconPeople, IconPin, IconSettings, IconSun, IconX } from '../components/icons.jsx'
import LocationCard from '../components/LocationCard.jsx'
import KnowledgeUpload from '../components/KnowledgeUpload.jsx'
import AvailabilityCard from '../components/AvailabilityCard.jsx'
import UpiQrCard from '../components/UpiQrCard.jsx'
import UpiVerificationModal from '../components/UpiVerificationModal.jsx'
import { fileToBase64 } from '../lib/documents.js'
import { buildUpiUri, isValidUpiId } from '../lib/upi.js'

const onboardingComplete = (status) => ['approved', 'completed'].includes(String(status || '').toLowerCase())

function LogoutCard() {
  const logout = useLogout()
  return (
    <div className="card mt-5 flex max-w-xl flex-wrap items-center justify-between gap-3 p-5">
      <div><p className="text-sm font-semibold text-ink">Sign out</p><p className="text-xs text-ink-muted">End your session on this device. You can sign in again at any time.</p></div>
      <Button variant="danger" onClick={logout}><IconLogout className="h-4 w-4" /> Log out</Button>
    </div>
  )
}

function ProfileTab() {
  const { user } = useAuth()
  const rows = [['Name', user.name], ['Email', user.email], ['Role', <StatusBadge key="r" status={user.role} />], ['Organization ID', user.organization_id ?? '–'], ['Donor ID', user.donor_id ?? '–'], ['Volunteer ID', user.volunteer_id ?? '–']]
  return (
    <>
    <div className="card max-w-xl p-6">
      <div className="mb-5 flex items-center gap-4"><span className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-teal-500 to-sky-600 font-display text-2xl font-bold text-white">{user.name.charAt(0).toUpperCase()}</span><div><p className="font-display text-lg font-semibold">{user.name}</p><p className="text-sm text-ink-muted">{user.email}</p></div></div>
      <dl className="divide-y divide-line">{rows.map(([k, v]) => <div key={k} className="flex items-center justify-between py-3 text-sm"><dt className="text-ink-muted">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>)}</dl>
    </div>
    <LogoutCard />
    </>
  )
}

function AppearanceTab() {
  const { mode, resolved } = useTheme()
  const label = mode === 'system' ? `System (currently ${resolved})` : mode === 'dark' ? 'Dark' : 'Light'
  return (
    <>
      <div className="card max-w-xl p-6">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-teal-50 text-teal-700">{resolved === 'dark' ? <IconMoon /> : <IconSun />}</span>
          <div><p className="font-display text-base font-semibold text-ink">Theme</p><p className="text-xs text-ink-muted">Current: {label}. Saved on this device.</p></div>
        </div>
        <ThemeSwitch />
        <p className="mt-3 text-xs text-ink-muted">Dark mode lowers glare in low light. “System” follows your device setting automatically.</p>
      </div>
      <LogoutCard />
    </>
  )
}

function UsersTab() {
  const toast = useToast()
  const { user: me } = useAuth()
  const { data, loading, error, reload } = useAsync(() => api.listUsers(), [])
  const [code, setCode] = useState(null)
  const changeRole = async (u, role) => { try { await api.setUserRole(u.id, role); toast.success('Role updated.'); reload({ silent: true }) } catch (e) { toast.error(e.message) } }
  const issue = async (u) => { try { setCode(await api.issueResetCode(u.id)) } catch (e) { toast.error(e.message) } }
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (loading) return <TableSkeleton rows={4} cols={4} />
  return (
    <>
      <div className="card overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b border-line bg-teal-50/60 text-left text-xs font-semibold text-ink-muted"><th className="px-4 py-3">Account</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
        <tbody>{data.map((u) => (
          <tr key={u.id} className="border-b border-line last:border-0 hover:bg-teal-50/40">
            <td className="px-4 py-3.5"><p className="font-semibold text-ink">{u.display_name}</p><p className="text-xs text-ink-muted">{u.email}</p></td>
            <td className="px-4 py-3.5"><select aria-label="Role" disabled={u.id === me.id} value={u.role} onChange={(e) => changeRole(u, e.target.value)} className="rounded-lg border border-line bg-white px-2 py-1 text-xs font-semibold capitalize">{['admin', 'organization', 'donor', 'volunteer'].map((r) => <option key={r}>{r}</option>)}</select></td>
            <td className="px-4 py-3.5 text-ink-muted">{formatDate(u.created_at)}</td>
            <td className="px-4 py-3.5 text-right"><Button variant="soft" className="px-3 py-1.5 text-xs" onClick={() => issue(u)}><IconKey className="h-3.5 w-3.5" /> Reset code</Button></td>
          </tr>))}</tbody></table></div></div>
      <Modal open={!!code} onClose={() => setCode(null)} title="One-time reset code" subtitle={code ? `For ${code.email}. Shown only once; expires in ${code.expires_in_minutes} minutes.` : ''}>
        {code && <><div className="break-all rounded-xl bg-bg p-4 font-mono text-[13px] text-ink">{code.token}</div>
          <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => { navigator.clipboard?.writeText(code.token); toast.success('Code copied.') }}><IconCopy className="h-4 w-4" /> Copy</Button><Button onClick={() => setCode(null)}>Done</Button></div>
          <p className="mt-3 text-xs text-ink-muted">Give this code to the account owner. They enter it on the “Forgot password” page.</p></>}
      </Modal>
    </>
  )
}

function OrganizationsTab() {
  const toast = useToast()
  const { data, loading, error, reload } = useAsync(() => api.listOrganizations(), [])
  const upiSettings = useAsync(() => api.adminUpiSettings(), [])
  const upiAudit = useAsync(() => api.upiAuditHistory(), [])
  const upiDuplicates = useAsync(() => api.duplicateUpiReferences(), [])
  const [upiFilter, setUpiFilter] = useState({ organization_id: '', donor_id: '', need_id: '', status: '', min_rupees: '', max_rupees: '' })
  const upiPayments = useAsync(() => api.adminUpiDonations({
    organization_id: upiFilter.organization_id || undefined,
    donor_id: upiFilter.donor_id || undefined,
    need_id: upiFilter.need_id || undefined,
    status: upiFilter.status || undefined,
    min_amount_paise: upiFilter.min_rupees === '' ? undefined : Math.round(Number(upiFilter.min_rupees) * 100),
    max_amount_paise: upiFilter.max_rupees === '' ? undefined : Math.round(Number(upiFilter.max_rupees) * 100)
  }), [upiFilter])
  const [upiReviewModal, setUpiReviewModal] = useState(null) // { item, decision }
  const [upiReviewNote, setUpiReviewNote] = useState('')
  const [upiReviewSaving, setUpiReviewSaving] = useState(false)
  const [inspectDonation, setInspectDonation] = useState(null)
  const [qrPreviewItem, setQrPreviewItem] = useState(null)
  const [qrPreviewBlobUrl, setQrPreviewBlobUrl] = useState('')
  useEffect(() => {
    let active = true
    let objectUrl = ''
    if (!qrPreviewItem?.has_qr_image || !qrPreviewItem?.qr_image_url) {
      setQrPreviewBlobUrl('')
      return undefined
    }
    api.fetchProtectedBlobUrl(qrPreviewItem.qr_image_url)
      .then((url) => {
        objectUrl = url
        if (active) setQrPreviewBlobUrl(url)
        else URL.revokeObjectURL(url)
      })
      .catch(() => { if (active) setQrPreviewBlobUrl('') })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [qrPreviewItem])
  const reviewVerification = async (o, decision) => {
    const status = o.verified ? 'verified' : o.verification_status || 'pending'
    const reason = decision === 'reject' ? window.prompt(`Reason for rejecting ${o.name}:`) : null
    if (decision === 'reject' && !reason?.trim()) return
    try {
      await api.decideVerification(o.id, { decision, note: reason?.trim() || null, expected_status: status })
      toast.success(decision === 'approve' ? 'Organization verified.' : 'Organization rejected.')
      reload({ silent: true })
    } catch (e) { toast.error(e.message) }
  }
  const openUpiReview = (item, decision) => {
    setUpiReviewModal({ item, decision })
    setUpiReviewNote('')
  }
  const submitUpiReview = async (event) => {
    event.preventDefault()
    if (!upiReviewModal) return
    const { item, decision } = upiReviewModal
    if ((decision === 'rejected' || decision === 'inactive') && !upiReviewNote.trim()) {
      toast.error('Please enter a reason.')
      return
    }
    setUpiReviewSaving(true)
    try {
      await api.reviewUpiSettings(item.organization_id, {
        decision,
        note: upiReviewNote.trim() || null
      })
      toast.success(
        decision === 'approved'
          ? 'Organization UPI ID approved.'
          : decision === 'inactive'
            ? 'Organization UPI ID deactivated.'
            : 'Organization UPI ID rejected.'
      )
      setUpiReviewModal(null)
      upiSettings.reload({ silent: true })
      upiAudit.reload({ silent: true })
    } catch (err) {
      toast.error(err.message)
    } finally {
      setUpiReviewSaving(false)
    }
  }
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (loading) return <TableSkeleton rows={4} cols={3} />
  return (
    <>
      {upiPayments.data?.summary && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            ['pending_count', 'Pending QR'],
            ['submitted_count', 'Submitted UTR'],
            ['verified_count', 'Success (Verified)'],
            ['rejected_count', 'Rejected'],
            ['expired_count', 'Expired']
          ].map(([key, label]) => (
            <div key={key} className="card p-4">
              <p className="text-xs text-ink-muted">{label}</p>
              <p className="mt-1 font-display text-xl font-semibold text-ink">{upiPayments.data.summary[key] || 0}</p>
            </div>
          ))}
        </div>
      )}
      <section className="card mt-4 overflow-hidden">
        <div className="border-b border-line px-4 py-3 font-display text-sm font-semibold text-ink">Organization Direct UPI registration requests</div>
        {upiSettings.loading ? <TableSkeleton rows={3} cols={4} /> : upiSettings.error ? <ErrorState message={upiSettings.error} onRetry={upiSettings.reload} /> : !upiSettings.data?.settings?.length ? <p className="p-5 text-center text-sm text-ink-muted">No organization UPI details have been submitted.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-sm">
            <thead><tr className="border-b border-line bg-teal-50/60 text-left text-xs text-ink-muted"><th className="px-4 py-3">Organization / display name</th><th className="px-4 py-3">UPI ID</th><th className="px-4 py-3">Uploaded QR</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Review</th></tr></thead>
            <tbody>{upiSettings.data.settings.map((item) => <tr key={item.id} className="border-b border-line last:border-0">
              <td className="px-4 py-3.5"><p className="font-semibold text-ink">{item.organization_name}</p><p className="text-xs text-ink-muted">Display: {item.organization_display_name || item.organization_name}</p></td>
              <td className="px-4 py-3.5 font-mono text-xs">{item.upi_id}</td>
              <td className="px-4 py-3.5"><Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setQrPreviewItem(item)}>{item.has_qr_image ? 'Preview uploaded + generated QR' : 'Preview generated QR'}</Button></td>
              <td className="px-4 py-3.5"><StatusBadge status={item.status} />{item.review_note && <p className="mt-1 max-w-xs text-xs text-ink-muted">{item.review_note}</p>}</td>
              <td className="px-4 py-3.5 text-right">
                {item.status === 'pending' && <div className="flex justify-end gap-2"><Button className="px-3 py-1.5 text-xs" onClick={() => openUpiReview(item, 'approved')}>Approve</Button><Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => openUpiReview(item, 'rejected')}>Reject</Button></div>}
                {item.status === 'approved' && <Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => openUpiReview(item, 'inactive')}>Deactivate</Button>}
                {item.status === 'inactive' && <Button className="px-3 py-1.5 text-xs" onClick={() => openUpiReview(item, 'approved')}>Reactivate</Button>}
              </td>
            </tr>)}</tbody>
          </table></div>
        )}
      </section>
      <section className="card mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <span className="font-display text-sm font-semibold text-ink">Direct UPI verification monitoring</span>
          {upiPayments.data?.summary && (
            <span className="text-xs text-ink-muted">
              Verified total: <strong className="text-teal-700">{formatMoney((upiPayments.data.summary.verified_amount_paise || 0) / 100)}</strong> ({upiPayments.data.summary.verified_count || 0})
            </span>
          )}
        </div>
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Organization ID"><input className="field" type="number" min="1" value={upiFilter.organization_id} onChange={(event) => setUpiFilter((current) => ({ ...current, organization_id: event.target.value }))} /></Field>
          <Field label="Donor user ID"><input className="field" type="number" min="1" value={upiFilter.donor_id} onChange={(event) => setUpiFilter((current) => ({ ...current, donor_id: event.target.value }))} /></Field>
          <Field label="Need ID"><input className="field" type="number" min="1" value={upiFilter.need_id} onChange={(event) => setUpiFilter((current) => ({ ...current, need_id: event.target.value }))} /></Field>
          <Field label="Status"><select className="field" value={upiFilter.status} onChange={(event) => setUpiFilter((current) => ({ ...current, status: event.target.value }))}><option value="">All statuses</option>{['pending', 'submitted_for_verification', 'verified', 'rejected', 'expired', 'failed'].map((value) => <option key={value} value={value}>{value.replace(/_/g, ' ')}</option>)}</select></Field>
          <Field label="Minimum INR"><input className="field" type="number" min="0" step="0.01" value={upiFilter.min_rupees} onChange={(event) => setUpiFilter((current) => ({ ...current, min_rupees: event.target.value }))} /></Field>
          <Field label="Maximum INR"><input className="field" type="number" min="0" step="0.01" value={upiFilter.max_rupees} onChange={(event) => setUpiFilter((current) => ({ ...current, max_rupees: event.target.value }))} /></Field>
        </div>
        {upiPayments.loading ? <TableSkeleton rows={3} cols={5} /> : upiPayments.error ? <ErrorState message={upiPayments.error} onRetry={upiPayments.reload} /> : !upiPayments.data?.donations?.length ? <p className="p-5 text-center text-sm text-ink-muted">No Direct UPI donations match these filters.</p> : (
          <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm">
            <thead><tr className="border-b border-line bg-teal-50/60 text-left text-xs text-ink-muted"><th className="px-4 py-3">Organization / donor</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Need / purpose</th><th className="px-4 py-3">UTR / payment date</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead>
            <tbody>{upiPayments.data.donations.map((item) => <tr key={item.id} className="border-b border-line last:border-0">
              <td className="px-4 py-3.5"><p className="font-semibold text-ink">{item.organization_display_name || item.organization_name}</p><p className="text-xs text-ink-muted">{item.donor_email || `Donor user #${item.user_id}`}</p></td>
              <td className="px-4 py-3.5 font-semibold text-teal-700">{formatMoney(item.amount_paise / 100)}</td>
              <td className="px-4 py-3.5 text-ink-muted">{item.need_title || item.purpose || 'General'}</td>
              <td className="px-4 py-3.5 font-mono text-xs">{item.transaction_reference || 'Not submitted'}{item.payment_date && <p className="font-sans text-[11px] text-ink-muted">{item.payment_date}</p>}</td>
              <td className="px-4 py-3.5"><StatusBadge status={item.status} /></td>
              <td className="px-4 py-3.5 text-right"><Button variant={item.status === 'submitted_for_verification' ? 'primary' : 'ghost'} className="px-3 py-1.5 text-xs" onClick={() => setInspectDonation(item)}>{item.status === 'submitted_for_verification' ? 'Verify / Reject' : 'Inspect'}</Button></td>
            </tr>)}</tbody>
          </table></div>
        )}
      </section>
      <section className="card mt-4 overflow-hidden">
        <div className="border-b border-line px-4 py-3 font-display text-sm font-semibold text-ink">Direct UPI audit history</div>
        {upiAudit.loading ? <TableSkeleton rows={3} cols={3} /> : upiAudit.error ? <ErrorState message={upiAudit.error} onRetry={upiAudit.reload} /> : !upiAudit.data?.events?.length ? <p className="p-5 text-center text-sm text-ink-muted">No UPI audit events.</p> : (
          <div className="divide-y divide-line">{upiAudit.data.events.slice(0, 25).map((event) => <div key={event.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm"><span>{event.action.replace(/^upi\./, '').replace(/_/g, ' ')} · {event.entity_type} #{event.entity_id} · {event.actor_role || 'system'}</span><span className="text-xs text-ink-muted">{formatDate(event.created_at)}</span></div>)}</div>
        )}
      </section>
      <section className="card mt-4 overflow-hidden">
        <div className="border-b border-line px-4 py-3 font-display text-sm font-semibold text-ink">Duplicate UPI reference attempts</div>
        {upiDuplicates.loading ? <TableSkeleton rows={2} cols={3} /> : upiDuplicates.error ? <ErrorState message={upiDuplicates.error} onRetry={upiDuplicates.reload} /> : !upiDuplicates.data?.attempts?.length ? <p className="p-5 text-center text-sm text-ink-muted">No duplicate reference attempts have been recorded.</p> : (
          <div className="divide-y divide-line">{upiDuplicates.data.attempts.map((attempt) => <div key={attempt.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm"><span>Rejected duplicate submission · Donation #{attempt.donation_id} · Donor user #{attempt.actor_user_id} · ref …{attempt.transaction_reference_suffix}</span><span className="text-xs text-ink-muted">{formatDate(attempt.created_at)}</span></div>)}</div>
        )}
      </section>
      <div className="card mt-4 overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[780px] text-sm">
      <thead><tr className="border-b border-line bg-teal-50/60 text-left text-xs font-semibold text-ink-muted"><th className="px-4 py-3">Organization</th><th className="px-4 py-3">Verification</th><th className="px-4 py-3">Last updated</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
      <tbody>{data.map((o) => (
        <tr key={o.id} className="border-b border-line last:border-0 hover:bg-teal-50/40">
          <td className="px-4 py-3.5"><p className="font-semibold text-ink">{o.name}</p><p className="text-xs text-ink-muted">{o.legal_name || 'Legal name not provided'} · {o.contact || o.authorized_representative_contact || 'No contact'} · {o.registration_number || 'No registration number'}</p></td>
          <td className="px-4 py-3.5"><StatusBadge status={o.verified ? 'verified' : o.verification_status || 'pending'} /></td>
          <td className="px-4 py-3.5 text-ink-muted">{formatDate(o.updated_at || o.created_at)}</td>
          <td className="px-4 py-3.5 text-right"><div className="flex flex-wrap justify-end gap-2">
            {!o.verified && <Button variant="primary" className="px-3 py-1.5 text-xs" onClick={() => reviewVerification(o, 'approve')}><IconCheck className="h-3.5 w-3.5" />Verify</Button>}
            {o.verification_status !== 'rejected' && <Button variant="danger" className="px-3 py-1.5 text-xs" onClick={() => reviewVerification(o, 'reject')}><IconX className="h-3.5 w-3.5" />Reject</Button>}
          </div></td>
        </tr>))}</tbody></table></div></div>
      <Modal open={!!upiReviewModal} onClose={upiReviewSaving ? undefined : () => setUpiReviewModal(null)} title={upiReviewModal?.decision === 'approved' ? 'Approve organization UPI details' : upiReviewModal?.decision === 'inactive' ? 'Deactivate organization UPI details' : 'Reject organization UPI details'} subtitle={upiReviewModal ? `${upiReviewModal.item.organization_name} · ${upiReviewModal.item.upi_id}` : ''}>
        {upiReviewModal && (
          <form onSubmit={submitUpiReview} className="space-y-4">
            <p className="text-sm text-ink-muted">
              {upiReviewModal.decision === 'approved'
                ? 'Confirm that you verified this official UPI ID belongs to the verified organization before approving it for donor payments.'
                : upiReviewModal.decision === 'inactive'
                  ? 'Deactivating this UPI ID immediately hides the organization from donors until re-approved.'
                  : 'Explain why these UPI details are being rejected so the organization can submit corrected details.'}
            </p>
            <Field label={upiReviewModal.decision === 'approved' ? 'Review note (optional)' : 'Reason (required)'}>
              <textarea className="field min-h-[80px]" maxLength={500} required={upiReviewModal.decision !== 'approved'} value={upiReviewNote} onChange={(e) => setUpiReviewNote(e.target.value)} />
            </Field>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button type="button" variant="ghost" onClick={() => setUpiReviewModal(null)} disabled={upiReviewSaving}>Cancel</Button>
              <Button type="submit" variant={upiReviewModal.decision === 'approved' ? 'primary' : 'danger'} loading={upiReviewSaving}>
                {upiReviewModal.decision === 'approved' ? 'Approve UPI ID' : upiReviewModal.decision === 'inactive' ? 'Deactivate UPI ID' : 'Reject UPI ID'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
      <Modal open={!!qrPreviewItem} onClose={() => setQrPreviewItem(null)} title="Inspect organization UPI QR" subtitle={qrPreviewItem ? `${qrPreviewItem.organization_display_name || qrPreviewItem.organization_name} · ${qrPreviewItem.upi_id}` : ''} wide>
        {qrPreviewItem && (
          <div className="space-y-4">
            <UpiQrCard
              upiUri={qrPreviewItem.upi_uri || buildUpiUri({ upiId: qrPreviewItem.upi_id, organizationName: qrPreviewItem.organization_display_name || qrPreviewItem.organization_name })}
              upiId={qrPreviewItem.upi_id}
              organizationName={qrPreviewItem.organization_display_name || qrPreviewItem.organization_name}
              fallbackSvgDataUri={qrPreviewItem.qr_svg_data_uri}
              showNotice={false}
              compact
            />
            {qrPreviewItem.has_qr_image && (
              <div className="border-t border-line pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Organization-uploaded official QR image</p>
                {qrPreviewBlobUrl ? (
                  <img src={qrPreviewBlobUrl} alt="Uploaded official UPI QR" className="h-56 w-56 rounded-xl border border-line bg-white p-2 object-contain" />
                ) : (
                  <p className="text-xs text-ink-muted">Loading uploaded QR image…</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
      <UpiVerificationModal
        donation={inspectDonation}
        open={!!inspectDonation}
        onClose={() => setInspectDonation(null)}
        onUpdated={() => {
          upiPayments.reload({ silent: true })
          upiAudit.reload({ silent: true })
          upiDuplicates.reload({ silent: true })
        }}
      />
    </>
  )
}

function PaymentOnboardingTab() {
  const toast = useToast()
  const { user } = useAuth()
  const organizations = useAsync(() => api.listOrganizations(), [])
  const upiSettings = useAsync(() => api.organizationUpiSettings(), [])
  const organization = (organizations.data || []).find((item) => item.id === user.organization_id)
  const [upiId, setUpiId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [upiSaving, setUpiSaving] = useState(false)
  const [qrFile, setQrFile] = useState(null)
  const [qrUploading, setQrUploading] = useState(false)
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState('')
  const [form, setForm] = useState({
    legal_name: '',
    authorized_representative_name: '',
    authorized_representative_contact: ''
  })
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!organization) return
    setForm({
      legal_name: organization.legal_name || organization.name || '',
      authorized_representative_name: organization.authorized_representative_name || '',
      authorized_representative_contact: organization.authorized_representative_contact || ''
    })
  }, [organization?.id, organization?.legal_name, organization?.authorized_representative_name, organization?.authorized_representative_contact])
  useEffect(() => {
    setUpiId(upiSettings.data?.upi_id || '')
    setDisplayName(upiSettings.data?.organization_display_name || organization?.name || '')
  }, [upiSettings.data?.upi_id, upiSettings.data?.organization_display_name, organization?.name])
  useEffect(() => {
    let active = true
    let objectUrl = ''
    if (!upiSettings.data?.has_qr_image || !upiSettings.data?.qr_image_url) {
      setUploadedPreviewUrl('')
      return undefined
    }
    api.fetchProtectedBlobUrl(upiSettings.data.qr_image_url)
      .then((url) => {
        objectUrl = url
        if (active) setUploadedPreviewUrl(url)
        else URL.revokeObjectURL(url)
      })
      .catch(() => { if (active) setUploadedPreviewUrl('') })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [upiSettings.data?.has_qr_image, upiSettings.data?.qr_image_url, upiSettings.data?.updated_at])

  const upiValid = isValidUpiId(upiId)
  const previewUri = upiValid && displayName.trim().length >= 2
    ? buildUpiUri({ upiId: upiId.trim(), organizationName: displayName.trim() })
    : ''

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      await api.submitPaymentOnboarding(organization.id, { ...form, payment_onboarding_status: 'submitted' })
      toast.success('Payment onboarding submitted for administrator review.')
      organizations.reload({ silent: true })
    } catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }
  const submitUpi = async (event) => {
    event.preventDefault()
    if (!upiValid) {
      toast.error('Enter a valid UPI ID, such as organization@bank.')
      return
    }
    if (displayName.trim().length < 2) {
      toast.error('Enter the organization display name shown to donors.')
      return
    }
    setUpiSaving(true)
    try {
      await api.submitUpiSettings({ upi_id: upiId.trim(), organization_display_name: displayName.trim() })
      toast.success('UPI payment details submitted for administrator approval.')
      upiSettings.reload({ silent: true })
    } catch (err) { toast.error(err.message) } finally { setUpiSaving(false) }
  }
  const uploadQrImage = async () => {
    if (!qrFile) return
    setQrUploading(true)
    try {
      await api.uploadUpiQrImage({
        filename: qrFile.name,
        content_type: qrFile.type,
        data_base64: await fileToBase64(qrFile)
      })
      setQrFile(null)
      toast.success('Official UPI QR image uploaded and submitted for approval.')
      upiSettings.reload({ silent: true })
    } catch (err) {
      toast.error(err.message)
    } finally {
      setQrUploading(false)
    }
  }
  const removeQrImage = async () => {
    setQrUploading(true)
    try {
      await api.deleteUpiQrImage()
      toast.success('Uploaded QR image removed.')
      upiSettings.reload({ silent: true })
    } catch (err) {
      toast.error(err.message)
    } finally {
      setQrUploading(false)
    }
  }
  if (organizations.loading) return <TableSkeleton rows={3} cols={2} />
  if (organizations.error) return <ErrorState message={organizations.error} onRetry={organizations.reload} />
  if (!organization) return <ErrorState message="Organization profile not found." />
  return (
    <div className="max-w-3xl space-y-5">
    <div className="card p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-ink">Organization Direct UPI Payment Settings</h2>
          <p className="mt-1 text-sm text-ink-muted">Register your organization&apos;s official UPI ID and display name. Donors only see these details after an administrator approves them.</p>
        </div>
        <StatusBadge status={upiSettings.data?.status || 'not_submitted'} />
      </div>
      {upiSettings.error && <ErrorState message={upiSettings.error} onRetry={upiSettings.reload} />}
      {upiSettings.data?.review_note && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Admin note: {upiSettings.data.review_note}</p>}
      <form onSubmit={submitUpi} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Official UPI ID">
            <input className="field font-mono" required maxLength={256} value={upiId} onChange={(event) => setUpiId(event.target.value)} placeholder="organization@bank" autoComplete="off" />
            {upiId.trim() && !upiValid && <span className="mt-1 block text-xs text-red-600">Enter a valid UPI ID (e.g. trustname@sbi).</span>}
          </Field>
          <Field label="Account holder / Organization display name">
            <input className="field" required minLength={2} maxLength={200} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Shown to donors in UPI app" />
          </Field>
        </div>
        <p className="text-xs text-ink-muted">
          Use only your organization&apos;s authorized bank-linked UPI account—never a personal account. Never enter UPI PINs, bank passwords, card PINs, or private banking credentials. Any change resets status to <strong>pending</strong> for admin re-approval.
        </p>
        <div className="flex justify-end">
          <Button type="submit" loading={upiSaving} disabled={!upiValid || displayName.trim().length < 2}>
            Submit UPI details for approval
          </Button>
        </div>
      </form>

      {previewUri && (
        <div className="mt-5 rounded-xl border border-line bg-bg p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Generated QR preview</h3>
            <Pill tone={upiSettings.data?.status === 'approved' ? 'green' : 'amber'}>
              {upiSettings.data?.status === 'approved' ? 'Approved & active' : 'Draft preview — not visible to donors yet'}
            </Pill>
          </div>
          <UpiQrCard
            upiUri={previewUri}
            upiId={upiId.trim()}
            organizationName={displayName.trim()}
            fallbackSvgDataUri={upiSettings.data?.qr_svg_data_uri}
            showNotice={false}
            compact
            label="Organization UPI QR preview"
          />
        </div>
      )}

      {upiSettings.data?.id && (
        <div className="mt-5 space-y-3 border-t border-line pt-5">
          <h3 className="text-sm font-semibold text-ink">Upload official UPI QR image (optional)</h3>
          <p className="text-xs text-ink-muted">Upload PNG, JPEG, or WebP (max 2 MB) from your bank or authorized merchant app. Uploading a new QR resets approval status to pending.</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="QR image file" className="min-w-[240px] flex-1">
              <input className="field" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setQrFile(e.target.files?.[0] || null)} />
            </Field>
            <Button type="button" loading={qrUploading} disabled={!qrFile} onClick={uploadQrImage}>Upload QR image</Button>
            {upiSettings.data?.has_qr_image && (
              <Button type="button" variant="danger" disabled={qrUploading} onClick={removeQrImage}>Remove image</Button>
            )}
          </div>
          {uploadedPreviewUrl && (
            <div className="pt-2">
              <p className="mb-2 text-xs text-ink-muted">Currently uploaded official QR image:</p>
              <img src={uploadedPreviewUrl} alt="Uploaded official organization UPI QR" className="h-44 w-44 rounded-xl border border-line bg-white p-2 object-contain" />
            </div>
          )}
        </div>
      )}
    </div>

    <div className="card p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-display text-base font-semibold text-ink">Organization verification &amp; representative details</h2><p className="mt-1 text-sm text-ink-muted">Keep legal entity and authorized representative details up to date for administrator review before activating Direct UPI donations.</p></div>
        <Pill tone={organization.verified && organization.verification_status === 'verified' && upiSettings.data?.status === 'approved' ? 'green' : 'gray'}>{organization.verified && organization.verification_status === 'verified' && upiSettings.data?.status === 'approved' ? 'Direct UPI active' : 'Direct UPI pending approval'}</Pill>
      </div>
      <dl className="mb-5 grid gap-3 rounded-xl bg-bg p-4 sm:grid-cols-2">
        <div><dt className="text-xs text-ink-muted">Organization verification</dt><dd className="mt-1"><StatusBadge status={organization.verified ? 'verified' : 'not verified'} /></dd></div>
        <div><dt className="text-xs text-ink-muted">UPI registration status</dt><dd className="mt-1"><StatusBadge status={upiSettings.data?.status || 'not_submitted'} /></dd></div>
      </dl>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Legal organization name"><input className="field" required minLength={2} maxLength={300} value={form.legal_name} onChange={(event) => setForm((current) => ({ ...current, legal_name: event.target.value }))} /></Field>
        <Field label="Authorized representative name"><input className="field" required minLength={2} maxLength={200} value={form.authorized_representative_name} onChange={(event) => setForm((current) => ({ ...current, authorized_representative_name: event.target.value }))} /></Field>
        <Field label="Authorized representative contact" className="sm:col-span-2"><input className="field" required minLength={5} maxLength={200} value={form.authorized_representative_contact} onChange={(event) => setForm((current) => ({ ...current, authorized_representative_contact: event.target.value }))} /></Field>
        <p className="text-xs text-ink-muted sm:col-span-2">CareBridge never collects bank passwords, UPI PINs, or private banking credentials. Donations transfer directly to your approved UPI-linked bank account.</p>
        <div className="flex justify-end sm:col-span-2"><Button type="submit" loading={saving}>Save organization details</Button></div>
      </form>
    </div>
    </div>
  )
}


function KnowledgeTab() {
  const toast = useToast()
  const kb = useAsync(() => api.listKnowledge(), [])
  const status = useAsync(() => api.assistantStatus(), [])
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reindexing, setReindexing] = useState(false)
  const [f, setF] = useState({ title: '', content: '', source: '' })
  const submit = async (e) => {
    e.preventDefault(); setSaving(true)
    try { await api.addKnowledge({ title: f.title, content: f.content, source: f.source || null }); toast.success('Entry saved and indexed.'); setOpen(false); setF({ title: '', content: '', source: '' }); kb.reload({ silent: true }); status.reload({ silent: true }) }
    catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }
  const reindex = async () => { setReindexing(true); try { const r = await api.reindexKnowledge(); toast.success(`${r.embedded} entries indexed.`); status.reload({ silent: true }) } catch (e) { toast.error(e.message) } finally { setReindexing(false) } }
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">{status.data ? `${status.data.embedded_entries} of ${status.data.knowledge_entries} entries are searchable by the assistant.` : ' '}</p>
        <div className="flex gap-2"><Button variant="ghost" loading={reindexing} onClick={reindex}>Index new entries</Button><Button onClick={() => setOpen(true)}>Add entry</Button></div>
      </div>
      <KnowledgeUpload onDone={() => { kb.reload({ silent: true }); status.reload({ silent: true }) }} />
      {kb.error ? <ErrorState message={kb.error} onRetry={kb.reload} /> : kb.loading ? <TableSkeleton rows={4} cols={3} /> : (
        <div className="space-y-3">{(kb.data || []).map((k) => <div key={k.id} className="card p-4"><div className="flex items-start justify-between gap-3"><p className="font-semibold text-ink">{k.title}</p>{k.source && <Pill tone="sky">{k.source}</Pill>}</div><p className="mt-1.5 line-clamp-2 text-sm text-ink-muted">{k.content}</p></div>)}
          {!kb.data?.length && <p className="card p-6 text-center text-sm text-ink-muted">No entries yet.</p>}</div>
      )}
      <KnowledgeModal open={open} onClose={() => setOpen(false)} onSaved={() => { kb.reload({ silent: true }); status.reload({ silent: true }) }} />
    </>
  )
}

function SystemTab() {
  const { data, loading, error, reload } = useAsync(() => api.health(), [])
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (loading) return <Skeleton className="h-64 w-full" />
  const ok = data.database.connected, schema = data.schema
  const checks = [
    ['PostgreSQL connection', ok, ok ? `Connected (${data.database.dialect})` : data.database.error],
    ['Database schema matches the code', schema?.ok, schema?.ok ? `Alembic revision ${schema.alembic_version || 'n/a'}` : schema ? (schema.fix + ' Missing: ' + JSON.stringify(schema.missing_columns) + (schema.missing_tables.length ? ' tables: ' + schema.missing_tables.join(', ') : '')) : 'Unknown'],
    ['SECRET_KEY configured', data.secret_key_configured, data.secret_key_configured ? 'Login tokens can be signed' : 'Add SECRET_KEY to backend/.env'],
    ['Career model loaded', data.models?.career_recommender, ''], ['Fraud model loaded', data.models?.fraud_detector, ''],
    ['RAG knowledge indexed', data.assistant?.embedded_entries > 0, data.assistant ? `${data.assistant.embedded_entries}/${data.assistant.knowledge_entries} entries · ${data.assistant.mode?.replace('_', ' ')}` : '']
  ]
  return (
    <>
      <div className="card divide-y divide-line">{checks.map(([l, good, note]) => (
        <div key={l} className="flex items-start gap-3 p-4"><span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-white ${good ? 'bg-green-500' : 'bg-red-500'}`}>{good ? <IconCheck className="h-3.5 w-3.5" /> : <IconX className="h-3.5 w-3.5" />}</span><div><p className="text-sm font-semibold text-ink">{l}</p>{note && <p className="text-xs text-ink-muted">{note}</p>}</div></div>))}</div>
      {data.row_counts && <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{Object.entries(data.row_counts).map(([k, v]) => <div key={k} className="card p-4"><p className="text-xs capitalize text-ink-muted">{k.replace('_', ' ')}</p><p className="font-display text-2xl font-bold text-teal-700">{v}</p></div>)}</div>}
      <Button variant="ghost" className="mt-4" onClick={reload}>Re-check</Button>
    </>
  )
}

export default function Settings() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const isAdmin = user.role === 'admin'
  const logout = useLogout()
  const tabs = [{ key: 'profile', label: 'Profile', icon: IconSettings }, { key: 'appearance', label: 'Appearance', icon: IconMoon }, { key: 'security', label: 'Security', icon: IconKey }]
  if (!isAdmin) tabs.splice(2, 0, { key: 'location', label: 'Location', icon: IconPin })
  if (user.role === 'organization') tabs.splice(3, 0, { key: 'payments', label: 'UPI & Payment Settings', icon: IconDonations })
  if (user.role === 'volunteer') tabs.splice(3, 0, { key: 'availability', label: 'Availability', icon: IconCalendar })
  const docOwner = ownerFor(user)
  if (docOwner) tabs.push({ key: 'documents', label: 'Documents', icon: IconBook })
  if (isAdmin) tabs.push({ key: 'users', label: 'Users', icon: IconPeople }, { key: 'orgs', label: 'UPI & Online Donations', icon: IconDonations }, { key: 'documents', label: 'Documents', icon: IconBook }, { key: 'knowledge', label: 'Knowledge base', icon: IconBook }, { key: 'system', label: 'System & database', icon: IconDatabase })
  const tab = tabs.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'profile'
  return (
    <Layout title="Settings">
      <PageHeader icon={IconSettings} title="Settings" subtitle={isAdmin ? 'Manage accounts, organizations, online donations, the assistant knowledge base and system health.' : 'Your account details and appearance.'}
        actions={<button type="button" onClick={logout} className="btn bg-white/15 text-white hover:bg-white/25"><IconLogout className="h-4 w-4" /> Log out</button>} />
      {tabs.length > 1 && <Tabs tabs={tabs} value={tab} onChange={(k) => setParams({ tab: k })} />}
      {tab === 'profile' && <ProfileTab />}{tab === 'appearance' && <AppearanceTab />}{tab === 'location' && <LocationCard />}{tab === 'availability' && <AvailabilityCard />}{tab === 'payments' && <PaymentOnboardingTab />}{tab === 'security' && <SecurityTab />}{tab === 'documents' && (isAdmin ? <AdminDocuments /> : docOwner && <DocumentsPanel ownerType={docOwner.ownerType} ownerId={docOwner.ownerId} />)}{tab === 'users' && <UsersTab />}{tab === 'orgs' && <OrganizationsTab />}{tab === 'knowledge' && <KnowledgeTab />}{tab === 'system' && <SystemTab />}
    </Layout>
  )
}
