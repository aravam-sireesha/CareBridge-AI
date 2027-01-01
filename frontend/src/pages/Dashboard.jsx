import React from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import { AreaChart, Donut, HBars } from '../components/Charts.jsx'
import AdminAlerts from '../components/AdminAlerts.jsx'
import NearbyNeeds from '../components/NearbyNeeds.jsx'
import { CAREER_ENABLED } from '../lib/features.js'
import { Section, Skeleton, ErrorState, EmptyState, formatMoney, formatDate } from '../components/ui.jsx'
import { DASHBOARD_ACTIONS } from '../lib/dashboardActions.js'
import { IconChildren, IconNeeds, IconDonations, IconAlert, IconShield, IconHand, IconAssistant, IconChart, IconBuilding, IconArrowRight, IconBriefcase, IconChevronRight } from '../components/icons.jsx'

const URGENCY_COLORS = { critical: '#B13F35', high: '#DC567D', medium: '#D98B1C', low: '#2F9E63', unspecified: '#9BB3B0' }

function QuickLink({ to, icon: Icon, title, text }) {
  return (
    <Link to={to} className="card group flex items-center gap-3 p-3.5 transition hover:border-teal-300">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700"><Icon className="h-[18px] w-[18px]" /></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{title}</span><span className="block text-xs text-ink-muted">{text}</span></span>
      <IconArrowRight className="h-4 w-4 text-ink-muted group-hover:text-teal-700" />
    </Link>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { data, loading, error, reload } = useAsync(() => api.dashboard(), [])
  const role = user.role
  const showNeedCharts = role === 'admin' || role === 'organization'   // donors and volunteers get a focused page, not platform-wide charts
  const t = data?.totals
  const pending = data?.pending_reviews
  const greeting = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  const subtitle = {
    admin: 'Platform-wide overview and the AI suggestions waiting for your decision.',
    organization: 'Your children, needs, donations and the AI suggestions for your organization.',
    donor: 'Verified needs you can support and the donations you have made.',
    volunteer: 'Verified needs where your time and skills can make a difference.'
  }[role]

  const stats = []
  if (data) {
    if (role === 'admin' || role === 'organization') stats.push({ label: 'Children', value: t.children, icon: IconChildren, tone: 'teal', hint: 'Registered profiles' })
    stats.push({ label: 'Open needs', value: t.open_needs, icon: IconNeeds, tone: 'sky', hint: `${t.total_needs} verified needs` })
    if (role === 'donor') stats.push({ label: 'All verified needs', value: t.total_needs, icon: IconChildren, tone: 'teal', hint: 'Available to support' })
    if (role !== 'volunteer') stats.push({ label: role === 'donor' ? 'My donations' : 'Donations', value: t.donations, icon: IconDonations, tone: 'rose', hint: formatMoney(t.donation_amount) + ' given' })
    if (role === 'donor') stats.push({ label: 'Total given', value: formatMoney(t.donation_amount), icon: IconDonations, tone: 'amber', hint: 'Recorded donation value' })
    if (role === 'admin') stats.push({ label: 'Organizations', value: t.organizations, icon: IconBuilding, tone: 'amber', hint: `${t.verified_organizations} verified` })
  }

  const urgencySegments = Object.entries(data?.needs_by_urgency || {}).map(([label, value]) => ({ label, value, color: URGENCY_COLORS[label] || '#9BB3B0' }))
  const monthly = (data?.donations_by_month || []).map((m) => ({ label: m.month.slice(5) + '/' + m.month.slice(2, 4), value: m.amount }))
  const hasDonations = monthly.some((m) => m.value > 0)
  const primaryAction = DASHBOARD_ACTIONS[role]?.find((action) => action.primary)

  return (
    <Layout title="Dashboard" dashboard>
      <section className="dashboard-welcome mb-5 flex flex-wrap items-center justify-between gap-5 rounded-2xl px-6 py-6 sm:px-7 sm:py-7" aria-labelledby="dashboard-welcome-title">
        <div className="min-w-0">
          <span className="dashboard-workspace-badge"><IconChart className="h-3.5 w-3.5" /> {role === 'admin' ? 'Administrator workspace' : `${role} workspace`}</span>
          <h1 id="dashboard-welcome-title" className="mt-2 font-editorial text-3xl font-bold tracking-tight text-ink sm:text-[2.25rem]">{user.name}</h1>
          <span className="sr-only">{greeting}, {user.name}</span>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">{subtitle}</p>
        </div>
        {primaryAction
          ? <Link to={primaryAction.to} className="btn-primary shrink-0"><IconArrowRight className="h-4 w-4" /> {primaryAction.title}</Link>
          : <Link to="/assistant" className="btn-primary shrink-0"><IconAssistant className="h-4 w-4" /> Ask the AI assistant</Link>}
      </section>

      {role === 'donor' && <Link to="/donations" className="dashboard-finance mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-4 py-4 sm:px-5">
        <span className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700"><IconDonations className="h-5 w-5" /></span>
          <span>
            <span className="block font-display text-base font-semibold text-ink">Direct UPI &amp; Financial history</span>
            <span className="block text-xs text-ink-muted">
              {data?.direct_upi ? `${data.direct_upi.verified_count} verified UPI donation(s) (${formatMoney(data.direct_upi.verified_amount)}) · ${data.direct_upi.pending_count + data.direct_upi.submitted_count} pending.` : 'Review your recorded donations and Direct UPI payment history.'}
            </span>
          </span>
        </span>
        <span className="dashboard-finance-button">Open donations <IconArrowRight className="h-4 w-4" /></span>
      </Link>}

      {role === 'organization' && data?.direct_upi && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/50 px-4 py-3.5 sm:px-5">
          <div className="text-sm">
            <span className="font-semibold text-ink">Direct UPI Donations:</span>{' '}
            <span className="text-teal-800 font-semibold">{formatMoney(data.direct_upi.verified_amount)}</span> verified ({data.direct_upi.verified_count})
            {data.direct_upi.submitted_count > 0 && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{data.direct_upi.submitted_count} awaiting verification</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/settings?tab=payments" className="btn-soft px-3 py-1.5 text-xs">UPI Payment Settings</Link>
            <Link to="/donations" className="btn-primary px-3 py-1.5 text-xs">View UPI donations</Link>
          </div>
        </div>
      )}

      {error ? <ErrorState message={error} onRetry={reload} /> : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {loading ? Array.from({ length: role === 'admin' ? 4 : role === 'organization' ? 3 : role === 'donor' ? 4 : 1 }).map((_, i) => <div key={i} className="dashboard-stat card p-4"><Skeleton className="mb-3 h-3 w-1/2" /><Skeleton className="h-7 w-1/3" /><Skeleton className="mt-2 h-3 w-2/3" /></div>)
              : stats.map(({ label, value, icon: Icon, hint }) => (
                <article key={label} className="dashboard-stat card flex min-h-[112px] items-center gap-3 p-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700"><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10px] font-semibold uppercase tracking-[.08em] text-ink-muted">{label}</span>
                    <span className="mt-0.5 block truncate font-display text-2xl font-bold leading-tight text-ink">{value ?? '–'}</span>
                    <span className="mt-1 block text-[11px] leading-snug text-ink-muted">{hint}</span>
                  </span>
                  <IconChevronRight className="h-4 w-4 shrink-0 text-ink-muted/70" />
                </article>
              ))}
          </div>

          {role === 'admin' && <div className="mt-6"><AdminAlerts /></div>}

          {(role === 'donor' || role === 'volunteer') && (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <Section title="Needs near you" className="mb-0">
                <p className="mb-3 text-xs text-ink-muted">Verified opportunities in your selected area.</p>
                <NearbyNeeds />
              </Section>
              <section className="dashboard-panel card p-4">
                <div className="mb-3 flex items-start justify-between gap-3 border-b border-line pb-3">
                  <div><h2 className="font-display text-base font-semibold text-ink">{role === 'donor' ? 'Recent donations' : 'Recently added needs'}</h2><p className="mt-0.5 text-xs text-ink-muted">{role === 'donor' ? 'Gifts recorded under your donor account.' : 'Latest opportunities from verified organizations.'}</p></div>
                  <Link to={role === 'donor' ? '/donations' : '/needs'} className="shrink-0 text-sm font-medium text-teal-700 hover:underline">View all</Link>
                </div>
                {loading ? <div className="space-y-3 py-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
                  : role === 'donor' ? (data.recent_donations.length ? <ul className="divide-y divide-line">
                    {data.recent_donations.map((donation) => <li key={donation.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{donation.resource_description || 'Recorded donation'}</span><span className="text-xs text-ink-muted">{formatDate(donation.timestamp)}</span></span>
                      <span className="shrink-0 text-sm font-semibold text-ink">{formatMoney(donation.amount)}</span>
                    </li>)}
                  </ul> : <EmptyState icon={IconDonations} title="No donations yet" text="Your recorded gifts will appear here." action={<Link to="/donations" className="btn-soft">Record a donation</Link>} />)
                    : data.recent_needs.length ? <ul className="divide-y divide-line">
                      {data.recent_needs.map((need) => <li key={need.id} className="flex items-center justify-between gap-3 py-3">
                        <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{need.category || 'Need'}</span><span className="text-xs text-ink-muted">Qty {need.quantity ?? '–'} · {formatDate(need.created_at)}</span></span>
                        <StatusBadge status={need.urgency} />
                      </li>)}
                    </ul> : <p className="py-8 text-center text-sm text-ink-muted">No needs to show yet.</p>}
              </section>
            </div>
          )}

          {(role === 'admin' || role === 'organization') && !loading && (
            <Section title="Waiting for your decision" className="mt-6">
              <div className={`grid gap-4 ${role === 'admin' ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
                <QuickLink to="/ai/needs-alerts" icon={IconAlert} title={`${pending.need_alerts} need alerts`} text="Urgent, waiting or large needs" />
                <QuickLink to="/ai/matching" icon={IconHand} title={`${pending.matches} suggested matches`} text="Donors and volunteers to confirm" />
                {role === 'admin' ? <QuickLink to="/ai/fraud" icon={IconShield} title={`${pending.fraud_flags} fraud flags`} text="Unusual donations to review" /> : null}
              </div>
            </Section>
          )}

          {role === 'organization' && (
            <Section title="Organization services" className="mt-6">
              <div className="grid gap-3 md:grid-cols-2">
                <QuickLink to="/children" icon={IconChildren} title="Child profiles" text="View and manage children registered to your organization." />
                {CAREER_ENABLED && <QuickLink to="/career-guidance" icon={IconBriefcase} title="Career guidance" text="Assess interests, explore pathways, and track skill development." />}
              </div>
            </Section>
          )}

          {role !== 'volunteer' && <div className={`mt-6 grid gap-4 ${showNeedCharts ? 'lg:grid-cols-5' : ''}`}>
            <div className={`card p-4 ${showNeedCharts ? 'lg:col-span-3' : ''}`}>
              <h2 className="font-display text-base font-semibold">{role === 'donor' ? 'My donations, last 6 months' : 'Donations, last 6 months'}</h2>
              <p className="mb-3 text-xs text-ink-muted">Amount received per month</p>
              {loading ? <Skeleton className="h-44 w-full" /> : hasDonations ? <AreaChart data={monthly} format={formatMoney} />
                : <EmptyState icon={IconDonations} title="No donations yet" text="Recorded donations will appear here as a monthly trend." action={role !== 'volunteer' && <Link to="/donations" className="btn-soft">Record a donation</Link>} />}
            </div>
            {showNeedCharts && <div className="card p-4 lg:col-span-2">
              <h2 className="font-display text-base font-semibold">Needs by urgency</h2>
              <p className="mb-4 text-xs text-ink-muted">How urgent the current needs are</p>
              {loading ? <Skeleton className="h-36 w-full" /> : urgencySegments.length ? <Donut segments={urgencySegments} />
                : <EmptyState icon={IconNeeds} title="No needs yet" text="Add a need to see its urgency here." />}
            </div>}
          </div>}

          {(role !== 'donor' && role !== 'volunteer') && (
            <div className={`mt-4 grid gap-4 ${showNeedCharts ? 'lg:grid-cols-2' : ''}`}>
            <div className="card p-4">
              <div className="mb-4 flex items-center justify-between"><h2 className="font-display text-base font-semibold">Recent needs</h2><Link to="/needs" className="text-sm font-semibold text-sky-600 hover:underline">View all</Link></div>
              {loading ? <Skeleton className="h-32 w-full" /> : data.recent_needs.length ? (
                <ul className="divide-y divide-line">
                  {data.recent_needs.map((n) => (
                    <li key={n.id} className="flex items-center justify-between gap-3 py-3">
                      <div><p className="text-sm font-semibold text-ink">{n.category || 'Uncategorised'}</p><p className="text-xs text-ink-muted">Qty {n.quantity ?? '–'} · {formatDate(n.created_at)}</p></div>
                      <div className="flex gap-2"><StatusBadge status={n.urgency} /><StatusBadge status={n.status} /></div>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-6 text-center text-sm text-ink-muted">No needs to show yet.</p>}
            </div>
            {showNeedCharts && <div className="card p-4">
              <h2 className="font-display text-base font-semibold">Needs by category</h2>
              <p className="mb-4 text-xs text-ink-muted">What is needed most</p>
              {loading ? <Skeleton className="h-32 w-full" /> : data.needs_by_category.length ? <HBars items={data.needs_by_category} />
                : <p className="py-6 text-center text-sm text-ink-muted">Categories appear once needs are added.</p>}
            </div>}
            </div>
          )}

          {role === 'admin' && data && (
            <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
              <div><h2 className="font-display text-base font-semibold">AI assistant knowledge base</h2>
                <p className="text-sm text-ink-muted">{data.knowledge.embedded} of {data.knowledge.entries} entries are searchable.</p></div>
              <Link to="/settings?tab=system" className="btn-soft">Check system health</Link>
            </div>
          )}
        </>
      )}
    </Layout>
  )
}
