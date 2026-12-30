import React, { useEffect, useState } from 'react'
import { Button, Field, Modal } from './ui.jsx'
import { IconBook, IconBuilding, IconCalendar, IconChildren, IconLock, IconNeeds, IconSpark } from './icons.jsx'

const SUPPORT_CATEGORIES = [
  ['food_nutrition', 'Food and Nutrition'],
  ['education', 'Education'],
  ['medical_assistance', 'Medical Assistance'],
  ['clothing', 'Clothing'],
  ['books_stationery', 'Books and Stationery'],
  ['laptop_digital_learning', 'Laptop and Digital Learning'],
  ['transportation', 'Transportation'],
  ['career_guidance', 'Career Guidance'],
  ['other_support', 'Other Support']
]

const EDUCATION_LEVELS = [
  'Early childhood', 'Primary', 'Middle school', 'Secondary', 'Higher secondary',
  'College / University', 'Vocational training', 'Not enrolled', 'Other'
]

const blankForm = () => ({
  full_name: '', preferred_name: '', date_of_birth: '', gender: '', status: 'active',
  admission_date: '', guardian_name: '', guardian_contact: '', city: '', district: '', state: '',
  education_level: '', school_name: '', grade: '', academic_performance: '',
  learning_strengths: '', subjects_requiring_support: '', educational_requirements: '',
  interests: '', skills: '', special_talents: '', technical_skills: '',
  sports_creative_skills: '', career_interests: '', health_status: '',
  dietary_requirements: '', allergies: '', accessibility_requirements: '',
  special_support_requirements: '', support_categories: [], support_description: '',
  priority: 'medium', required_resources: '', additional_notes: ''
})

const dateInput = (value) => value ? String(value).slice(0, 10) : ''

function ageFromBirthDate(value) {
  if (!value) return ''
  const [year, month, day] = value.split('-').map(Number)
  const now = new Date()
  return now.getFullYear() - year - (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day) ? 1 : 0)
}

function IconHeading({ icon: Icon, children }) {
  return <h3 className="mb-3 flex items-center gap-2 border-b border-line pb-2 font-display text-sm font-semibold text-ink"><Icon className="h-4 w-4 text-teal-700" />{children}</h3>
}

