import React, { useEffect, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { Button } from './ui.jsx'
import { AdminProfileAvatar } from './AdminProfileCard.jsx'

const MAX_BYTES = 5 * 1024 * 1024
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i

export async function profilePhotoPayload(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('Could not read the selected photo.'))
    reader.readAsDataURL(file)
  })
  const extension = file.name.split('.').pop()?.toLowerCase()
  return {
    filename: file.name,
    content_type: file.type || (extension === 'webp' ? 'image/webp' : extension === 'png' ? 'image/png' : 'image/jpeg'),
    data_base64: String(dataUrl).split(',')[1],
  }
}

export default function AdminProfilePhotoField({ name, currentPhotoUrl, file, onFileChange, removePhoto, onRemoveChange }) {
  const input = useRef(null)
  const [savedImage, setSavedImage] = useState('')
  const [savedError, setSavedError] = useState('')
  const [filePreview, setFilePreview] = useState('')
  const [fileError, setFileError] = useState('')

  useEffect(() => {
    let active = true
    let objectUrl = ''
    setSavedImage('')
    setSavedError('')
    if (!currentPhotoUrl || removePhoto) return undefined
    api.fetchProtectedBlobUrl(currentPhotoUrl).then((url) => {
      objectUrl = url
      if (active) setSavedImage(url)
      else URL.revokeObjectURL(url)
    }).catch((error) => { if (active) setSavedError(error.message) })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [currentPhotoUrl, removePhoto])

  useEffect(() => {
    if (!file) {
      setFilePreview('')
      return undefined
    }
    const url = URL.createObjectURL(file)
    setFilePreview(url)
    return () => { if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url) }
  }, [file])

  const chooseFile = (event) => {
    const next = event.target.files?.[0]
    event.target.value = ''
    setFileError('')
    if (!next) return
    const hasSupportedType = (!next.type || ALLOWED_TYPES.has(next.type)) && ALLOWED_EXTENSIONS.test(next.name)
    if (!hasSupportedType) {
      setFileError('Choose a JPG, JPEG, PNG, or WebP image.')
      return
    }
    if (next.size > MAX_BYTES) {
      setFileError('Profile photos must be 5 MB or smaller.')
      return
    }
    onFileChange(next)
    onRemoveChange(false)
  }

  const photoUrl = filePreview || (removePhoto ? '' : savedImage)
  return (
    <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-4">
      <div className="flex items-center gap-4">
        <AdminProfileAvatar name={name} photoUrl={photoUrl} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">Profile photo</p>
          <p className="mt-0.5 text-xs text-ink-muted">Upload a JPG, JPEG, PNG, or WebP image up to 5 MB.</p>
          <input ref={input} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" className="sr-only" onChange={chooseFile} aria-label="Choose profile photo" />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="soft" className="px-3 py-1.5 text-xs" onClick={() => input.current?.click()}>
              {file || currentPhotoUrl ? 'Change photo' : 'Upload profile photo'}
            </Button>
            {file && <Button type="button" variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { onFileChange(null); setFileError('') }}>Remove selected</Button>}
            {!file && currentPhotoUrl && (
              <Button type="button" variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => onRemoveChange(!removePhoto)}>
                {removePhoto ? 'Keep current photo' : 'Remove photo'}
              </Button>
            )}
          </div>
        </div>
      </div>
      {removePhoto && <p className="mt-3 text-xs font-medium text-amber-700">The current photo will be removed when you save.</p>}
      {savedError && <p role="alert" className="mt-3 text-xs text-red-700">Could not load the saved profile photo: {savedError}</p>}
      {fileError && <p role="alert" className="mt-3 text-xs text-red-700">{fileError}</p>}
    </div>
  )
}
