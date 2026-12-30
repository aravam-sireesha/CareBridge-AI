import React, { useState } from 'react'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import { Button, CardSkeleton, EmptyState, ErrorState, Field, PageHeader } from '../components/ui.jsx'
import { IconFile, IconPdf } from '../components/icons.jsx'
import { generatePdfReport } from '../utils/pdf.js'

const STATUS_HINT = { donation_summary: 'pledged, in_transit, delivered, confirmed', need_fulfillment: 'open, pending, fulfilled, closed', org_verification: 'pending, under_review, info_requested, verified, rejected', anomaly_review: 'outstanding or reviewed' }

export default function Reports() {
  const { user } = useAuth()
  const toast = useToast()
  const types = useAsync(() => api.reportTypes(), [])
  const [type, setType] = useState('')
  const [f, setF] = useState({ date_from: '', date_to: '', status: '', category: '', organization_id: '' })
  const [busy, setBusy] = useState(false)
  const [empty, setEmpty] = useState(false)
  const list = types.data?.reports || []
  const current = list.find((r) => r.key === (type || list[0]?.key))
  const set = (k) => (e) => { setEmpty(false); setF((p) => ({ ...p, [k]: e.target.value })) }
  const show = (k) => current?.filters.includes(k) && !(k === 'organization_id' && user?.role !== 'admin')
  const download = async () => {
    if (!current) return
    setBusy(true)
    setEmpty(false)
    try {
      const report = await api.getReport(current.key, f)
      if (!report || !Array.isArray(report.headers) || !Array.isArray(report.rows)) throw new Error('The report data was not in a valid format.')
      if (report.rows.length === 0) {
        setEmpty(true)
        toast.info('No records matched this report.')
        return
      }
      generatePdfReport({
        title: report.title || current.label,
        subtitle: 'CareBridge AI organizational report',
        headers: report.headers,
        rows: report.rows,
        filename: `carebridge-${current.key}-${report.generated_at || new Date().toISOString()}`
      })
      toast.success('PDF report downloaded.')
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }
  return (
    <Layout title="Reports">
      <PageHeader icon={IconFile} title="Reports" subtitle="Download PDF reports built from live records. Child records are never included, and every download is logged." />
      {types.error ? <ErrorState message={types.error} onRetry={types.reload} /> : types.loading && !types.data ? <CardSkeleton rows={3} /> : (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <div className="card divide-y divide-line" role="radiogroup" aria-label="Report type">
            {list.map((r) => (
              <label key={r.key} className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-teal-50/60">
                <input type="radio" name="report" checked={current?.key === r.key} onChange={() => setType(r.key)} />
                <span className="text-sm font-semibold text-ink">{r.label}</span>
              </label>
            ))}
            {(types.data?.unavailable || []).map((u) => <p key={u.key} className="px-4 py-3 text-xs text-ink-muted"><strong className="capitalize text-ink">{u.key.replace(/_/g, ' ')}</strong>: not available. {u.reason}</p>)}
          </div>
          {current && (
            <div className="card p-5">
              <h2 className="font-display text-base font-semibold text-ink">{current.label}</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {show('date_from') && <Field label="From date"><input className="field" type="date" value={f.date_from} onChange={set('date_from')} /></Field>}
                {show('date_to') && <Field label="To date"><input className="field" type="date" value={f.date_to} onChange={set('date_to')} /></Field>}
                {show('status') && <Field label="Status" hint={STATUS_HINT[current.key]}><input className="field" value={f.status} onChange={set('status')} placeholder="Any" /></Field>}
                {show('category') && <Field label="Category"><input className="field" value={f.category} onChange={set('category')} placeholder="Any" /></Field>}
                {show('organization_id') && <Field label="Organization ID"><input className="field" type="number" min="1" value={f.organization_id} onChange={set('organization_id')} placeholder="All" /></Field>}
              </div>
              {user?.role === 'organization' && <p className="mt-3 text-xs text-ink-muted">Reports include only your own organization&apos;s records.</p>}
              <div className="mt-5"><Button loading={busy} onClick={download}><IconPdf className="h-4 w-4" /> Download PDF</Button></div>
              {empty && <div className="mt-4"><EmptyState title="No report data found" text="No records matched these filters. Adjust the filters and try again." /></div>}
            </div>
          )}
        </div>
      )}
    </Layout>
  )
}
