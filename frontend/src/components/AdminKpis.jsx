import React from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAsync } from '../hooks/useAsync.js'
import StatusBadge from './StatusBadge.jsx'
import { Button, CardSkeleton, Section, formatDate } from './ui.jsx'
import { IconAlert, IconBuilding, IconCheck, IconDonations, IconNeeds, IconPeople, IconChevronRight } from './icons.jsx'

const CARDS = [
  ['users_total', 'Registered users', '/admin/users', IconPeople], ['pending_verifications', 'Pending verifications', '/admin/verification?status=pending', IconBuilding],
  ['active_organizations', 'Active organizations', '/admin/organizations', IconBuilding], ['active_donors', 'Active donors', '/admin/people?tab=donors', IconDonations],
  ['active_volunteers', 'Active volunteers', '/admin/people?tab=volunteers', IconPeople], ['active_needs', 'Active needs', '/admin/needs', IconNeeds],
  ['donations_in_progress', 'Donations in progress', '/donations', IconDonations], ['donations_completed', 'Completed donations', '/donations', IconCheck],
  ['anomalies_outstanding', 'Anomaly alerts to review', '/admin/anomalies', IconAlert]
]

/** Platform-wide counts straight from the database. If they cannot be loaded we say so; we never show placeholder numbers. */
export default function AdminKpis() {
  const kpis = useAsync(() => api.adminKpis(), [])
  const k = kpis.data
  if (kpis.error) return <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white p-4 text-sm text-ink-muted"><span>Platform figures are unavailable right now.</span><Button variant="ghost" onClick={kpis.reload}>Try again</Button></div>
  if (!k) return <div className="mb-6"><CardSkeleton rows={2} /></div>
  return (
    <section aria-label="Platform summary" className="mb-8">
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {CARDS.map(([key, label, to, Icon]) => (
          <Link key={key} to={to} className="dashboard-stat card flex min-h-[88px] items-center gap-3 p-4 transition hover:border-teal-300 focus-visible:ring-2">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700"><Icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><dt className="text-[10px] font-semibold uppercase tracking-[.08em] text-ink-muted">{label}</dt><dd className="mt-0.5 font-display text-2xl font-bold leading-tight text-ink">{Number(k[key] ?? 0).toLocaleString('en-IN')}</dd></span>
            <IconChevronRight className="h-4 w-4 shrink-0 text-ink-muted/70" />
          </Link>
        ))}
      </dl>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Section title="Verification queue" action={<Link to="/admin/verification" className="text-sm font-semibold text-sky-600 hover:underline">Open</Link>}>
          <div className="card divide-y divide-line">
            {k.verification_queue.length === 0 && <p className="p-5 text-sm text-ink-muted">No organizations are waiting for review.</p>}
            {k.verification_queue.map((o) => (
              <div key={o.id} className="flex items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-semibold text-ink">{o.name}</p><p className="text-xs text-ink-muted">Submitted {formatDate(o.submitted_at)}</p></div><StatusBadge status={o.status} /></div>
            ))}
          </div>
        </Section>
        <Section title="Recent platform activity" action={<Link to="/admin/audit" className="text-sm font-semibold text-sky-600 hover:underline">Audit trail</Link>}>
          <div className="card divide-y divide-line">
            {k.recent_activity.length === 0 && <p className="p-5 text-sm text-ink-muted">No activity yet.</p>}
            {k.recent_activity.map((a, i) => <div key={i} className="px-4 py-3"><p className="text-sm font-semibold text-ink">{a.action.replace(/[._]/g, ' ')}</p><p className="text-xs text-ink-muted">{a.by || 'Not signed in'} · {new Date(a.at).toLocaleString()}</p></div>)}
          </div>
        </Section>
      </div>
    </section>
  )
}
