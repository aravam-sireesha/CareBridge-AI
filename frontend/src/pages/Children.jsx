import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import ChildForm from '../components/ChildForm.jsx'
import { Button, EmptyState, ErrorState, Field, PageHeader, Pill, TableSkeleton } from '../components/ui.jsx'
import { IconChildren, IconPlus, IconSearch } from '../components/icons.jsx'

const SUPPORT_LABELS = {
  food_nutrition: 'Food and Nutrition', education: 'Education', medical_assistance: 'Medical Assistance',
  clothing: 'Clothing', books_stationery: 'Books and Stationery', laptop_digital_learning: 'Laptop and Digital Learning',
  transportation: 'Transportation', career_guidance: 'Career Guidance', other_support: 'Other Support'
}

function fileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('The selected photo could not be read.'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
}

export default function Children() {
  const { user } = useAuth()
  const toast = useToast()
  const minimal = user.role === 'admin'
  const [filters, setFilters] = useState({ q: '', min_age: '', max_age: '', education_level: '', support_category: '' })
  const previousFilters = useRef(filters)
  const [draft, setDraft] = useState(filters)
  const [open, setOpen] = useState(false)
  const { data, loading, error, reload } = useAsync(
    () => (minimal ? api.listChildrenSummary(filters) : api.listChildren(filters)),
    []
  )
  const orgs = useAsync(() => api.listOrganizations(), [])

  useEffect(() => {
    if (previousFilters.current === filters) return
    previousFilters.current = filters
    reload()
  }, [filters, reload])

  const applyFilters = (event) => {
    event.preventDefault()
    setFilters({ ...draft })
  }

  const saveChild = async (body, photo) => {
    const dataBase64 = photo ? await fileAsBase64(photo) : null
    const saved = await api.createChild(body)
    if (photo) {
      try {
        await api.uploadDocument({
          owner_type: 'child',
          owner_id: saved.id,
          kind: 'profile_photo',
          filename: photo.name,
          content_type: photo.type,
          data_base64: dataBase64
        })
      } catch (err) {
        toast.error(`Profile saved, but the photo could not be uploaded: ${err.message}`)
        reload({ silent: true })
        return saved
      }
    }
    toast.success(`Child profile #${saved.id} saved.`)
    reload({ silent: true })
    return saved
  }

  const orgName = (orgId) => orgs.data?.find((org) => org.id === orgId)?.name || `Organization ${orgId}`

  return (
    <Layout title="Children">
      <PageHeader icon={IconChildren} title="Children" subtitle="Child profiles are restricted to administrators and the organization responsible for each child."
        actions={<Button className="border-white/40 bg-white/95" onClick={() => setOpen(true)}><IconPlus className="h-4 w-4" /> Add child</Button>} />

      {minimal && <p className="mb-4 rounded-xl bg-bg p-3 text-sm text-ink-muted">This administrator list is privacy-minimized. Open a record only when you need its authorized details.</p>}

      <form className="mb-4 grid gap-3 rounded-xl border border-line bg-white p-3 sm:grid-cols-2 lg:grid-cols-6" onSubmit={applyFilters}>
        <Field label="Search name" className="lg:col-span-2">
          <div className="relative"><IconSearch className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" /><input className="field pl-10" value={draft.q} onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))} placeholder="Search child name" aria-label="Search children by name" /></div>
        </Field>
        <Field label="Minimum age"><input className="field" type="number" min="0" max="25" value={draft.min_age} onChange={(event) => setDraft((current) => ({ ...current, min_age: event.target.value }))} /></Field>
        <Field label="Maximum age"><input className="field" type="number" min="0" max="25" value={draft.max_age} onChange={(event) => setDraft((current) => ({ ...current, max_age: event.target.value }))} /></Field>
        <Field label="Education level"><input className="field" maxLength={100} value={draft.education_level} onChange={(event) => setDraft((current) => ({ ...current, education_level: event.target.value }))} placeholder="Any level" /></Field>
        <Field label="Support category">
          <select className="field" value={draft.support_category} onChange={(event) => setDraft((current) => ({ ...current, support_category: event.target.value }))}>
            <option value="">All categories</option><option value="food_nutrition">Food and Nutrition</option><option value="education">Education</option><option value="medical_assistance">Medical Assistance</option><option value="clothing">Clothing</option><option value="books_stationery">Books and Stationery</option><option value="laptop_digital_learning">Laptop and Digital Learning</option><option value="transportation">Transportation</option><option value="career_guidance">Career Guidance</option><option value="other_support">Other Support</option>
          </select>
        </Field>
        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-6">
          <Button type="submit">Apply filters</Button>
          <Button type="button" variant="ghost" onClick={() => { const clean = { q: '', min_age: '', max_age: '', education_level: '', support_category: '' }; setDraft(clean); setFilters(clean) }}>Clear</Button>
          <span className="ml-auto self-center text-xs text-ink-muted">{data?.length ?? 0} matching records</span>
        </div>
      </form>

      {error ? <ErrorState message={error} onRetry={reload} /> : loading ? <TableSkeleton rows={5} cols={5} /> : !data?.length ? (
        <EmptyState icon={IconChildren} title="No child profiles found" text={Object.values(filters).some(Boolean) ? 'Try adjusting the filters or register a new child.' : 'Add a child profile to start education and support planning.'}
          action={!Object.values(filters).some(Boolean) && <Button onClick={() => setOpen(true)}><IconPlus className="h-4 w-4" /> Add the first child</Button>} />
      ) : (
        <div className="card overflow-hidden"><div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-line bg-teal-50/60 text-left text-xs font-semibold text-ink-muted">
              {minimal
                ? <><th className="px-4 py-3">Record</th><th className="px-4 py-3">Organization</th><th className="px-4 py-3">Age group</th><th className="px-4 py-3" /></>
                : <><th className="px-4 py-3">Child</th><th className="px-4 py-3">Age</th><th className="px-4 py-3">Education</th><th className="px-4 py-3">Support</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" /></>}
            </tr></thead>
            <tbody>{data.map((child) => (
              <tr key={child.id} className="border-b border-line transition last:border-0 hover:bg-teal-50/40">
                {minimal ? (
                  <>
                    <td className="px-4 py-3.5 font-semibold text-ink-muted">#{child.id}</td>
                    <td className="px-4 py-3.5 text-ink">{orgName(child.org_id)}</td>
                    <td className="px-4 py-3.5"><Pill tone="sky">{child.age_group || '–'} yrs</Pill></td>
                    <td className="px-4 py-3.5 text-right"><Link to={`/children/${child.id}`} className="btn-soft px-3 py-1.5 text-xs">Open record</Link></td>
                  </>
                ) : (
                  <>
                    <td className="px-4 py-3.5"><Link to={`/children/${child.id}`} className="font-semibold text-teal-800 hover:underline">{child.preferred_name || child.full_name || `Child #${child.id}`}</Link><span className="ml-2 text-xs text-ink-muted">#{child.id}</span></td>
                    <td className="px-4 py-3.5"><Pill tone="sky">{child.age ?? '–'} yrs</Pill></td>
                    <td className="px-4 py-3.5 text-ink">{child.education_level || child.grade || '–'}</td>
                    <td className="px-4 py-3.5 text-ink-muted">{(child.support_categories || []).slice(0, 2).map((category) => SUPPORT_LABELS[category] || category).join(', ') || '–'}</td>
                    <td className="px-4 py-3.5"><Pill tone={child.status === 'active' ? 'green' : 'gray'}>{child.status || 'active'}</Pill></td>
                    <td className="px-4 py-3.5 text-right"><Link to={`/children/${child.id}`} className="btn-soft px-3 py-1.5 text-xs">View profile</Link></td>
                  </>
                )}
              </tr>))}</tbody>
          </table>
        </div></div>
      )}

      <ChildForm open={open} onClose={() => setOpen(false)} user={user} organizations={orgs.data || []} onSave={saveChild} />
    </Layout>
  )
}
