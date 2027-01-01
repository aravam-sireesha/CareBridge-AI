import React, { useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { IconCalendar, IconEdit, IconHandshake, IconHeart, IconMapPin, IconMoreVertical, IconPeople, IconPhone, IconMail, IconTrash } from './icons.jsx'

export function profileInitials(name) {
  return (name || '?').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export function AdminProfileAvatar({ name, photoUrl, size = 'large' }) {
  const [image, setImage] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    let objectUrl = ''
    setImage('')
    setFailed(false)
    if (!photoUrl) return undefined
    if (photoUrl.startsWith('blob:')) {
      setImage(photoUrl)
      return undefined
    }
    api.fetchProtectedBlobUrl(photoUrl).then((url) => {
      objectUrl = url
      if (active) setImage(url)
      else URL.revokeObjectURL(url)
    }).catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
      if (objectUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl)
    }
  }, [photoUrl])

  const dimensions = size === 'small' ? 'h-11 w-11 text-sm' : 'h-[4.5rem] w-[4.5rem] text-lg'
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden rounded-full border border-white bg-stone-100 font-semibold text-stone-600 shadow-sm ${dimensions}`}
      role={failed ? 'img' : undefined} aria-label={failed ? `Photo unavailable for ${name}` : undefined}>
      {image ? <img className="h-full w-full object-cover" src={image} alt={`${name} profile`} /> : (
        <span aria-hidden="true">{profileInitials(name)}</span>
      )}
    </div>
  )
}

export default function AdminProfileCard({ type, profile, favorite, onFavorite, onView, onEdit, onDelete }) {
  const volunteer = type === 'volunteer'
  const accent = volunteer
    ? { badge: 'bg-violet-50 text-violet-700', icon: 'text-violet-600', action: 'text-violet-700 hover:bg-violet-50' }
    : { badge: 'bg-emerald-50 text-emerald-700', icon: 'text-emerald-700', action: 'text-emerald-700 hover:bg-emerald-50' }
  const RoleIcon = volunteer ? IconPeople : IconHandshake
  const interests = volunteer ? profile.interests : profile.preferences
  return (
    <article className="card flex min-h-[23rem] flex-col rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <AdminProfileAvatar name={profile.name} photoUrl={profile.profile_photo_url} />
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => onFavorite(profile.id)} aria-label={`${favorite ? 'Remove' : 'Add'} ${profile.name} ${favorite ? 'from' : 'to'} favourites`}
            aria-pressed={favorite} className={`grid h-9 w-9 place-items-center rounded-full border transition ${favorite ? 'border-rose-200 bg-rose-50 text-rose-600' : 'border-stone-200 text-stone-500 hover:bg-rose-50 hover:text-rose-600'}`}>
            <IconHeart className="h-4 w-4" />
          </button>
          <details className="group relative">
            <summary aria-label={`Actions for ${profile.name}`} className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full border border-stone-200 text-stone-500 hover:bg-stone-50 [&::-webkit-details-marker]:hidden">
              <IconMoreVertical className="h-4 w-4" />
            </summary>
            <div className="absolute right-0 top-10 z-20 w-36 rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
              <button type="button" onClick={onEdit} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-stone-700 hover:bg-stone-50"><IconEdit className="h-4 w-4" />Edit</button>
              <button type="button" onClick={onDelete} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-red-700 hover:bg-red-50"><IconTrash className="h-4 w-4" />Delete</button>
            </div>
          </details>
        </div>
      </div>

      <div className="mt-4">
        <h2 className="truncate font-display text-lg font-semibold text-ink" title={profile.name}>{profile.name}</h2>
        <span className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${accent.badge}`}>
          <RoleIcon className="h-3.5 w-3.5" />{volunteer ? 'Volunteer' : 'Donor'}
        </span>
      </div>

      <div className="mt-3 space-y-2 text-xs text-ink-muted">
        <p className="flex min-h-5 items-center gap-2"><IconMapPin className={`h-4 w-4 shrink-0 ${accent.icon}`} /><span className="truncate">{profile.location || 'Location not added'}</span></p>
        {profile.contact && <p className="flex min-h-5 items-center gap-2"><IconPhone className={`h-4 w-4 shrink-0 ${accent.icon}`} /><span className="truncate">{profile.contact}</span></p>}
        {profile.email && <p className="flex min-h-5 items-center gap-2"><IconMail className={`h-4 w-4 shrink-0 ${accent.icon}`} /><span className="truncate">{profile.email}</span></p>}
        {volunteer && <p className="flex min-h-5 items-center gap-2"><IconCalendar className={`h-4 w-4 shrink-0 ${accent.icon}`} /><span className="truncate">{profile.availability || 'Availability not stated'}</span></p>}
      </div>

      <div className="my-3 border-t border-stone-200" />
      <div className="min-h-[4.25rem] flex-1">
        <p className="line-clamp-2 text-sm leading-5 text-stone-600">{profile.description || 'No description provided yet.'}</p>
        {interests && <p className="mt-2 line-clamp-1 text-xs text-stone-500"><span className="font-semibold text-stone-600">{volunteer ? 'Skills & interests' : 'Interests'}:</span> {interests}{volunteer && profile.skills ? ` · ${profile.skills}` : ''}</p>}
        {!interests && volunteer && profile.skills && <p className="mt-2 line-clamp-1 text-xs text-stone-500"><span className="font-semibold text-stone-600">Skills:</span> {profile.skills}</p>}
        {!interests && !profile.skills && !volunteer && profile.gifts > 0 && <p className="mt-2 text-xs text-stone-500">{profile.gifts} previous contribution{profile.gifts === 1 ? '' : 's'}</p>}
      </div>
      <p className="mb-3 truncate text-xs text-stone-400">{profile.organization_name || (volunteer ? 'Platform volunteer' : 'Platform donor')}</p>
      <button type="button" onClick={onView} className={`w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm font-semibold text-stone-700 transition hover:border-current ${accent.action}`}>View Profile</button>
    </article>
  )
}
