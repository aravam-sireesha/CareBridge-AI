import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import AdminProfileCard, { AdminProfileAvatar } from '../components/AdminProfileCard.jsx'
import AdminProfilePhotoField, { profilePhotoPayload } from '../components/AdminProfilePhotoField.jsx'
import { LevelPill, Reasons, ScoreBar } from '../components/AdminParts.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { Button, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, Skeleton, StatCard, StatSkeleton, formatDate } from '../components/ui.jsx'
import { IconPeople, IconPlus, IconSearch } from '../components/icons.jsx'

const PAGE_SIZE = 9
const BLANK = { name: '', contact: '', email: '', skills: '', availability: '', interests: '', location: '', description: '', organization_id: '' }
const uniqueTerms = (values) => [...new Set(values.flatMap((value) => (value || '').split(/[,;|]/).map((item) => item.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b))

function VolunteerForm({ open, volunteer, orgs, onClose, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState(BLANK)
  const [photo, setPhoto] = useState(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm(volunteer ? {
      ...BLANK, name: volunteer.name || '', contact: volunteer.contact || '', email: volunteer.email || '',
      skills: volunteer.skills || '', availability: volunteer.availability || '', interests: volunteer.interests || '',
      location: volunteer.location || '', description: volunteer.description || '',
      organization_id: volunteer.organization_id ? String(volunteer.organization_id) : '',
    } : BLANK)
    setPhoto(null)
    setRemovePhoto(false)
  }, [open, volunteer])

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    const body = {
      name: form.name.trim(), contact: form.contact.trim() || null, email: form.email.trim() || null,
      skills: form.skills.trim() || null, availability: form.availability.trim() || null,
      interests: form.interests.trim() || null, location: form.location.trim() || null,
      description: form.description.trim() || null,
    }
    let saved
    try {
      saved = volunteer
        ? await api.adminUpdateVolunteer(volunteer.id, { ...body, ...(form.organization_id ? { organization_id: Number(form.organization_id) } : { clear_organization: true }) })
        : await api.adminCreateVolunteer({ ...body, organization_id: form.organization_id ? Number(form.organization_id) : null })
    } catch (error) {
      toast.error(error.message)
      setSaving(false)
      return
    }
    try {
      const id = volunteer?.id ?? saved.id
      if (photo) await api.adminUploadProfilePhoto('volunteers', id, await profilePhotoPayload(photo))
      else if (removePhoto && volunteer?.profile_photo_url) await api.adminRemoveProfilePhoto('volunteers', id)
    } catch (error) {
      toast.error(`Volunteer saved, but the photo was not updated: ${error.message}`)
      onSaved()
      onClose()
      setSaving(false)
      return
    }
    toast.success(volunteer ? 'Volunteer updated.' : 'Volunteer added.')
    onSaved()
    onClose()
    setSaving(false)
  }

  return (
    <Modal open={open} onClose={onClose} title={volunteer ? 'Edit volunteer' : 'Add volunteer'} subtitle="Add the skills and availability this volunteer can offer.">
      <form onSubmit={submit} className="space-y-4">
        <AdminProfilePhotoField name={form.name} currentPhotoUrl={volunteer?.profile_photo_url} file={photo} onFileChange={setPhoto} removePhoto={removePhoto} onRemoveChange={setRemovePhoto} />
        <Field label="Full name"><input className="field" required maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone number"><input className="field" maxLength={200} value={form.contact || ''} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field>
          <Field label="Email"><input className="field" type="email" maxLength={320} value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        </div>
        <Field label="Location"><input className="field" maxLength={200} value={form.location || ''} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
        <Field label="Skills" hint="Comma separated, e.g. teaching, cooking, first aid"><input className="field" maxLength={2000} value={form.skills || ''} onChange={(e) => setForm({ ...form, skills: e.target.value })} /></Field>
        <Field label="Availability" hint="For example weekends, evenings, full time"><input className="field" maxLength={200} value={form.availability || ''} onChange={(e) => setForm({ ...form, availability: e.target.value })} /></Field>
        <Field label="Areas of interest" hint="Comma separated, e.g. education, health, mentoring"><input className="field" maxLength={1000} value={form.interests || ''} onChange={(e) => setForm({ ...form, interests: e.target.value })} /></Field>
        <Field label="Short description"><textarea className="field min-h-20" maxLength={1000} value={form.description || ''} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Organization" hint="Optional. Volunteers already in an organization are suggested for its needs first.">
          <select className="field" value={form.organization_id} onChange={(e) => setForm({ ...form, organization_id: e.target.value })}>
            <option value="">None (platform volunteer)</option>{orgs.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
          </select>
        </Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={saving} disabled={!form.name.trim()}>{volunteer ? 'Save changes' : 'Add volunteer'}</Button></div>
      </form>
    </Modal>
  )
}

function VolunteerDetail({ id, onClose }) {
  const [state, setState] = useState({ loading: true, error: '', data: null })
  useEffect(() => {
    if (!id) return undefined
    let active = true
    setState({ loading: true, error: '', data: null })
    api.adminVolunteer(id).then((data) => active && setState({ loading: false, error: '', data })).catch((error) => active && setState({ loading: false, error: error.message, data: null }))
    return () => { active = false }
  }, [id])
  const volunteer = state.data
  return (
    <Modal open={!!id} onClose={onClose} wide title={volunteer?.name || 'Volunteer profile'} subtitle={volunteer ? `${volunteer.organization_name || 'Platform volunteer'}${volunteer.account_email ? ` · account ${volunteer.account_email}` : ''}` : ''}>
      {state.loading && <div className="space-y-3"><Skeleton className="h-16 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-36 w-full" /></div>}
      {state.error && <ErrorState message={state.error} />}
      {volunteer && (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <AdminProfileAvatar name={volunteer.name} photoUrl={volunteer.profile_photo_url} />
            <div><h3 className="font-display text-lg font-semibold text-ink">{volunteer.name}</h3><p className="text-sm text-ink-muted">{volunteer.location || 'Location not added'}</p></div>
          </div>
          <div className="rounded-xl border border-stone-200 p-4 text-sm text-stone-600">
            <p><strong className="text-ink">Phone:</strong> {volunteer.contact || 'Not provided'}{volunteer.email ? ` · ${volunteer.email}` : ''}</p>
            <p className="mt-1"><strong className="text-ink">Skills:</strong> {volunteer.skills || 'Not recorded'}</p>
            <p className="mt-1"><strong className="text-ink">Areas of interest:</strong> {volunteer.interests || 'Not recorded'}</p>
            <p className="mt-1"><strong className="text-ink">Availability:</strong> {volunteer.availability || 'Not stated'}</p>
            {volunteer.description && <p className="mt-2">{volunteer.description}</p>}
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-ink-muted/80">Open needs that suit this volunteer</p>
            {(volunteer.recommended_needs || []).length === 0 ? <p className="text-sm text-ink-muted">No open need matches this volunteer&apos;s skills yet.</p> : (
              <div className="space-y-2.5">{volunteer.recommended_needs.map((need) => (
                <div key={need.need_id} className="card p-3.5">
                  <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold text-ink">{need.category}</p><p className="text-xs text-ink-muted">{need.organization_name} · qty {need.quantity ?? '–'}</p></div><LevelPill level={need.urgency} /></div>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2"><ScoreBar label="Volunteer fit" value={need.fit_score} /><ScoreBar label="Priority" value={need.priority_score} tone="rose" /></div>
                  <Reasons items={need.reasons.slice(0, 3)} />
                </div>))}</div>)}
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-ink-muted/80">Volunteering and match history</p>
            {volunteer.matches_history.length === 0 ? <p className="text-sm text-ink-muted">No volunteering matches recorded.</p> : (
              <ul className="divide-y divide-line rounded-xl border border-line">{volunteer.matches_history.map((match) => <li key={match.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"><span className="font-semibold text-ink">{match.need_category || 'Need'}</span><span className="flex items-center gap-2 text-xs text-ink-muted"><StatusBadge status={match.status} />{formatDate(match.created_at)}</span></li>)}</ul>)}
          </div>
        </div>
      )}
    </Modal>
  )
}

function ProfileGridSkeleton() {
  return <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="card h-[23rem] p-5"><Skeleton className="h-16 w-16 rounded-full" /><Skeleton className="mt-5 h-5 w-2/3" /><Skeleton className="mt-3 h-3 w-full" /><Skeleton className="mt-3 h-3 w-4/5" /><Skeleton className="mt-8 h-10 w-full" /></div>)}</div>
}

export default function AdminVolunteers() {
  const toast = useToast()
  const [organization, setOrganization] = useState('')
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  const [skill, setSkill] = useState('')
  const [availability, setAvailability] = useState('')
  const [interest, setInterest] = useState('')
  const [page, setPage] = useState(1)
  const [favorites, setFavorites] = useState([])
  const list = useAsync(() => api.adminVolunteers(), [])
  const organizations = useAsync(() => api.adminOrganizations(), [])
  const [editing, setEditing] = useState(undefined)
  const [viewing, setViewing] = useState(null)
  const source = list.data || []
  const locations = useMemo(() => [...new Set(source.map((v) => v.location).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [source])
  const skills = useMemo(() => uniqueTerms(source.map((v) => v.skills)), [source])
  const availabilities = useMemo(() => [...new Set(source.map((v) => v.availability).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [source])
  const interests = useMemo(() => uniqueTerms(source.map((v) => v.interests)), [source])
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase()
    return source.filter((volunteer) => {
      const matchesSearch = !query || [volunteer.name, volunteer.contact, volunteer.email, volunteer.skills, volunteer.availability, volunteer.interests, volunteer.location, volunteer.description, volunteer.organization_name].some((value) => (value || '').toLowerCase().includes(query))
      return (!organization || String(volunteer.organization_id || '') === organization)
        && matchesSearch
        && (!location || volunteer.location === location)
        && (!skill || (volunteer.skills || '').toLowerCase().includes(skill.toLowerCase()))
        && (!availability || volunteer.availability === availability)
        && (!interest || (volunteer.interests || '').toLowerCase().includes(interest.toLowerCase()))
    })
  }, [source, search, organization, location, skill, availability, interest])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const visibleRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  useEffect(() => setPage(1), [search, organization, location, skill, availability, interest])
  useEffect(() => setPage((current) => Math.min(current, pages)), [pages])

  const remove = async (volunteer) => {
    if (!window.confirm(`Delete volunteer "${volunteer.name}"? This cannot be undone.`)) return
    try {
      await api.adminDeleteVolunteer(volunteer.id)
      toast.success('Volunteer deleted.')
      list.reload({ silent: true })
    } catch (error) { toast.error(error.message) }
  }
  const toggleFavorite = (id) => setFavorites((current) => current.includes(id) ? current.filter((favorite) => favorite !== id) : [...current, id])
  const clearFilters = () => {
    setSearch(''); setOrganization(''); setLocation(''); setSkill(''); setAvailability(''); setInterest('')
  }
  const hasFilters = Boolean(search || organization || location || skill || availability || interest)

  return (
    <Layout title="Volunteers">
      <PageHeader icon={IconPeople} title="Volunteers" subtitle="Meet the people dedicating their time and skills to helping children."
        actions={<Button onClick={() => setEditing(null)}><IconPlus className="h-4 w-4" />Add volunteer</Button>} />
      {list.loading ? <StatSkeleton count={1} /> : <div className="max-w-xs"><StatCard label="Total volunteers" value={source.length} hint="Across all organizations" icon={IconPeople} tone="violet" /></div>}
      <div className="card my-5 grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[1.3fr_1fr_1fr_1fr_1fr_1fr_auto] xl:items-end">
        <Field label="Search volunteers"><div className="relative"><IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-10" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, location, skill, availability" aria-label="Search volunteers" /></div></Field>
        <Field label="Location"><select className="field" value={location} onChange={(event) => setLocation(event.target.value)}><option value="">All locations</option>{locations.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Skills"><select className="field" value={skill} onChange={(event) => setSkill(event.target.value)}><option value="">All skills</option>{skills.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Availability"><select className="field" value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="">Any availability</option>{availabilities.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Areas of interest"><select className="field" value={interest} onChange={(event) => setInterest(event.target.value)}><option value="">All interests</option>{interests.map((value) => <option key={value}>{value}</option>)}</select></Field>
        <Field label="Organization"><select className="field" value={organization} onChange={(event) => setOrganization(event.target.value)}><option value="">All organizations</option>{(organizations.data || []).map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></Field>
        <Button type="button" variant="ghost" onClick={clearFilters} disabled={!hasFilters}>Clear filters</Button>
      </div>
      {list.error ? <ErrorState message={list.error} onRetry={list.reload} /> : list.loading ? <ProfileGridSkeleton /> : rows.length === 0 ? (
        <EmptyState icon={IconPeople} title="No volunteers found" text={source.length ? 'Try another search or clear the filters.' : 'Volunteers added through administration will appear here.'}
          action={source.length ? <Button variant="ghost" onClick={clearFilters}>Clear filters</Button> : <Button onClick={() => setEditing(null)}><IconPlus className="h-4 w-4" />Add volunteer</Button>} />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{visibleRows.map((volunteer) => (
            <AdminProfileCard key={volunteer.id} type="volunteer" profile={volunteer} favorite={favorites.includes(volunteer.id)} onFavorite={toggleFavorite}
              onView={() => setViewing(volunteer.id)} onEdit={() => setEditing(volunteer)} onDelete={() => remove(volunteer)} />
          ))}</div>
          <Pagination page={page} pages={pages} total={rows.length} label="volunteers" onPage={setPage} />
        </>
      )}
      <VolunteerForm open={editing !== undefined} volunteer={editing || null} orgs={organizations.data || []} onClose={() => setEditing(undefined)} onSaved={() => list.reload({ silent: true })} />
      <VolunteerDetail id={viewing} onClose={() => setViewing(null)} />
    </Layout>
  )
}
