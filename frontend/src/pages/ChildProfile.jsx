import { CAREER_ENABLED } from '../lib/features.js'
import React, { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../context/ToastContext.jsx'
import { useAsync } from '../hooks/useAsync.js'
import Layout from '../components/Layout.jsx'
import ChildForm from '../components/ChildForm.jsx'
import StatusBadge from '../components/StatusBadge.jsx'
import {
  Button,
  CardSkeleton,
  ConfirmDialog,
  ErrorState,
  PageHeader,
  Pill,
  formatDate
} from '../components/ui.jsx'
import { IconBriefcase, IconChildren, IconEdit, IconLock, IconTrash } from '../components/icons.jsx'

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

function ProfileSection({ title, children, privateInfo = false }) {
  return (
    <section className="card p-5">
      <h2 className="mb-4 flex items-center gap-2 font-display text-base font-semibold text-ink">
        {privateInfo && <IconLock className="h-4 w-4 text-amber-700" />}{title}
        {privateInfo && <span className="ml-auto text-[11px] font-medium text-amber-800">Confidential</span>}
      </h2>
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{children}</dl>
    </section>
  )
}

function ProfileField({ label, value }) {
  return <div><dt className="text-xs font-semibold text-ink-muted">{label}</dt><dd className="mt-1 text-sm font-medium text-ink">{value || '–'}</dd></div>
}

export default function ChildProfile() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const toast = useToast()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const child = useAsync(() => api.getChild(id), [id])
  const recs = useAsync(() => api.listRecommendations(id).catch(() => []), [id])
  const photos = useAsync(() => api.listChildPhotos(id), [id])
  const orgs = useAsync(() => api.listOrganizations(), [])
  const c = child.data
  const childName = c?.preferred_name || c?.full_name || c?.name || c?.child_name || `Child #${id}`

  const saveChild = async (body, photo) => {
    const dataBase64 = photo ? await fileAsBase64(photo) : null
    const saved = await api.updateChild(id, body)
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
        child.reload({ silent: true })
        return saved
      }
    }
    toast.success('Child profile updated.')
    child.reload({ silent: true })
    photos.reload({ silent: true })
    return saved
  }

  const removeChild = async () => {
    setDeleting(true)
    try {
      await api.deleteChild(id)
      toast.success('Child profile deleted.')
      navigate('/children')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setDeleting(false)
      setDeleteOpen(false)
    }
  }

  const openPhoto = async (documentId) => {
    try {
      const { url } = await api.getDocumentUrl(documentId)
      window.location.assign(url)
    } catch (err) {
      toast.error(err.message)
    }
  }

  const group = (items) => items.map(([label, value]) => <ProfileField key={label} label={label} value={value} />)

  return (
    <Layout title={c ? childName : 'Child profile'}>
      <PageHeader
        icon={IconChildren}
        title={c ? childName : 'Child profile'}
        subtitle="Private child information is accessible only to the responsible organization and authorized administrators."
        actions={
          <>
            {CAREER_ENABLED && <Link to={`/career-guidance?child=${id}`} className="btn-soft"><IconBriefcase className="h-4 w-4" />Career guidance</Link>}
            <Button variant="ghost" onClick={() => setEditOpen(true)} disabled={!c}><IconEdit className="h-4 w-4" />Edit profile</Button>
            <Button variant="ghost" className="text-red-700" onClick={() => setDeleteOpen(true)} disabled={!c}><IconTrash className="h-4 w-4" />Delete</Button>
          </>
        }
      />

      {child.error ? <ErrorState message={child.error} onRetry={child.reload} /> : child.loading ? <CardSkeleton rows={3} /> : c ? (
        <div className="space-y-5">
          <ProfileSection title="Basic child information">
            {group([
              ['Child ID', `#${c.id}`], ['Full name', c.full_name], ['Preferred name', c.preferred_name],
              ['Date of birth', formatDate(c.date_of_birth)], ['Age', c.age == null ? '–' : `${c.age} years`],
              ['Gender', c.gender?.replaceAll('_', ' ')], ['Current status', c.status]
            ])}
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold text-ink-muted">Profile photo</dt>
              {photos.error ? <p className="mt-1 text-sm text-red-700">{photos.error}</p> : photos.loading ? <p className="mt-1 text-sm text-ink-muted">Loading photo…</p> : photos.data?.documents?.length ? (
                <div className="mt-1 flex flex-wrap gap-2">{photos.data.documents.map((photo) => <Button key={photo.id} variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => openPhoto(photo.id)}>Download secure profile photo</Button>)}</div>
              ) : <p className="mt-1 text-sm text-ink-muted">No profile photo added.</p>}
            </div>
          </ProfileSection>

          <ProfileSection title="Organization and authorized contact">
            {group([
              ['Organization', c.organization_name], ['Admission date', formatDate(c.admission_date)],
              ['Guardian / authorized contact', c.guardian_name], ['Restricted contact number', c.guardian_contact],
              ['City', c.city], ['District', c.district], ['State', c.state]
            ])}
          </ProfileSection>

          <ProfileSection title="Educational information">
            {group([
              ['Education level', c.education_level], ['School name', c.school_name], ['Class / grade', c.grade],
              ['Academic performance', c.academic_performance], ['Learning strengths', c.learning_strengths],
              ['Subjects requiring support', c.subjects_requiring_support], ['Educational requirements', c.educational_requirements]
            ])}
          </ProfileSection>

          <ProfileSection title="Interests and skills">
            {group([
              ['Hobbies and interests', c.interests], ['General skills', c.skills], ['Special talents', c.special_talents],
              ['Technical skills', c.technical_skills], ['Sports and creative skills', c.sports_creative_skills],
              ['Career interests', c.career_interests]
            ])}
          </ProfileSection>

          <ProfileSection title="Health and well-being" privateInfo>
            {group([
              ['General health status', c.health_status], ['Dietary requirements', c.dietary_requirements],
              ['Allergies', c.allergies], ['Accessibility requirements', c.accessibility_requirements],
              ['Special support requirements', c.special_support_requirements]
            ])}
          </ProfileSection>

          <ProfileSection title="Support requirements">
            <div className="sm:col-span-2">
              <dt className="text-xs font-semibold text-ink-muted">Support categories</dt>
              <dd className="mt-2 flex flex-wrap gap-2">{c.support_categories?.length ? c.support_categories.map((category) => <Pill key={category}>{SUPPORT_LABELS[category] || category}</Pill>) : '–'}</dd>
            </div>
            {group([
              ['Description of required support', c.support_description], ['Priority', c.priority],
              ['Required resources', c.required_resources], ['Additional notes', c.additional_notes]
            ])}
          </ProfileSection>

          <section>
            <h2 className="mb-3 mt-8 font-display text-base font-semibold">Career recommendations</h2>
            {recs.loading ? <CardSkeleton rows={1} /> : !recs.data?.length ? (
              <div className="card p-6 text-sm text-ink-muted">No recommendations yet. {user?.role === 'admin' ? 'Open career guidance to generate them.' : ''}</div>
            ) : (
              <div className="space-y-3">{recs.data.map((recommendation) => (
                <div key={recommendation.recommendation_id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="flex flex-wrap gap-2">{recommendation.candidates.map((candidate) => <Pill key={candidate} tone={recommendation.feedback?.chosen_career === candidate ? 'green' : 'violet'}>{candidate}</Pill>)}</div>
                  <div className="flex items-center gap-3 text-xs text-ink-muted">{formatDate(recommendation.created_at)}<StatusBadge status={recommendation.feedback?.decision || 'suggested'} /></div>
                </div>
              ))}</div>
            )}
          </section>
        </div>
      ) : <ErrorState message="Child profile not found." />}

      <ChildForm open={editOpen} onClose={() => setEditOpen(false)} child={c} user={user} organizations={orgs.data || []} onSave={saveChild} />
      <ConfirmDialog open={deleteOpen} title="Delete child profile?" text="This permanently removes the child record. Profiles with linked career or support history cannot be deleted." confirmLabel="Delete profile" tone="danger" loading={deleting} onConfirm={removeChild} onCancel={() => setDeleteOpen(false)} />
    </Layout>
  )
}
