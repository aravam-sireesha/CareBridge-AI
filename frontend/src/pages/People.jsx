import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import { Button, EmptyState, ErrorState, Field, Modal, PageHeader, Pill, Skeleton, StatCard, StatSkeleton, formatDate } from '../components/ui.jsx'
import { IconCalendar, IconChevronLeft, IconChevronRight, IconHand, IconMail, IconPeople, IconPhone, IconPin, IconPlus, IconSearch } from '../components/icons.jsx'

const PAGE_SIZE = 9
const EMPTY_FORM = { name: '', contact: '', location: '', preferences: '', skills: '', interests: '', availability: '' }
const EMPTY_DONOR_FILTERS = { location: '', interest: '' }
const EMPTY_VOLUNTEER_FILTERS = { location: '', skill: '', interest: '', availability: '' }

const terms = (value) => String(value || '').split(/[,;|]/).map((item) => item.trim()).filter(Boolean)
const options = (values) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))
const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
const money = (value) => Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })
const includesTerm = (value, selected) => !selected || terms(value).some((item) => item.toLowerCase() === selected.toLowerCase())
const contactHref = (value) => value?.includes('@') ? `mailto:${value}` : `tel:${value}`

function HeartIcon({ filled = false }) {
  return (
    <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="h-4 w-4">
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
    </svg>
  )
}

function MoreIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="h-4 w-4">
      <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
    </svg>
  )
}

function HandshakeIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="m8.5 11.5 2.2 2.2a1.9 1.9 0 0 0 2.7 0l2.4-2.4" />
      <path d="m3.5 8.7 3-3 4 1.2 2.1-1a2.5 2.5 0 0 1 2.1 0l2.8 1.2 3 3-3.1 3.2-2.1-1.1-2.2 2.2a3 3 0 0 1-4.2 0l-2.2-2.2-2.1 1.1-3.1-3.2Z" />
      <path d="m5.5 12.3 2.2 2.2m10.8-2.2-2.2 2.2" />
    </svg>
  )
}

function PersonAvatar({ name, kind, large = false }) {
  const donor = kind === 'donor'
  return (
    <span className={`grid shrink-0 place-items-center rounded-full font-display font-semibold ${large ? 'h-[72px] w-[72px] text-2xl' : 'h-14 w-14 text-lg'} ${donor ? 'bg-emerald-50 text-emerald-700' : 'bg-violet-50 text-violet-700'}`}>
      {initials(name)}
    </span>
  )
}