export default function ChildForm({ open, onClose, child, user, organizations = [], onSave }) {
  const [form, setForm] = useState(blankForm)
  const [photo, setPhoto] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setForm({ ...blankForm(), ...child, date_of_birth: dateInput(child?.date_of_birth), admission_date: dateInput(child?.admission_date), support_categories: child?.support_categories || [] })
    setPhoto(null)
    setError('')
  }, [open, child])

  const set = (key) => (event) => setForm((value) => ({ ...value, [key]: event.target.value }))
  const toggleCategory = (category) => setForm((current) => ({
    ...current,
    support_categories: current.support_categories.includes(category)
      ? current.support_categories.filter((item) => item !== category)
      : [...current.support_categories, category]
  }))

  const submit = async (event) => {
    event.preventDefault()
    if (photo && photo.size > 20 * 1024 * 1024) {
      setError('The selected photo must be 20 MB or smaller.')
      return
    }
    setSaving(true)
    setError('')
    const body = Object.fromEntries(Object.entries(form).filter(([key]) => key !== 'age' && key !== 'id' && key !== 'org_id' && key !== 'organization_name'))
    for (const [key, value] of Object.entries(body)) {
      if (typeof value === 'string') body[key] = value.trim() || null
    }
    body.support_categories = form.support_categories
    if (user?.role === 'admin') body.org_id = Number(form.org_id)
    try {
      await onSave(body, photo)
      onClose()
    } catch (err) {
      setError(err.message || 'The profile could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const textarea = (label, key, placeholder = '') => (
    <Field label={label} key={key}>
      <textarea className="field min-h-[76px] resize-y" value={form[key] || ''} onChange={set(key)} maxLength={4000} placeholder={placeholder} />
    </Field>
  )

  return (
    <Modal open={open} onClose={saving ? undefined : onClose} title={child ? 'Edit child profile' : 'Add a child'} subtitle="Profile information is visible only to authorized administrators and the child's organization." wide>
      <form onSubmit={submit} className="space-y-6">
        <section>
          <IconHeading icon={IconChildren}>Basic child information</IconHeading>
          {child && <p className="mb-3 text-xs text-ink-muted">Child ID: <span className="font-semibold text-ink">#{child.id}</span></p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name (required)">
              <input className="field" required maxLength={200} value={form.full_name || ''} onChange={set('full_name')} autoComplete="off" />
            </Field>
            <Field label="Preferred name (optional)">
              <input className="field" maxLength={100} value={form.preferred_name || ''} onChange={set('preferred_name')} />
            </Field>
            <Field label="Date of birth (required)">
              <input className="field" type="date" required={!child || !!child.date_of_birth} max={new Date().toISOString().slice(0, 10)} value={form.date_of_birth || ''} onChange={set('date_of_birth')} />
            </Field>
            <Field label="Age (calculated from date of birth)">
              <input className="field bg-bg text-ink-muted" value={ageFromBirthDate(form.date_of_birth) === '' ? '' : `${ageFromBirthDate(form.date_of_birth)} years`} readOnly aria-label="Calculated age" />
            </Field>
            <Field label="Gender">
              <select className="field" value={form.gender || ''} onChange={set('gender')}>
                <option value="">Select…</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </Field>
            <Field label="Current status">
              <select className="field" required value={form.status || 'active'} onChange={set('status')}>
                <option value="active">Active</option><option value="inactive">Inactive</option><option value="reunited">Reunited</option><option value="transferred">Transferred</option>
              </select>
            </Field>
            <Field label="Profile photo (optional)" hint="Private image upload. JPEG, PNG or WebP; maximum size depends on server upload settings.">
              <input className="field file:mr-3 file:rounded-md file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:font-semibold file:text-teal-700" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPhoto(event.target.files?.[0] || null)} />
            </Field>
            <p className="self-end text-xs text-ink-muted">{photo ? photo.name : 'No new photo selected.'}{child && <span className="block">Select a photo to replace/add a profile image.</span>}</p>
          </div>
        </section>

        <section>
          <IconHeading icon={IconBuilding}>Organization and authorized contact</IconHeading>
          <div className="grid gap-4 sm:grid-cols-2">
            {user?.role === 'admin' ? (
              <Field label="Organization (required)">
                <select className="field" required value={form.org_id || ''} onChange={set('org_id')}>
                  <option value="">Select organization…</option>{organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
                </select>
              </Field>
            ) : (
              <Field label="Organization">
                <input className="field bg-bg" value={organizations.find((org) => org.id === user?.organization_id)?.name || 'Your organization'} readOnly />
              </Field>
            )}
            <Field label="Admission date"><input className="field" type="date" max={new Date().toISOString().slice(0, 10)} value={form.admission_date || ''} onChange={set('admission_date')} /></Field>
            <Field label="Guardian / authorized contact name"><input className="field" maxLength={200} value={form.guardian_name || ''} onChange={set('guardian_name')} /></Field>
            <Field label="Contact number (restricted)" hint="Only authorized administrators and this child's organization can access this number.">
              <input className="field" type="tel" maxLength={50} autoComplete="off" value={form.guardian_contact || ''} onChange={set('guardian_contact')} />
            </Field>
            <Field label="City"><input className="field" maxLength={100} value={form.city || ''} onChange={set('city')} /></Field>
            <Field label="District"><input className="field" maxLength={100} value={form.district || ''} onChange={set('district')} /></Field>
            <Field label="State"><input className="field" maxLength={100} value={form.state || ''} onChange={set('state')} /></Field>
          </div>
        </section>

        <section>
          <IconHeading icon={IconBook}>Educational information</IconHeading>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Current education level">
              <select className="field" value={form.education_level || ''} onChange={set('education_level')}>
                <option value="">Select…</option>{EDUCATION_LEVELS.map((level) => <option key={level}>{level}</option>)}
              </select>
            </Field>
            <Field label="School name (optional)"><input className="field" maxLength={200} value={form.school_name || ''} onChange={set('school_name')} /></Field>
            <Field label="Class / grade"><input className="field" maxLength={80} value={form.grade || ''} onChange={set('grade')} /></Field>
            {textarea('Academic performance', 'academic_performance')}
            {textarea('Learning strengths', 'learning_strengths')}
            {textarea('Subjects requiring support', 'subjects_requiring_support')}
            {textarea('Educational requirements', 'educational_requirements')}
          </div>
        </section>

        <section>
          <IconHeading icon={IconSpark}>Interests and skills</IconHeading>
          <div className="grid gap-4 sm:grid-cols-2">
            {textarea('Hobbies and interests', 'interests')}
            {textarea('General skills', 'skills')}
            {textarea('Special talents', 'special_talents')}
            {textarea('Technical skills', 'technical_skills')}
            {textarea('Sports and creative skills', 'sports_creative_skills')}
            {textarea('Career interests', 'career_interests')}
          </div>
        </section>

        <section className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
          <IconHeading icon={IconLock}>Health and well-being (optional and confidential)</IconHeading>
          <p className="mb-4 text-xs text-ink-muted">Share only information needed to support the child. These fields are not included in child lists and are never available to donors or volunteers.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {textarea('General health status', 'health_status')}
            {textarea('Dietary requirements', 'dietary_requirements')}
            {textarea('Allergies (optional)', 'allergies')}
            {textarea('Accessibility requirements', 'accessibility_requirements')}
            {textarea('Special support requirements', 'special_support_requirements')}
          </div>
        </section>

        <section>
          <IconHeading icon={IconNeeds}>Child support requirements</IconHeading>
          <fieldset>
            <legend className="mb-2 text-[13px] font-semibold text-ink">Support categories (select all that apply)</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {SUPPORT_CATEGORIES.map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm text-ink">
                  <input type="checkbox" checked={form.support_categories.includes(value)} onChange={() => toggleCategory(value)} className="accent-teal-700" />{label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Priority">
              <select className="field" required value={form.priority || 'medium'} onChange={set('priority')}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
              </select>
            </Field>
            {textarea('Description of required support', 'support_description')}
            {textarea('Required resources', 'required_resources')}
            {textarea('Additional notes', 'additional_notes')}
          </div>
        </section>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-line bg-white py-3">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving}><IconCalendar className="h-4 w-4" />{child ? 'Save changes' : 'Save child profile'}</Button>
        </div>
      </form>
    </Modal>
  )
}
