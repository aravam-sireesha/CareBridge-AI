import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import AdminProfileCard, { AdminProfileAvatar } from '../components/AdminProfileCard.jsx'
import AdminProfilePhotoField, { profilePhotoPayload } from '../components/AdminProfilePhotoField.jsx'
import { LevelPill, Reasons, ScoreBar } from '../components/AdminParts.jsx'
import { Button, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, Skeleton, StatCard, StatSkeleton, formatDate } from '../components/ui.jsx'
import { IconDonations, IconPlus, IconSearch } from '../components/icons.jsx'

const PAGE_SIZE = 9
const money = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })

function DonorForm({ open, donor, orgs, onClose, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState({})
  const [photo, setPhoto] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm({
      name: donor?.name || '', contact: donor?.contact || '', email: donor?.email || '',
      location: donor?.location || '', preferences: donor?.preferences || '',
      description: donor?.description || '', organization_id: donor?.organization_id ? String(donor.organization_id) : '',
    })
    setPhoto(null)
    setRemovePhoto(false)
  }, [open, donor])

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    const body = {
      name: form.name.trim(), contact: form.contact.trim() || null, email: form.email.trim() || null,
      location: form.location.trim() || null, preferences: form.preferences.trim() || null,
      description: form.description.trim() || null,
    }
    let saved
    try {
      saved = donor
        ? await api.adminUpdateDonor(donor.id, { ...body, ...(form.organization_id ? { organization_id: Number(form.organization_id) } : { clear_organization: true }) })
        : await api.adminCreateDonor({ ...body, organization_id: form.organization_id ? Number(form.organization_id) : null })
    } catch (error) {
      toast.error(error.message)
      setSaving(false)
      return
    }
    try {
      const id = donor?.id ?? saved.id
      if (photo) await api.adminUploadProfilePhoto('donors', id, await profilePhotoPayload(photo))
      else if (removePhoto && donor?.profile_photo_url) await api.adminRemoveProfilePhoto('donors', id)
    } catch (error) {
      toast.error(`Donor saved, but the photo was not updated: ${error.message}`)
      onSaved()
      onClose()
      setSaving(false)
      return
    }
    toast.success(donor ? 'Donor updated.' : 'Donor added.')
    onSaved()
    onClose()
    setSaving(false)
  }

  return (
    <Modal open={open} onClose={onClose} title={donor ? 'Edit donor' : 'Add donor'} subtitle="Update donor details and donation interests.">
      <form onSubmit={submit} className="space-y-4">
        <AdminProfilePhotoField name={form.name} currentPhotoUrl={donor?.profile_photo_url} file={photo} onFileChange={setPhoto} removePhoto={removePhoto} onRemoveChange={setRemovePhoto} />
        <Field label="Full name"><input className="field" required maxLength={200} value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone number"><input className="field" maxLength={200} value={form.contact || ''} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
          <Field label="Email"><input className="field" type="email" maxLength={320} value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        </div>
        <Field label="Location"><input className="field" maxLength={200} value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
        <Field label="Donation interests" hint="Comma separated, e.g. education, food, medicine"><input className="field" maxLength={1000} value={form.preferences || ''} onChange={(e) => setForm({ ...form, preferences: e.target.value })} /></Field>
        <Field label="Short description"><textarea className="field min-h-20" maxLength={1000} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Linked organization" hint="Optional. Linked organizations can see this donor by name.">
          <select className="field" value={form.organization_id || ''} onChange={(e) => setForm({ ...form, organization_id: e.target.value })}>
            <option value="">None (platform donor)</option>{orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving} disabled={!form.name?.trim()}>{donor ? 'Save changes' : 'Add donor'}</Button></div>
      </form>
    </Modal>
  )
}