function ProfileCard({ person, kind, favorite, onToggleFavorite, onView, onCopyContact }) {
  const donor = kind === 'donor'
  const tags = donor ? [] : terms(person.skills).slice(0, 3)
  const interests = terms(donor ? person.preferences : person.interests).slice(0, 2)
  const description = donor ? person.preferences : (person.interests || person.skills)

  return (
    <article className="cbc flex min-h-[322px] flex-col !rounded-2xl !p-5 shadow-[0_4px_18px_rgba(15,65,45,0.07)] transition-shadow hover:shadow-[0_12px_30px_rgba(15,65,45,0.12)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <PersonAvatar name={person.name} kind={kind} />
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-semibold text-ink" title={person.name}>{person.name}</h2>
            <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${donor ? 'bg-emerald-50 text-emerald-700' : 'bg-violet-50 text-violet-700'}`}>
              {donor ? <HandshakeIcon /> : <IconPeople className="h-3.5 w-3.5" />}
              {donor ? 'Donor' : 'Volunteer'}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => onToggleFavorite(`${kind}:${person.id}`)} aria-label={`${favorite ? 'Remove' : 'Add'} ${person.name} ${favorite ? 'from' : 'to'} favourites`} aria-pressed={favorite}
            className={`grid h-9 w-9 place-items-center rounded-full transition ${favorite ? 'bg-rose-50 text-rose-600' : 'text-ink-muted hover:bg-rose-50 hover:text-rose-600'}`}>
            <HeartIcon filled={favorite} />
          </button>
          <details className="cbm !static">
            <summary aria-label={`More actions for ${person.name}`} className="grid h-9 w-9 place-items-center rounded-full text-ink-muted hover:bg-bg"><MoreIcon /></summary>
            <div className="z-20">
              <button type="button" onClick={(event) => { event.currentTarget.closest('details').open = false; onView() }}>View profile</button>
              {person.contact && (
                <>
                  <a href={contactHref(person.contact)}>{person.contact.includes('@') ? 'Email' : 'Call'}</a>
                  <button type="button" onClick={(event) => { event.currentTarget.closest('details').open = false; onCopyContact(person.contact) }}>Copy contact</button>
                </>
              )}
            </div>
          </details>
        </div>
      </div>

      <div className="mt-4 space-y-2 border-y border-line py-3 text-sm text-ink-muted">
        <p className="flex min-w-0 items-center gap-2"><IconPin className={`h-4 w-4 shrink-0 ${donor ? 'text-emerald-700' : 'text-violet-700'}`} /><span className="truncate">{person.location || 'Location not added'}</span></p>
        <p className="flex min-w-0 items-center gap-2">
          {person.contact?.includes('@') ? <IconMail className="h-4 w-4 shrink-0" /> : <IconPhone className="h-4 w-4 shrink-0" />}
          <span className="truncate">{person.contact || 'Contact not provided'}</span>
        </p>
      </div>

      <div className="mt-3 min-h-[76px] flex-1">
        {!donor && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {tags.map((skill) => <Pill key={`skill-${skill}`} tone="violet" className="!px-2 !py-0.5 !text-[11px]">{skill}</Pill>)}
            {interests.map((interest) => <Pill key={`interest-${interest}`} tone="green" className="!px-2 !py-0.5 !text-[11px]">{interest}</Pill>)}
          </div>
        )}
        <p className="line-clamp-2 text-sm leading-5 text-ink-muted">{description || 'No profile details have been added yet.'}</p>
      </div>

      {!donor && (
        <div className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted">
          <IconCalendar className="h-3.5 w-3.5 text-violet-700" />
          <span>{person.availability || 'Availability not stated'}</span>
        </div>
      )}
      {donor && interests.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {interests.map((interest) => <Pill key={interest} tone="green" className="!px-2 !py-0.5 !text-[11px]">{interest}</Pill>)}
        </div>
      )}
      <Button variant="soft" className={`mt-auto w-full justify-center ${donor ? '!border-emerald-200 !text-emerald-800 hover:!bg-emerald-50' : '!border-violet-200 !text-violet-800 hover:!bg-violet-50'}`} onClick={onView} aria-label={`View ${person.name} profile`}>
        View Profile
      </Button>
    </article>
  )
}

function ProfileCardSkeleton() {
  return (
    <div className="card min-h-[322px] rounded-2xl p-5">
      <div className="flex items-center gap-3"><Skeleton className="h-14 w-14 rounded-full" /><div className="flex-1"><Skeleton className="h-4 w-2/3" /><Skeleton className="mt-2 h-5 w-20 rounded-full" /></div></div>
      <Skeleton className="mt-5 h-12 w-full" />
      <Skeleton className="mt-4 h-10 w-full" />
      <Skeleton className="mt-5 h-10 w-full rounded-full" />
    </div>
  )
}

function PeopleFilters({ kind, records, search, onSearch, filters, onFilter, onClear, hasFilters }) {
  const donor = kind === 'donors'
  const locations = options(records.map((person) => person.location))
  const interests = options(records.flatMap((person) => terms(donor ? person.preferences : person.interests)))
  const skills = options(records.flatMap((person) => terms(person.skills)))
  const availability = options(records.map((person) => person.availability))

  return (
    <section className="card mb-5 rounded-2xl p-4 sm:p-5" aria-label={`${donor ? 'Donor' : 'Volunteer'} search and filters`}>
      <div className={`grid gap-3 ${donor ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'}`}>
        <Field label="Search name or location" className={donor ? 'lg:col-span-1' : 'xl:col-span-1'}>
          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input className="field pl-10" type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder={`Search ${donor ? 'donors' : 'volunteers'}…`} aria-label={`Search ${donor ? 'donors' : 'volunteers'} by name or location`} />
          </div>
        </Field>
        <Field label="Location">
          <select className="field" value={filters.location} onChange={(event) => onFilter('location', event.target.value)} aria-label={`${donor ? 'Donor' : 'Volunteer'} location filter`}>
            <option value="">All locations</option>{locations.map((location) => <option key={location} value={location}>{location}</option>)}
          </select>
        </Field>
        {donor ? (
          <Field label="Donation interests">
            <select className="field" value={filters.interest} onChange={(event) => onFilter('interest', event.target.value)} aria-label="Donor interest filter">
              <option value="">All interests</option>{interests.map((interest) => <option key={interest} value={interest}>{interest}</option>)}
            </select>
          </Field>
        ) : (
          <>
            <Field label="Skills">
              <select className="field" value={filters.skill} onChange={(event) => onFilter('skill', event.target.value)} aria-label="Volunteer skills filter">
                <option value="">All skills</option>{skills.map((skill) => <option key={skill} value={skill}>{skill}</option>)}
              </select>
            </Field>
            <Field label="Areas of interest">
              <select className="field" value={filters.interest} onChange={(event) => onFilter('interest', event.target.value)} aria-label="Volunteer interest filter">
                <option value="">All interests</option>{interests.map((interest) => <option key={interest} value={interest}>{interest}</option>)}
              </select>
            </Field>
            <Field label="Availability">
              <select className="field" value={filters.availability} onChange={(event) => onFilter('availability', event.target.value)} aria-label="Volunteer availability filter">
                <option value="">Any availability</option>{availability.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
          </>
        )}
      </div>
      {hasFilters && <div className="mt-3 flex justify-end"><Button type="button" variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={onClear}>Clear filters</Button></div>}
    </section>
  )
}

function PersonProfile({ selection, role, onClose }) {
  const [profile, setProfile] = useState({ loading: false, error: '', data: null })
  const [attempt, setAttempt] = useState(0)
  const kind = selection?.kind
  const person = selection?.person

  useEffect(() => {
    if (!person || !kind) return undefined
    let active = true
    setProfile({ loading: true, error: '', data: null })
    const load = async () => {
      try {
        let data
        if (role === 'admin') {
          if (kind === 'donor') {
            data = await api.adminDonor(person.id)
          } else {
            const [details, deliveries] = await Promise.all([api.adminVolunteer(person.id), api.listDeliveries()])
            data = { ...details, activities: deliveries.filter((task) => task.volunteer?.id === person.id) }
          }
        } else if (kind === 'donor') {
          const donations = await api.listDonations()
          data = { donations: donations.filter((donation) => donation.donor_id === person.id) }
        } else {
          const deliveries = await api.listDeliveries()
          data = { activities: deliveries.filter((task) => task.volunteer?.id === person.id) }
        }
        if (active) setProfile({ loading: false, error: '', data })
      } catch (error) {
        if (active) setProfile({ loading: false, error: error.message, data: null })
      }
    }
    load()
    return () => { active = false }
  }, [kind, person?.id, role, attempt])

  const data = profile.data || {}
  const donations = Array.isArray(data.donations) ? data.donations : []
  const activities = Array.isArray(data.activities) ? data.activities : []
  const matches = Array.isArray(data.matches_history) ? data.matches_history : []
  const totalGiven = data.total_given ?? donations.reduce((sum, gift) => sum + Number(gift.amount || 0), 0)
  const giftNeeds = [...new Set(donations.map((gift) => gift.need_category || gift.need_name).filter(Boolean))]
  const recommendations = Array.isArray(data.recommended_needs) ? data.recommended_needs : []
  const close = () => { setProfile({ loading: false, error: '', data: null }); onClose() }

  return (
    <Modal open={Boolean(person)} onClose={close} wide title={person?.name || 'Profile'} subtitle={kind === 'donor' ? 'Donor profile' : 'Volunteer profile'}>
      {person && (
        <div className="space-y-5">
          <div className={`flex flex-wrap items-center gap-4 rounded-2xl p-4 ${kind === 'donor' ? 'bg-emerald-50/70' : 'bg-violet-50/70'}`}>
            <PersonAvatar name={person.name} kind={kind} large />
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-xl font-semibold text-ink">{person.name}</h3>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted"><IconPin className="h-4 w-4" />{person.location || 'Location not added'}</p>
              {person.contact && <a className="mt-1 inline-flex items-center gap-1.5 text-sm text-teal-800 hover:underline" href={contactHref(person.contact)}>{person.contact.includes('@') ? <IconMail className="h-4 w-4" /> : <IconPhone className="h-4 w-4" />}{person.contact}</a>}
            </div>
            <Pill tone={kind === 'donor' ? 'green' : 'violet'}>{kind === 'donor' ? 'Donor' : 'Volunteer'}</Pill>
          </div>

          {kind === 'donor' ? (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {[['Contributions', donations.length], ['Total given', `₹${money(totalGiven)}`], ['Latest contribution', donations[0]?.timestamp ? formatDate(donations[0].timestamp) : '—']].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-line bg-white p-3.5"><p className="font-display text-lg font-semibold text-ink">{value}</p><p className="text-xs text-ink-muted">{label}</p></div>
                ))}
              </div>
              <div>
                <h4 className="mb-2 text-sm font-semibold text-ink">Donation interests</h4>
                <p className="text-sm text-ink-muted">{person.preferences || 'No donation interests recorded.'}</p>
              </div>
              {profile.loading ? <Skeleton className="h-24 w-full rounded-xl" /> : profile.error ? <ErrorState message={profile.error} onRetry={() => setAttempt((value) => value + 1)} /> : (
                <>
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-ink">Previous contributions</h4>
                    {donations.length ? <ul className="divide-y divide-line rounded-xl border border-line">{donations.map((gift) => (
                      <li key={gift.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm">
                        <span className="min-w-0"><strong className="text-ink">{gift.need_category || gift.need_name || gift.description || gift.resource_description || 'Contribution'}</strong><span className="block text-xs text-ink-muted">{gift.organization_name || gift.status || gift.kind || 'Recorded contribution'}</span></span>
                        <span className="shrink-0 text-right text-xs text-ink-muted"><strong className="text-ink">{gift.amount ? `₹${money(gift.amount)}` : 'In-kind'}</strong>{gift.timestamp && <span className="block">{formatDate(gift.timestamp)}</span>}</span>
                      </li>
                    ))}</ul> : <p className="text-sm text-ink-muted">No contributions have been recorded.</p>}
                  </div>
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-ink">Related supported needs</h4>
                    {giftNeeds.length || recommendations.length ? (
                      <div className="flex flex-wrap gap-2">{[...giftNeeds.map((name) => ({ name, recommended: false })), ...recommendations.map((need) => ({ name: need.category, recommended: true }))].map((need, index) => <Pill key={`${need.name}-${index}`} tone={need.recommended ? 'teal' : 'green'}>{need.name}{need.recommended ? ' · suggested' : ''}</Pill>)}</div>
                    ) : <p className="text-sm text-ink-muted">No related needs are available yet.</p>}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><h4 className="mb-1 text-sm font-semibold text-ink">Skills</h4><p className="text-sm text-ink-muted">{person.skills || 'No skills recorded.'}</p></div>
                <div><h4 className="mb-1 text-sm font-semibold text-ink">Areas of interest</h4><p className="text-sm text-ink-muted">{person.interests || 'No areas of interest recorded.'}</p></div>
                <div><h4 className="mb-1 text-sm font-semibold text-ink">Availability</h4><p className="text-sm text-ink-muted">{person.availability || 'Availability not stated.'}</p></div>
              </div>
              {profile.loading ? <Skeleton className="h-24 w-full rounded-xl" /> : profile.error ? <ErrorState message={profile.error} onRetry={() => setAttempt((value) => value + 1)} /> : (
                <>
                  <div>
                    <h4 className="mb-2 text-sm font-semibold text-ink">Assigned deliveries and tasks</h4>
                    {activities.length ? <ul className="divide-y divide-line rounded-xl border border-line">{activities.map((task) => (
                      <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm">
                        <span><strong className="text-ink">{task.need?.category || task.need?.title || task.item_description || 'Volunteer task'}</strong><span className="block text-xs text-ink-muted">{task.organization?.name || 'CareBridge organization'}</span></span>
                        <span className="text-right text-xs text-ink-muted"><Pill tone={task.status === 'confirmed' ? 'green' : 'violet'}>{task.status_label || task.status}</Pill>{task.updated_at && <span className="mt-1 block">{formatDate(task.updated_at)}</span>}</span>
                      </li>
                    ))}</ul> : <p className="text-sm text-ink-muted">No assigned deliveries or tasks are available.</p>}
                  </div>
                  {matches.length > 0 && <div>
                    <h4 className="mb-2 text-sm font-semibold text-ink">Previous matching activity</h4>
                    <ul className="divide-y divide-line rounded-xl border border-line">{matches.map((match) => <li key={match.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"><span>{match.need_category || 'Need match'}</span><span className="text-xs text-ink-muted">{match.status}{match.created_at ? ` · ${formatDate(match.created_at)}` : ''}</span></li>)}</ul>
                  </div>}
                </>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  )
}

export default function People() {
  const { user } = useAuth()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = searchParams.get('tab') === 'volunteers' ? 'volunteers' : 'donors'
  const [tab, setTab] = useState(initialTab)
  const [donorSearch, setDonorSearch] = useState('')
  const [volunteerSearch, setVolunteerSearch] = useState('')
  const [donorFilters, setDonorFilters] = useState(EMPTY_DONOR_FILTERS)
  const [volunteerFilters, setVolunteerFilters] = useState(EMPTY_VOLUNTEER_FILTERS)
  const [donorPage, setDonorPage] = useState(1)
  const [volunteerPage, setVolunteerPage] = useState(1)
  const [favorites, setFavorites] = useState(() => new Set())
  const [selection, setSelection] = useState(null)
  const [adding, setAdding] = useState(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const donors = useAsync(() => api.listDonors(), [])
  const volunteers = useAsync(() => api.listVolunteers(), [])
  const canAdd = user?.role === 'admin' || user?.role === 'organization'
  const donorRows = donors.data || []
  const volunteerRows = volunteers.data || []

  const filteredDonors = useMemo(() => {
    const query = donorSearch.trim().toLowerCase()
    return donorRows.filter((person) => {
      if (query && !`${person.name || ''} ${person.location || ''} ${person.preferences || ''}`.toLowerCase().includes(query)) return false
      if (donorFilters.location && person.location !== donorFilters.location) return false
      return includesTerm(person.preferences, donorFilters.interest)
    })
  }, [donorRows, donorSearch, donorFilters])

  const filteredVolunteers = useMemo(() => {
    const query = volunteerSearch.trim().toLowerCase()
    return volunteerRows.filter((person) => {
      if (query && !`${person.name || ''} ${person.location || ''} ${person.skills || ''} ${person.interests || ''} ${person.availability || ''}`.toLowerCase().includes(query)) return false
      if (volunteerFilters.location && person.location !== volunteerFilters.location) return false
      if (!includesTerm(person.skills, volunteerFilters.skill)) return false
      if (!includesTerm(person.interests, volunteerFilters.interest)) return false
      return !volunteerFilters.availability || person.availability === volunteerFilters.availability
    })
  }, [volunteerRows, volunteerSearch, volunteerFilters])

  const currentRows = tab === 'donors' ? filteredDonors : filteredVolunteers
  const currentPage = tab === 'donors' ? donorPage : volunteerPage
  const pageCount = Math.max(1, Math.ceil(currentRows.length / PAGE_SIZE))
  const safePage = Math.min(currentPage, pageCount)
  const pageRows = currentRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const active = tab === 'donors' ? donors : volunteers
  const search = tab === 'donors' ? donorSearch : volunteerSearch
  const filters = tab === 'donors' ? donorFilters : volunteerFilters
  const hasFilters = Boolean(search || Object.values(filters).some(Boolean))

  useEffect(() => {
    setDonorPage(1)
  }, [donorSearch, donorFilters])
  useEffect(() => {
    setVolunteerPage(1)
  }, [volunteerSearch, volunteerFilters])

  const changeTab = (nextTab) => {
    setTab(nextTab)
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'donors') next.delete('tab')
    else next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  const setActiveSearch = (value) => tab === 'donors' ? setDonorSearch(value) : setVolunteerSearch(value)
  const setActiveFilter = (name, value) => {
    if (tab === 'donors') setDonorFilters((current) => ({ ...current, [name]: value }))
    else setVolunteerFilters((current) => ({ ...current, [name]: value }))
  }
  const clearFilters = () => {
    if (tab === 'donors') { setDonorSearch(''); setDonorFilters(EMPTY_DONOR_FILTERS) }
    else { setVolunteerSearch(''); setVolunteerFilters(EMPTY_VOLUNTEER_FILTERS) }
  }
  const toggleFavorite = (key) => setFavorites((current) => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    return next
  })
  const copyContact = async (contact) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.')
      await navigator.clipboard.writeText(contact)
      toast.success('Contact copied.')
    } catch {
      toast.error('Could not copy the contact details.')
    }
  }

  const openAdd = (kind) => {
    setForm({ ...EMPTY_FORM })
    setAdding(kind)
  }

  const submit = async (event) => {
    event.preventDefault()
    if (!adding) return
    setSaving(true)
    const base = { name: form.name.trim(), contact: form.contact.trim() || null, location: form.location.trim() || null }
    try {
      if (adding === 'donor') {
        await api.createDonor({ ...base, preferences: form.preferences.trim() || null })
        toast.success('Donor added.')
        donors.reload({ silent: true })
      } else {
        await api.createVolunteer({ ...base, skills: form.skills.trim() || null, interests: form.interests.trim() || null, availability: form.availability.trim() || null })
        toast.success('Volunteer added.')
        volunteers.reload({ silent: true })
      }
      setAdding(null)
    } catch (error) {
      toast.error(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Layout title="Donors & volunteers">
      <PageHeader icon={IconPeople} title="Donors & Volunteers" subtitle="See who can be matched against open needs."
        actions={canAdd && <>
          <Button variant="soft" className="!border-emerald-200 !text-emerald-800 hover:!bg-emerald-50" onClick={() => openAdd('donor')}><IconPlus className="h-4 w-4" /> Add donor</Button>
          <Button variant="soft" className="!border-violet-200 !text-violet-800 hover:!bg-violet-50" onClick={() => openAdd('volunteer')}><IconPlus className="h-4 w-4" /> Add volunteer</Button>
        </>} />

      {donors.loading || volunteers.loading ? <StatSkeleton count={2} /> : (
        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <StatCard label="Total Donors" value={donors.error ? '—' : donorRows.length} hint="Registered donor profiles" icon={IconHand} tone="green" />
          <StatCard label="Total Volunteers" value={volunteers.error ? '—' : volunteerRows.length} hint="Registered volunteer profiles" icon={IconPeople} tone="violet" />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full gap-1 rounded-xl border border-line bg-white p-1 sm:w-auto" role="tablist" aria-label="People directory">
          {[
            { key: 'donors', label: 'Donors', count: donorRows.length, icon: HandshakeIcon },
            { key: 'volunteers', label: 'Volunteers', count: volunteerRows.length, icon: IconPeople },
          ].map(({ key, label, count, icon: Icon }) => {
            const selected = tab === key
            const donor = key === 'donors'
            return (
              <button key={key} type="button" role="tab" aria-selected={selected} aria-controls="people-results" onClick={() => changeTab(key)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition sm:flex-none ${selected ? donor ? 'bg-emerald-50 text-emerald-800 shadow-sm' : 'bg-violet-50 text-violet-800 shadow-sm' : 'text-ink-muted hover:bg-bg hover:text-ink'}`}>
                <Icon className="h-4 w-4" />{label}<span className="rounded-full bg-white/80 px-2 py-0.5 text-xs">{count}</span>
              </button>
            )
          })}
        </div>
        <p className="text-xs text-ink-muted">{currentRows.length} {tab} found</p>
      </div>

      <PeopleFilters kind={tab} records={tab === 'donors' ? donorRows : volunteerRows} search={search} onSearch={setActiveSearch} filters={filters} onFilter={setActiveFilter} onClear={clearFilters} hasFilters={hasFilters} />

      <section id="people-results" role="tabpanel" aria-label={`${tab === 'donors' ? 'Donor' : 'Volunteer'} profiles`}>
        {active.error ? <ErrorState message={active.error} onRetry={active.reload} /> : active.loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <ProfileCardSkeleton key={index} />)}</div>
        ) : pageRows.length === 0 ? (
          <EmptyState icon={tab === 'donors' ? IconHand : IconPeople} title={currentRows.length ? 'No matching profiles' : `No ${tab} registered yet`}
            text={currentRows.length ? 'Try a different search or clear the filters.' : canAdd ? `Add a ${tab === 'donors' ? 'donor' : 'volunteer'} to include them in matching suggestions.` : 'Profiles will appear here when they are registered.'}
            action={canAdd && currentRows.length === 0 ? <Button variant="soft" onClick={() => openAdd(tab === 'donors' ? 'donor' : 'volunteer')}><IconPlus className="h-4 w-4" /> Add {tab === 'donors' ? 'donor' : 'volunteer'}</Button> : null} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {pageRows.map((person) => {
                const kind = tab === 'donors' ? 'donor' : 'volunteer'
                const favoriteKey = `${kind}:${person.id}`
                return <ProfileCard key={favoriteKey} person={person} kind={kind} favorite={favorites.has(favoriteKey)} onToggleFavorite={toggleFavorite} onView={() => setSelection({ person, kind })} onCopyContact={copyContact} />
              })}
            </div>
            {currentRows.length > PAGE_SIZE && (
              <nav className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3" aria-label={`${tab} pagination`}>
                <p className="text-sm text-ink-muted">Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, currentRows.length)} of {currentRows.length}</p>
                <div className="flex items-center gap-2">
                  <Button variant="ghost" className="!px-2.5 !py-1.5" disabled={safePage === 1} onClick={() => tab === 'donors' ? setDonorPage(safePage - 1) : setVolunteerPage(safePage - 1)} aria-label="Previous page"><IconChevronLeft className="h-4 w-4" /> Previous</Button>
                  <span className="text-xs text-ink-muted">Page {safePage} of {pageCount}</span>
                  <Button variant="ghost" className="!px-2.5 !py-1.5" disabled={safePage === pageCount} onClick={() => tab === 'donors' ? setDonorPage(safePage + 1) : setVolunteerPage(safePage + 1)} aria-label="Next page">Next <IconChevronRight className="h-4 w-4" /></Button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>

      <PersonProfile selection={selection} role={user?.role} onClose={() => setSelection(null)} />

      <Modal open={Boolean(adding)} onClose={() => setAdding(null)} title={`Add ${adding === 'donor' ? 'donor' : 'volunteer'}`} subtitle="Adds a profile using the existing CareBridge directory API.">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Full name"><input className="field" required maxLength={200} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} autoComplete="name" /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact"><input className="field" maxLength={200} value={form.contact} onChange={(event) => setForm((current) => ({ ...current, contact: event.target.value }))} placeholder="Phone or email" /></Field>
            <Field label="Location"><input className="field" maxLength={200} value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))} placeholder="City" /></Field>
          </div>
          {adding === 'donor' ? (
            <Field label="Donation interests" hint="Use a comma between interests."><input className="field" maxLength={2000} value={form.preferences} onChange={(event) => setForm((current) => ({ ...current, preferences: event.target.value }))} placeholder="Education, food, medicine" /></Field>
          ) : (
            <>
              <Field label="Skills" hint="Use a comma between skills."><input className="field" maxLength={2000} value={form.skills} onChange={(event) => setForm((current) => ({ ...current, skills: event.target.value }))} placeholder="Teaching, first aid" /></Field>
              <Field label="Areas of interest" hint="Use a comma between interests."><input className="field" maxLength={2000} value={form.interests} onChange={(event) => setForm((current) => ({ ...current, interests: event.target.value }))} placeholder="Education, child wellbeing" /></Field>
              <Field label="Availability"><input className="field" maxLength={300} value={form.availability} onChange={(event) => setForm((current) => ({ ...current, availability: event.target.value }))} placeholder="Weekends, evenings" /></Field>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAdding(null)}>Cancel</Button>
            <Button type="submit" loading={saving} disabled={!form.name.trim()}><IconPlus className="h-4 w-4" /> Add {adding}</Button>
          </div>
        </form>
      </Modal>
    </Layout>
  )
}
