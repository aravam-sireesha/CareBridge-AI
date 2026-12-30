import React, { useState } from 'react'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import { Button, EmptyState, ErrorState, Field, Modal, PageHeader, TableSkeleton, Tabs } from '../components/ui.jsx'
import '../cb.css'
import { IconDonations, IconPeople, IconPlus } from '../components/icons.jsx'

export default function People() {
  const { user } = useAuth()
  const toast = useToast()
  const canAdd = user.role === 'admin' || user.role === 'organization'
  const [tab, setTab] = useState('donors')
  const donors = useAsync(() => api.listDonors(), [])
  const volunteers = useAsync(() => api.listVolunteers(), [])
  const [q, setQ] = useState('')
  const [place, setPlace] = useState('')
  const [view, setView] = useState(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [f, setF] = useState({ name: '', contact: '', location: '', preferences: '', skills: '', availability: '' })
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))
  const current = tab === 'donors' ? donors : volunteers
  const places = [...new Set((current.data || []).map((r) => r.location).filter(Boolean))].sort()
  const shown = (current.data || []).filter((r) => (!place || r.location === place) && [r.name, r.location, r.contact, r.preferences, r.skills].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  const role = tab === 'donors' ? 'Donor' : 'Volunteer'
  const tone = tab === 'donors' ? '' : 'lav'
  const initials = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  const add = (t) => { setTab(t); setOpen(true) }

  const submit = async (e) => {
    e.preventDefault(); setSaving(true)
    try {
      const base = { name: f.name.trim(), contact: f.contact || null, location: f.location || null }
      if (tab === 'donors') { await api.createDonor({ ...base, preferences: f.preferences || null }) }
      else { await api.createVolunteer({ ...base, skills: f.skills || null, availability: f.availability || null }) }
      toast.success(`${tab === 'donors' ? 'Donor' : 'Volunteer'} saved to the database.`)
      setOpen(false); setF({ name: '', contact: '', location: '', preferences: '', skills: '', availability: '' })
      current.reload({ silent: true })
    } catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }

  return (
    <Layout title="Donors & volunteers">
      <PageHeader icon={IconPeople} tone="rose" title="Donors & volunteers" subtitle="See who can be matched against open needs."
        actions={canAdd && <div className="flex flex-wrap gap-2">{['donors', 'volunteers'].map((t) => <Button key={t} variant="ghost" className="bg-white/95" onClick={() => add(t)}><IconPlus className="h-4 w-4" /> Add {t.slice(0, -1)}</Button>)}</div>} />
      <div className="cbg">{[['Total donors', donors, 'donors', ''], ['Total volunteers', volunteers, 'volunteers', 'lav']].map(([label, d, key, c]) => (
        <button key={key} type="button" className="cbc text-left" onClick={() => { setTab(key); setPlace('') }} aria-pressed={tab === key}><span className={`cbb ${c}`}>{label}</span><p className="mt-2 text-3xl font-bold">{d.data ? d.data.length : '–'}</p></button>))}</div>
      <div className="my-5 flex flex-wrap items-center gap-3">
        <Tabs tabs={[{ key: 'donors', label: 'Donors', icon: IconDonations }, { key: 'volunteers', label: 'Volunteers', icon: IconPeople }]} value={tab} onChange={(t) => { setTab(t); setPlace('') }} />
        <input className="field sm:max-w-xs" type="search" aria-label="Search people" placeholder="Search name, location, skill…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field sm:max-w-[200px]" aria-label="Filter by location" value={place} onChange={(e) => setPlace(e.target.value)}><option value="">All locations</option>{places.map((l) => <option key={l}>{l}</option>)}</select>
      </div>

      {current.error ? <ErrorState message={current.error} onRetry={current.reload} /> : current.loading ? <TableSkeleton rows={4} cols={3} /> : !shown.length ? (
        <EmptyState icon={IconPeople} title={current.data?.length ? 'No matches' : `No ${tab} yet`} text={current.data?.length ? 'Try another search or location.' : canAdd ? 'Add one to include them in matching suggestions.' : undefined} />
      ) : (
        <ul className="cbg three">{shown.map((r) => (
          <li key={`${tab}-${r.id}`} className="cbc">
            <details className="cbm"><summary aria-label={`Actions for ${r.name}`}>⋯</summary><div>
              <button type="button" onClick={(e) => { e.currentTarget.closest('details').open = false; setView(r) }}>View profile</button>
              {r.contact && <><a href={`tel:${r.contact}`}>Call</a><button type="button" onClick={(e) => { e.currentTarget.closest('details').open = false; navigator.clipboard.writeText(r.contact).then(() => toast.success('Number copied.'), () => toast.error('Could not copy the number.')) }}>Copy number</button></>}
            </div></details>
            <div className="flex gap-4 pr-6"><span className={`cbav ${tone}`} aria-hidden="true">{initials(r.name)}</span>
              <div className="min-w-0 break-words text-sm"><h3 className="text-lg font-bold">{r.name}</h3><span className={`cbb ${tone}`}>{role}</span><p className="mt-2">📍 {r.location || 'Location not added'}</p><p>📞 {r.contact || 'No contact number'}</p></div></div>
            <p className="my-4 line-clamp-2 min-h-[40px] text-sm">{r.preferences || r.skills || 'No details added yet.'}</p>
            <button type="button" className="cbbtn" onClick={() => setView(r)}>View profile</button>
          </li>))}</ul>
      )}

      <Modal open={Boolean(view)} onClose={() => setView(null)} title={view?.name || ''} subtitle={role}>
        <dl className="space-y-3 text-sm">{[['Location', 'location'], ['Contact', 'contact'], ['Supports', 'preferences'], ['Skills', 'skills'], ['Availability', 'availability']].filter(([, k]) => view?.[k]).map(([l, k]) => <div key={k}><dt className="text-ink-muted">{l}</dt><dd className="font-semibold text-ink">{view[k]}</dd></div>)}</dl>
      </Modal>

      <Modal open={open} onClose={() => setOpen(false)} title={`Add a ${tab === 'donors' ? 'donor' : 'volunteer'}`} subtitle="Saved to PostgreSQL.">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Name"><input className="field" required value={f.name} onChange={set('name')} /></Field>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Contact"><input className="field" value={f.contact} onChange={set('contact')} /></Field><Field label="Location"><input className="field" value={f.location} onChange={set('location')} /></Field></div>
          {tab === 'donors' ? <Field label="Supports (matched against need categories)"><input className="field" value={f.preferences} onChange={set('preferences')} placeholder="education, food" /></Field> : <>
            <Field label="Skills"><input className="field" value={f.skills} onChange={set('skills')} placeholder="tutoring, first aid" /></Field>
            <Field label="Availability"><input className="field" value={f.availability} onChange={set('availability')} placeholder="weekends" /></Field></>}
          <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={saving}>Save</Button></div>
        </form>
      </Modal>
    </Layout>
  )
}