function DonorDetail({ id, onClose }) {
  const [state, setState] = useState({ loading: true, error: '', data: null })
  useEffect(() => {
    if (!id) return undefined
    let active = true
    setState({ loading: true, error: '', data: null })
    api.adminDonor(id).then((data) => active && setState({ loading: false, error: '', data })).catch((error) => active && setState({ loading: false, error: error.message, data: null }))
    return () => { active = false }
  }, [id])
  const donor = state.data
  return (
    <Modal open={!!id} onClose={onClose} wide title={donor?.name || 'Donor profile'} subtitle={donor ? `${donor.organization_name || 'Platform donor'}${donor.account_email ? ` · account ${donor.account_email}` : ''}` : ''}>
      {state.loading && <div className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-36 w-full" /></div>}
      {state.error && <ErrorState message={state.error} />}
      {donor && (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <AdminProfileAvatar name={donor.name} photoUrl={donor.profile_photo_url} />
            <div><h3 className="font-display text-lg font-semibold text-ink">{donor.name}</h3><p className="text-sm text-ink-muted">{donor.location || 'Location not added'}</p></div>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">{[['Gifts', donor.gifts], ['Total given', money(donor.total_given)], ['Last gift', donor.last_gift ? formatDate(donor.last_gift) : '–']].map(([label, value]) => <div key={label} className="rounded-xl bg-emerald-50/70 p-3"><p className="font-display text-lg font-bold text-emerald-700">{value}</p><p className="text-xs text-ink-muted">{label}</p></div>)}</div>
          <div className="rounded-xl border border-stone-200 p-4 text-sm text-stone-600">
            <p><strong className="text-ink">Phone:</strong> {donor.contact || 'Not provided'}{donor.email ? ` · ${donor.email}` : ''}</p>
            <p className="mt-1"><strong className="text-ink">Donation interests:</strong> {donor.preferences || 'Not recorded'}</p>
            {donor.description && <p className="mt-2">{donor.description}</p>}
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-ink-muted/80">Open needs that suit this donor</p>
            {(donor.recommended_needs || []).length === 0 ? <p className="text-sm text-ink-muted">No open need matches this donor&apos;s interests yet.</p> : (
              <div className="space-y-2.5">{donor.recommended_needs.map((need) => (
                <div key={need.need_id} className="card p-3.5">
                  <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold text-ink">{need.category}</p><p className="text-xs text-ink-muted">{need.organization_name} · qty {need.quantity ?? '–'}</p></div><LevelPill level={need.urgency} /></div>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2"><ScoreBar label="Donor fit" value={need.fit_score} /><ScoreBar label="Priority" value={need.priority_score} tone="rose" /></div>
                  <Reasons items={need.reasons.slice(0, 3)} />
                </div>))}</div>)}
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-ink-muted/80">Previous contributions</p>
            {donor.donations.length === 0 ? <p className="text-sm text-ink-muted">No donations recorded.</p> : (
              <ul className="divide-y divide-line rounded-xl border border-line">{donor.donations.map((gift) => <li key={gift.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"><span className="min-w-0"><span className="font-semibold text-ink">{gift.need_category || 'General gift'}</span><span className="text-xs text-ink-muted"> · {gift.organization_name || '–'}{gift.description ? ` · ${gift.description}` : ''}</span></span><span className="shrink-0 text-right text-xs text-ink-muted"><strong className="text-ink">{gift.amount ? money(gift.amount) : 'In kind'}</strong><br />{formatDate(gift.timestamp)}</span></li>)}</ul>)}
          </div>
        </div>
      )}
    </Modal>
  )
}

function ProfileGridSkeleton() {
  return <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="card h-[23rem] p-5"><Skeleton className="h-16 w-16 rounded-full" /><Skeleton className="mt-5 h-5 w-2/3" /><Skeleton className="mt-3 h-3 w-full" /><Skeleton className="mt-3 h-3 w-4/5" /><Skeleton className="mt-8 h-10 w-full" /></div>)}</div>
}

export default function AdminDonors() {
  const toast = useToast()
  const [organization, setOrganization] = useState('')
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  const [interest, setInterest] = useState('')
  const [page, setPage] = useState(1)
  const [favorites, setFavorites] = useState([])
  const donors = useAsync(() => api.adminDonors(), [])
  const organizations = useAsync(() => api.adminOrganizations(), [])
  const [editing, setEditing] = useState(undefined)
  const [viewing, setViewing] = useState(null)
  const source = donors.data || []
  const locations = useMemo(() => [...new Set(source.map((donor) => donor.location).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [source])
  const interests = useMemo(() => [...new Set(source.flatMap((donor) => (donor.preferences || '').split(/[,;|]/).map((value) => value.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b)), [source])

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase()
    return source.filter((donor) => (!organization || String(donor.organization_id || '') === organization)
      && (!query || [donor.name, donor.contact, donor.email, donor.preferences, donor.location, donor.description, donor.organization_name].some((value) => (value || '').toLowerCase().includes(query)))
      && (!location || donor.location === location)
      && (!interest || (donor.preferences || '').toLowerCase().includes(interest.toLowerCase())))
  }, [source, search, organization, location, interest])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const visibleRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  useEffect(() => setPage(1), [search, organization, location, interest])
  useEffect(() => setPage((current) => Math.min(current, pages)), [pages])

  const remove = async (donor) => {
    if (!window.confirm(`Delete donor "${donor.name}"? This cannot be undone.`)) return
    try {
      await api.adminDeleteDonor(donor.id)
      toast.success('Donor deleted.')
      donors.reload({ silent: true })
    } catch (error) { toast.error(error.message) }
  }
  const toggleFavorite = (id) => setFavorites((current) => current.includes(id) ? current.filter((favorite) => favorite !== id) : [...current, id])
  const clearFilters = () => { setSearch(''); setOrganization(''); setLocation(''); setInterest('') }
  const hasFilters = Boolean(search || organization || location || interest)

  return (
    <Layout title="Donors">
      <PageHeader icon={IconDonations} title="Donors" subtitle="Meet the people supporting children's needs and building brighter futures."
        actions={<Button onClick={() => setEditing(null)}><IconPlus className="h-4 w-4" />Add donor</Button>} />
      {donors.loading ? <StatSkeleton count={1} /> : <div className="max-w-xs"><StatCard label="Total donors" value={donors.data?.length ?? 0} hint="Across all organizations" icon={IconDonations} tone="green" /></div>}
      <div className="card my-5 grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_auto] xl:items-end">
        <Field label="Search donors"><div className="relative"><IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-10" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, location, interests, contact" aria-label="Search donors" /></div></Field>
        <Field label="Location"><select className="field" value={location} onChange={(event) => setLocation(event.target.value)}><option value="">All locations</option>{locations.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Donation interests"><select className="field" value={interest} onChange={(event) => setInterest(event.target.value)}><option value="">All interests</option>{interests.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Organization"><select className="field" value={organization} onChange={(event) => setOrganization(event.target.value)}><option value="">All organizations</option>{(organizations.data || []).map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></Field>
        <Button type="button" variant="ghost" onClick={clearFilters} disabled={!hasFilters}>Clear filters</Button>
      </div>
      {donors.error ? <ErrorState message={donors.error} onRetry={donors.reload} /> : donors.loading ? <ProfileGridSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={IconDonations} title="No donors found" text={donors.data?.length ? 'Try another search or clear the filters.' : 'Donors added through administration will appear here.'}
          action={donors.data?.length ? <Button variant="ghost" onClick={clearFilters}>Clear filters</Button> : <Button onClick={() => setEditing(null)}><IconPlus className="h-4 w-4" />Add donor</Button>} />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{visibleRows.map((donor) => (
            <AdminProfileCard key={donor.id} type="donor" profile={donor} favorite={favorites.includes(donor.id)} onFavorite={toggleFavorite}
              onView={() => setViewing(donor.id)} onEdit={() => setEditing(donor)} onDelete={() => remove(donor)} />
          ))}</div>
          <Pagination page={page} pages={pages} total={rows.length} label="donors" onPage={setPage} />
        </>
      )}
      <DonorForm open={editing !== undefined} donor={editing || null} orgs={organizations.data || []} onClose={() => setEditing(undefined)} onSaved={() => donors.reload({ silent: true })} />
      <DonorDetail id={viewing} onClose={() => setViewing(null)} />
    </Layout>
  )
}
