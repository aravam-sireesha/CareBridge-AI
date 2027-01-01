import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAsync } from '../hooks/useAsync.js'
import StatusBadge from './StatusBadge.jsx'
import LiveMap from './map/LiveMap.jsx'
import MapLegend from './MapLegend.jsx'
import { EmptyState, ErrorState, Pill, Skeleton } from './ui.jsx'
import { IconPin, IconArrowRight } from './icons.jsx'
import { nearbyNeedMarkers } from '../lib/mapLayers.js'
import { describeAccuracy, describeGeoError, geolocationSupport, getCurrentPosition } from '../lib/geo.js'

const RADII = [5, 10, 25, 50]
const KEY = [
  { kind: 'me', label: 'You' }, { kind: 'need-critical', label: 'Critical' }, { kind: 'need-high', label: 'High' },
  { kind: 'need-medium', label: 'Medium' }, { kind: 'need-low', label: 'Low' }
]

/** Open needs from verified organizations near the position the signed-in donor or volunteer chose to share, as a list or on a map. */
export default function NearbyNeeds() {
  const [radius, setRadius] = useState(null) // null = the server's default (a volunteer's own travel range, else the default)
  const [view, setView] = useState('list')
  const [selectedId, setSelectedId] = useState(null)
  const [shareState, setShareState] = useState('not_shared')
  const [shareError, setShareError] = useState('')
  const [reading, setReading] = useState(null)
  const [busy, setBusy] = useState(false)
  const location = useAsync(() => api.getMyLocation(), [])
  const { data, loading, error, reload } = useAsync(() => api.nearbyNeeds(radius), [radius])
  const markers = useMemo(() => nearbyNeedMarkers(data), [data])
  const rings = useMemo(() => (data?.located && data.origin ? [{ id: 'reach', lat: data.origin.lat, lon: data.origin.lon, radiusKm: data.radius_km }] : []), [data])

  useEffect(() => {
    if (location.data?.has_location) setShareState('shared')
  }, [location.data?.has_location])

  const shareLocation = async () => {
    const support = geolocationSupport()
    if (!support.available) {
      setShareState('unavailable')
      setShareError(support.reason)
      return
    }
    setBusy(true)
    setShareState('requesting')
    setShareError('')
    try {
      const pos = await getCurrentPosition({ highAccuracy: true, timeout: 20000, maximumAge: 10000 })
      await api.saveMyLocation({
        latitude: pos.latitude,
        longitude: pos.longitude,
      })
      setReading({
        accuracy: pos.accuracy,
        timestamp: pos.timestamp,
      })
      setShareState('shared')
      await Promise.all([
        location.reload({ silent: true }),
        reload({ silent: true }),
      ])
    } catch (e) {
      const denied = e && e.code === 1
      const timedOut = e && e.code === 3
      const unavailable = e && e.code === 2
      setShareState(denied ? 'not_shared' : unavailable || timedOut ? 'unavailable' : 'not_shared')
      setShareError(describeGeoError(e))
    } finally {
      setBusy(false)
    }
  }

  const stopSharing = async () => {
    setBusy(true)
    setShareError('')
    try {
      await api.clearMyLocation(false)
      setReading(null)
      setShareState('stopped')
      await Promise.all([
        location.reload({ silent: true }),
        reload({ silent: true }),
      ])
    } catch (e) {
      setShareError(e.message || 'Could not stop location sharing.')
      setShareState('unavailable')
    } finally {
      setBusy(false)
    }
  }

  if (loading && !data) return <div className="card space-y-3 p-4"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
  if (error && !data) return <ErrorState message={error} onRetry={reload} />

  if (!data?.located) {
    return (
      <div className="card p-3">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary" onClick={shareLocation} disabled={busy}>
            {shareState === 'requesting' ? 'Requesting location…' : shareState === 'shared' ? 'Refresh my location' : 'Share my location'}
          </button>
          {(shareState === 'shared' || shareState === 'stopped') && (
            <button type="button" className="btn-soft" onClick={stopSharing} disabled={busy || shareState === 'stopped'}>Stop sharing location</button>
          )}
        </div>
        {shareState === 'requesting' && <p className="mb-3 text-xs text-ink-muted" role="status">Requesting permission from your browser…</p>}
        {shareState === 'shared' && <p className="mb-3 text-xs text-teal-700" role="status">
          Location shared{reading?.accuracy ? ` · ${describeAccuracy(reading.accuracy)}` : ''}{reading?.timestamp ? ` · updated ${new Date(reading.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}.
        </p>}
        {shareState === 'stopped' && <p className="mb-3 text-xs text-ink-muted" role="status">Sharing stopped. Your saved location has been removed.</p>}
        {shareError && <p className="mb-3 text-xs text-red-700" role="alert">{shareError}</p>}
        <EmptyState icon={IconPin} title={shareState === 'stopped' ? 'Location sharing stopped' : 'Share your location to see needs near you'}
          text={data?.message || 'It is optional, and you can remove it at any time.'} />
      </div>
    )
  }

  const shown = data.radius_km
  const selected = data.needs.find((n) => `need-${n.need_id}` === selectedId)
  return (
    <div className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm text-ink-muted">Within <strong className="text-ink">{shown} km</strong> of your saved location</p>
          {reading && <p className="mt-1 text-xs text-ink-muted">
            Accuracy: {describeAccuracy(reading.accuracy)} · recorded {new Date(reading.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-ghost" onClick={shareLocation} disabled={busy}>{busy ? 'Updating…' : 'Refresh location'}</button>
          <button type="button" className="btn-soft" onClick={stopSharing} disabled={busy}>Stop sharing</button>
          <div className="cbm-switch" role="group" aria-label="Show needs as">
            <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
            <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</button>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-ink-muted">
            Search radius
            <select className="rounded-lg border border-line bg-white px-2 py-1 text-xs font-semibold text-ink" value={radius ?? ''} onChange={(e) => setRadius(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Default ({shown} km)</option>
              {RADII.map((r) => <option key={r} value={r}>{r} km</option>)}
            </select>
          </label>
        </div>
      </div>

      {view === 'map' && (
        <div className="mb-3">
          <LiveMap markers={markers} rings={rings} lines={[]} height={340} ariaLabel="Needs near you" selectedId={selectedId}
            onSelect={(m) => m.needId && setSelectedId((cur) => (cur === m.id ? null : m.id))} />
          <MapLegend items={KEY} />
          <p className="mt-1 text-xs text-ink-muted">The dashed ring is your search radius. Need pins are placed to within about 1 km of the organization, not at its door. Select a pin for details.</p>
          {selected && (
            <Link to={`/needs?open=${selected.need_id}`} className="group mt-2 flex items-center gap-3 rounded-xl border border-line p-3" aria-label={`Open need: ${selected.title || selected.category || 'Need'}`}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{selected.title || selected.category || 'Need'}</span>
                <span className="block truncate text-xs text-ink-muted">{selected.organization_name || 'Organization'}{selected.quantity != null ? ` · ${selected.quantity} needed` : ''}</span>
              </span>
              {selected.urgency && <StatusBadge status={selected.urgency} />}
              <Pill tone="teal">{selected.distance_label}</Pill>
              <IconArrowRight className="h-4 w-4 text-ink-muted group-hover:text-teal-700" />
            </Link>
          )}
        </div>
      )}

      {data.needs.length === 0 ? (
        <EmptyState icon={IconPin} title="No open needs in this area" text="Try a wider radius. Needs appear here once a verified organization posts them." />
      ) : (
        <ul className={`divide-y divide-line ${view === 'map' ? 'hidden' : ''}`}>
          {data.needs.map((n) => (
            <li key={n.need_id}>
              <Link to={`/needs?open=${n.need_id}`} className="group flex items-center gap-3 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700"><IconPin className="h-[18px] w-[18px]" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{n.title || n.category || 'Need'}</span>
                  <span className="block truncate text-xs text-ink-muted">{n.organization_name || 'Organization'}{n.quantity != null ? ` · ${n.quantity} needed` : ''}</span>
                </span>
                {n.urgency && <StatusBadge status={n.urgency} />}
                <Pill tone="teal">{n.distance_label}</Pill>
                <IconArrowRight className="h-4 w-4 text-ink-muted group-hover:text-teal-700" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data.note && <p className="mt-3 text-xs text-ink-muted">{data.note}</p>}
    </div>
  )
}
