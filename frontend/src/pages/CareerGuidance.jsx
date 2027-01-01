import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client.js'
import { useToast } from '../context/ToastContext.jsx'
import Layout from '../components/Layout.jsx'
import {
  Button, CardSkeleton, EmptyState, ErrorState, Field, PageHeader, Pill, Section, formatDate
} from '../components/ui.jsx'
import {
  IconAI, IconBook, IconBriefcase, IconChart, IconChildren, IconPeople
} from '../components/icons.jsx'

const CAREER_INTERESTS = [
  'Arts and design', 'Business and entrepreneurship', 'Education', 'Environment and agriculture',
  'Health and wellbeing', 'Science and technology', 'Skilled trades', 'Public service'
]

const FEATURES = [
  { key: 'assessment', label: 'Career Assessment', description: 'Capture interests, strengths and aspirations.', icon: IconBriefcase },
  { key: 'recommendations', label: 'Career Recommendations', description: 'Explore explainable pathways matched to the saved assessment.', icon: IconAI },
  { key: 'skills', label: 'Skills Development', description: 'Set learning goals and follow progress.', icon: IconChart },
  { key: 'mentors', label: 'Mentor Support', description: 'Connect with a registered volunteer mentor.', icon: IconPeople },
  { key: 'resources', label: 'Learning Resources', description: 'Share useful courses, videos and websites.', icon: IconBook }
]

const splitValues = (value) => value.split(',').map((item) => item.trim()).filter(Boolean)

const childLabel = (child) => child.name || child.child_name || child.full_name || `Child #${child.id}`

function InterestAssessment({ assessments, onSubmit }) {
  const [interests, setInterests] = useState([])
  const [strengths, setStrengths] = useState('')
  const [activities, setActivities] = useState('')
  const [educationLevel, setEducationLevel] = useState('')
  const [aspirations, setAspirations] = useState('')
  const [saving, setSaving] = useState(false)

  const toggleInterest = (interest) => {
    setInterests((selected) => selected.includes(interest)
      ? selected.filter((item) => item !== interest)
      : [...selected, interest])
  }

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const saved = await onSubmit({
        interests,
        strengths: splitValues(strengths),
        preferred_activities: splitValues(activities),
        education_level: educationLevel.trim() || undefined,
        aspirations: aspirations.trim() || undefined
      })
      if (!saved) return
      setInterests([])
      setStrengths('')
      setActivities('')
      setEducationLevel('')
      setAspirations('')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <form className="card space-y-4 p-5" onSubmit={submit}>
        <div>
          <h2 className="font-display text-base font-semibold text-ink">Career interest assessment</h2>
          <p className="mt-1 text-sm text-ink-muted">Record the child’s stated interests and preferences. There are no right or wrong answers.</p>
        </div>
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold text-ink">Areas of interest</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {CAREER_INTERESTS.map((interest) => (
              <label key={interest} className="flex items-center gap-2 rounded-xl border border-line p-3 text-sm text-ink">
                <input type="checkbox" checked={interests.includes(interest)} onChange={() => toggleInterest(interest)} />
                {interest}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Strengths" hint="Separate items with commas.">
          <input className="field" value={strengths} onChange={(event) => setStrengths(event.target.value)} maxLength={1000} placeholder="For example: problem solving, teamwork" required />
        </Field>
        <Field label="Preferred activities" hint="Separate items with commas.">
          <input className="field" value={activities} onChange={(event) => setActivities(event.target.value)} maxLength={1000} placeholder="Activities the child enjoys" required />
        </Field>
        <Field label="Current education or training level">
          <input className="field" value={educationLevel} onChange={(event) => setEducationLevel(event.target.value)} maxLength={100} />
        </Field>
        <Field label="Aspirations or notes">
          <textarea className="field min-h-24" value={aspirations} onChange={(event) => setAspirations(event.target.value)} maxLength={2000} />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={saving} disabled={!interests.length}>Save assessment</Button>
        </div>
      </form>

      <Section title="Saved assessments">
        {!assessments.length ? <EmptyState title="No assessment saved yet" text="Completed assessments for this child will appear here." /> : (
          <div className="space-y-3">
            {assessments.map((assessment) => (
              <article key={assessment.id} className="card p-4">
                <p className="text-xs font-medium text-ink-muted">{formatDate(assessment.created_at)}</p>
                <div className="mt-3 flex flex-wrap gap-2">{assessment.interests.map((value) => <Pill key={value}>{value}</Pill>)}</div>
                <p className="mt-3 text-sm"><strong>Strengths:</strong> {assessment.strengths.join(', ')}</p>
                <p className="mt-1 text-sm"><strong>Enjoyed activities:</strong> {assessment.preferred_activities.join(', ')}</p>
                {assessment.education_level && <p className="mt-1 text-sm"><strong>Education:</strong> {assessment.education_level}</p>}
                {assessment.aspirations && <p className="mt-2 whitespace-pre-wrap text-sm text-ink-muted">{assessment.aspirations}</p>}
              </article>
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}

function RecommendationCard({ item, onReview, onCreateGoals, onDiscuss, mentor, onOpenMentors }) {
  const [reviewNotes, setReviewNotes] = useState(item.review_notes || '')
  const [reviewing, setReviewing] = useState(false)
  const [creatingGoals, setCreatingGoals] = useState(false)
  const [scheduledAt, setScheduledAt] = useState('')
  const [scheduling, setScheduling] = useState(false)
  const [scheduleError, setScheduleError] = useState('')

  useEffect(() => { setReviewNotes(item.review_notes || '') }, [item.review_notes])

  const review = async (reviewStatus) => {
    setReviewing(true)
    try {
      await onReview(item.recommendation_id, { review_status: reviewStatus, review_notes: reviewNotes })
    } finally {
      setReviewing(false)
    }
  }

  const saveNotes = async (event) => {
    event.preventDefault()
    setReviewing(true)
    try {
      await onReview(item.recommendation_id, { review_notes: reviewNotes })
    } finally {
      setReviewing(false)
    }
  }

  const createGoals = async () => {
    setCreatingGoals(true)
    try { await onCreateGoals(item.recommendation_id) } finally { setCreatingGoals(false) }
  }

  const scheduleDiscussion = async (event) => {
    event.preventDefault()
    const date = new Date(scheduledAt)
    if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
      setScheduleError('Choose a future date and time.')
      return
    }
    setScheduleError('')
    setScheduling(true)
    try {
      const saved = await onDiscuss({
        scheduled_at: date.toISOString(),
        duration_minutes: 30,
        agenda: `Discuss the approved career pathway: ${item.title}`
      })
      if (saved) setScheduledAt('')
    } finally {
      setScheduling(false)
    }
  }

  const resources = [...(item.learning_resources || []), ...(item.official_information_sources || [])]
    .filter((resource, index, list) => resource.url && list.findIndex((other) => other.url === resource.url) === index)

  return (
    <article className="card space-y-5 p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-ink">{item.title}</h2>
            <Pill tone={item.review_status === 'approved' ? 'green' : item.review_status === 'rejected' ? 'gray' : 'sky'}>
              {item.review_status.replace('_', ' ')}
            </Pill>
            {item.goals_created && <Pill tone="green">Goals created</Pill>}
          </div>
          <p className="mt-1 text-sm text-ink-muted">{item.category} · Exploratory match</p>
        </div>
        <Pill tone="sky">{item.score} match points</Pill>
      </header>

      <div>
        <p className="text-sm leading-relaxed text-ink">{item.description}</p>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.match_explanation}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(item.matching_factors || []).map((factor, index) => (
            <Pill key={`${factor.type}-${factor.evidence}-${index}`}>{factor.type.replaceAll('_', ' ')}: {factor.evidence}</Pill>
          ))}
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <section>
          <h3 className="text-sm font-semibold text-ink">Skills to explore</h3>
          <div className="mt-2 flex flex-wrap gap-2">{(item.skills_to_develop || []).map((skill) => <Pill key={skill} tone="sky">{skill}</Pill>)}</div>
          <h3 className="mt-4 text-sm font-semibold text-ink">Skills commonly used</h3>
          <div className="mt-2 flex flex-wrap gap-2">{(item.required_skills || []).map((skill) => <Pill key={skill}>{skill}</Pill>)}</div>
        </section>
        <section>
          <h3 className="text-sm font-semibold text-ink">Education pathways to investigate</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">
            {(item.education_pathways || []).map((pathway) => <li key={pathway}>{pathway}</li>)}
          </ul>
          <p className="mt-2 text-xs text-ink-muted">These are exploratory options, not eligibility requirements. Confirm current local pathways with a qualified advisor.</p>
        </section>
      </div>

      <section>
        <h3 className="text-sm font-semibold text-ink">Beginner learning roadmap</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-ink-muted">
          {(item.beginner_roadmap || []).map((step, index) => <li key={`${index}-${step}`}>{step}</li>)}
        </ol>
      </section>

      {!!resources.length && (
        <section>
          <h3 className="text-sm font-semibold text-ink">Curated learning and information sources</h3>
          <ul className="mt-2 space-y-2">
            {resources.map((resource) => (
              <li key={resource.url}>
                <a className="font-medium text-teal-700 underline decoration-teal-200 underline-offset-2" href={resource.url} target="_blank" rel="noopener noreferrer">{resource.title}</a>
                {resource.description && <p className="text-xs text-ink-muted">{resource.description}</p>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-muted">An organization or mentor should review resource suitability and current details before sharing.</p>
        </section>
      )}

      {!!item.alternative_careers?.length && (
        <section>
          <h3 className="text-sm font-semibold text-ink">Related pathways to explore</h3>
          <div className="mt-2 flex flex-wrap gap-2">{item.alternative_careers.map((career) => <Pill key={career}>{career}</Pill>)}</div>
        </section>
      )}

      <form className="rounded-xl border border-line p-4" onSubmit={saveNotes}>
        <h3 className="text-sm font-semibold text-ink">Organization review</h3>
        <Field label="Review notes" hint="Optional; keep notes focused on the child's interests and support needs.">
          <textarea className="field min-h-20" value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} maxLength={2000} />
        </Field>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <Button type="submit" variant="soft" loading={reviewing}>Save notes</Button>
          <Button type="button" variant="soft" disabled={reviewing} onClick={() => review('rejected')}>Reject</Button>
          <Button type="button" disabled={reviewing} onClick={() => review('approved')}>Approve</Button>
        </div>
        {item.reviewed_at && <p className="mt-2 text-right text-xs text-ink-muted">Reviewed {formatDate(item.reviewed_at)}</p>}
      </form>

      {item.review_status === 'approved' && (
        <div className="grid gap-4 border-t border-line pt-4 md:grid-cols-2">
          <section>
            <h3 className="text-sm font-semibold text-ink">Create skill development goals</h3>
            <p className="mt-1 text-sm text-ink-muted">Add the roadmap steps to this child's existing Skills Development tracker.</p>
            <Button className="mt-3" type="button" variant={item.goals_created ? 'soft' : 'primary'} loading={creatingGoals} disabled={item.goals_created} onClick={createGoals}>
              {item.goals_created ? 'Goals already created' : 'Create skill goals'}
            </Button>
          </section>
          <section>
            <h3 className="text-sm font-semibold text-ink">Discuss this pathway with the child</h3>
            {mentor ? (
              <form className="mt-2 space-y-2" onSubmit={scheduleDiscussion}>
                <Field label="Mentor discussion date and time">
                  <input className="field" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} required />
                </Field>
                {scheduleError && <p role="alert" className="text-sm text-red-700">{scheduleError}</p>}
                <Button type="submit" variant="soft" loading={scheduling}>Schedule mentor discussion</Button>
              </form>
            ) : (
              <div className="mt-2">
                <p className="text-sm text-ink-muted">Assign a mentor first. The scheduled session is recorded in Mentor Support.</p>
                <Button type="button" className="mt-2" variant="soft" onClick={onOpenMentors}>Open Mentor Support</Button>
              </div>
            )}
          </section>
        </div>
      )}
    </article>
  )
}

function CareerRecommendations({ assessments, recommendations, onGenerate, onRefresh, onReview, onCreateGoals, onDiscuss, mentor, onOpenAssessment, onOpenMentors }) {
  const [category, setCategory] = useState('')
  const [generating, setGenerating] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const categories = [...new Set(recommendations.map((item) => item.category))].sort()
  const visible = category ? recommendations.filter((item) => item.category === category) : recommendations

  const generate = async () => {
    setGenerating(true)
    try { await onGenerate() } finally { setGenerating(false) }
  }
  const refresh = async () => {
    setRefreshing(true)
    try { await onRefresh() } finally { setRefreshing(false) }
  }

  return (
    <div className="space-y-5">
      {!assessments.length ? (
        <div className="card p-5">
          <EmptyState title="Complete a career assessment first" text="Recommendations use the child's saved interests, strengths, preferred activities, education context, and aspirations. No sensitive health information is used." />
          <div className="mt-4 flex justify-center"><Button type="button" onClick={onOpenAssessment}>Go to Career Assessment</Button></div>
        </div>
      ) : (
        <>
          <div className="card flex flex-wrap items-end justify-between gap-4 p-4">
            <div>
              <h2 className="font-display text-base font-semibold">Exploratory career pathways</h2>
              <p className="mt-1 max-w-3xl text-sm text-ink-muted">Rule-based suggestions from the saved assessment and curated catalogue. They are discussion starters—not predictions, placements, or decisions about a child's future.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="soft" loading={refreshing} onClick={refresh}>Refresh recommendations</Button>
              <Button type="button" loading={generating} onClick={generate}>{recommendations.length ? 'Generate from latest assessment' : 'Generate recommendations'}</Button>
            </div>
          </div>
          {recommendations.length > 0 && (
            <Field label="Filter by career category" className="max-w-sm">
              <select className="field" value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">All categories</option>
                {categories.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </Field>
          )}
          {!recommendations.length ? (
            <EmptyState title="No pathway recommendations yet" text="Generate recommendations from the latest saved assessment. If there are no matching signals, the engine will not invent a result." />
          ) : !visible.length ? (
            <EmptyState title="No recommendations in this category" text="Choose another category or show all recommendations." />
          ) : (
            <div className="space-y-4">{visible.map((item) => (
              <RecommendationCard
                key={item.recommendation_id}
                item={item}
                onReview={onReview}
                onCreateGoals={onCreateGoals}
                onDiscuss={onDiscuss}
                mentor={mentor}
                onOpenMentors={onOpenMentors}
              />
            ))}</div>
          )}
        </>
      )}
    </div>
  )
}

function ProgressItem({ item, onSave }) {
  const [status, setStatus] = useState(item.status)
  const [percent, setPercent] = useState(item.progress_percent)
  const [notes, setNotes] = useState(item.notes || '')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      await onSave(item.id, { status, progress_percent: Number(percent), notes: notes.trim() || null })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="rounded-xl border border-line p-4" onSubmit={submit}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="font-semibold text-ink">{item.skill}</p><p className="text-sm text-ink-muted">{item.goal}</p></div>
        <Pill tone={item.status === 'completed' ? 'green' : item.status === 'in_progress' ? 'sky' : 'gray'}>{item.status.replace('_', ' ')}</Pill>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Progress (0–100%)">
          <input className="field" type="number" min="0" max="100" value={percent} onChange={(event) => setPercent(event.target.value)} />
        </Field>
        <Field label="Status">
          <select className="field" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="not_started">Not started</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        </Field>
        <Field label="Progress notes" className="sm:col-span-2">
          <input className="field" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
        </Field>
      </div>
      <div className="mt-3 flex justify-end"><Button type="submit" variant="soft" loading={saving}>Save progress</Button></div>
    </form>
  )
}

function SkillsAndProgress({ items, onCreate, onUpdate }) {
  const [skill, setSkill] = useState('')
  const [goal, setGoal] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const average = items.length ? Math.round(items.reduce((sum, item) => sum + item.progress_percent, 0) / items.length) : 0
  const completed = items.filter((item) => item.status === 'completed').length

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const saved = await onCreate({ skill: skill.trim(), goal: goal.trim(), status: 'not_started', progress_percent: 0, notes: notes.trim() || undefined })
      if (!saved) return
      setSkill('')
      setGoal('')
      setNotes('')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs text-ink-muted">Tracked goals</p><p className="mt-1 font-display text-2xl font-semibold">{items.length}</p></div>
        <div className="card p-4"><p className="text-xs text-ink-muted">Goals completed</p><p className="mt-1 font-display text-2xl font-semibold">{completed}</p></div>
        <div className="card p-4"><p className="text-xs text-ink-muted">Average progress</p><p className="mt-1 font-display text-2xl font-semibold">{average}%</p></div>
      </div>
      <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={submit}>
        <div className="sm:col-span-2">
          <h2 className="font-display text-base font-semibold">Add a skill development goal</h2>
          <p className="mt-1 text-sm text-ink-muted">Set a real goal with the child and update its progress over time.</p>
        </div>
        <Field label="Skill"><input className="field" value={skill} onChange={(event) => setSkill(event.target.value)} maxLength={100} required /></Field>
        <Field label="Goal"><input className="field" value={goal} onChange={(event) => setGoal(event.target.value)} maxLength={300} required /></Field>
        <Field label="Notes" className="sm:col-span-2"><textarea className="field min-h-20" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} /></Field>
        <div className="flex justify-end sm:col-span-2"><Button type="submit" loading={saving}>Add goal</Button></div>
      </form>
      <Section title="Progress tracking">
        {!items.length ? <EmptyState title="No skill goals yet" text="Add a goal above to start tracking this child’s development." /> : (
          <div className="space-y-3">{items.map((item) => <ProgressItem key={item.id} item={item} onSave={onUpdate} />)}</div>
        )}
      </Section>
    </div>
  )
}

function MentorAssignment({ volunteers, assignment, onAssign }) {
  const [volunteerId, setVolunteerId] = useState(assignment?.volunteer_id ? String(assignment.volunteer_id) : '')
  const [saving, setSaving] = useState(false)
  useEffect(() => { setVolunteerId(assignment?.volunteer_id ? String(assignment.volunteer_id) : '') }, [assignment])

  const submit = async (event) => {
    event.preventDefault()
    if (!volunteerId) return
    setSaving(true)
    try { await onAssign(Number(volunteerId)) } finally { setSaving(false) }
  }

  return (
    <div className="space-y-4">
      <form className="card space-y-4 p-5" onSubmit={submit}>
        <div><h2 className="font-display text-base font-semibold">Assign a volunteer mentor</h2><p className="mt-1 text-sm text-ink-muted">Only volunteer records registered to your organization are available.</p></div>
        {!volunteers.length ? <EmptyState title="No organization volunteers found" text="Add or register a volunteer before assigning a mentor." /> : (
          <>
            <Field label="Volunteer">
              <select className="field" value={volunteerId} onChange={(event) => setVolunteerId(event.target.value)} required>
                <option value="">Select a volunteer</option>
                {volunteers.map((volunteer) => <option key={volunteer.id} value={volunteer.id}>{volunteer.name}{volunteer.skills ? ` — ${volunteer.skills}` : ''}</option>)}
              </select>
            </Field>
            {assignment && <p className="text-sm text-ink-muted">Current mentor: <strong className="text-ink">{assignment.volunteer_name}</strong></p>}
            <div className="flex justify-end"><Button type="submit" loading={saving}>{assignment ? 'Update assignment' : 'Assign mentor'}</Button></div>
          </>
        )}
      </form>
    </div>
  )
}

function LearningResources({ resources, onCreate }) {
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [description, setDescription] = useState('')
  const [skills, setSkills] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const saved = await onCreate({ title: title.trim(), url: url.trim(), description: description.trim() || undefined, skill_tags: splitValues(skills) })
      if (!saved) return
      setTitle('')
      setUrl('')
      setDescription('')
      setSkills('')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={submit}>
        <div className="sm:col-span-2"><h2 className="font-display text-base font-semibold">Add a learning resource</h2><p className="mt-1 text-sm text-ink-muted">Save a resource your organization has reviewed. Only resources actually entered by your organization are shown.</p></div>
        <Field label="Title"><input className="field" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} required /></Field>
        <Field label="Resource URL" hint="Use an HTTPS or HTTP link."><input className="field" type="url" value={url} onChange={(event) => setUrl(event.target.value)} required /></Field>
        <Field label="Skills covered" hint="Separate tags with commas."><input className="field" value={skills} onChange={(event) => setSkills(event.target.value)} maxLength={1000} /></Field>
        <Field label="Description"><textarea className="field min-h-20" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} /></Field>
        <div className="flex justify-end sm:col-span-2"><Button type="submit" loading={saving}>Save resource</Button></div>
      </form>
      <Section title="Organization learning resources">
        {!resources.length ? <EmptyState title="No resources saved" text="Add a reviewed learning resource above. No sample resources are preloaded." /> : (
          <div className="grid gap-3 md:grid-cols-2">
            {resources.map((resource) => (
              <article key={resource.id} className="card p-4">
                <a className="font-semibold text-teal-700 underline decoration-teal-200 underline-offset-2" href={resource.url} target="_blank" rel="noopener noreferrer">{resource.title}</a>
                {resource.description && <p className="mt-2 text-sm text-ink-muted">{resource.description}</p>}
                {!!resource.skill_tags?.length && <div className="mt-3 flex flex-wrap gap-2">{resource.skill_tags.map((tag) => <Pill key={tag} tone="sky">{tag}</Pill>)}</div>}
              </article>
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}

function MentorSessions({ sessions, assignment, onCreate, onUpdate }) {
  const [scheduledAt, setScheduledAt] = useState('')
  const [duration, setDuration] = useState('30')
  const [agenda, setAgenda] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    try {
      const saved = await onCreate({
        scheduled_at: new Date(scheduledAt).toISOString(),
        duration_minutes: Number(duration),
        agenda: agenda.trim() || undefined
      })
      if (!saved) return
      setScheduledAt('')
      setAgenda('')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <form className="card grid gap-4 p-5 sm:grid-cols-2" onSubmit={submit}>
        <div className="sm:col-span-2"><h2 className="font-display text-base font-semibold">Schedule a mentor session</h2><p className="mt-1 text-sm text-ink-muted">{assignment ? `The session will be with ${assignment.volunteer_name}.` : 'Assign a volunteer mentor before scheduling a session.'}</p></div>
        <Field label="Date and time"><input className="field" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} required /></Field>
        <Field label="Duration (minutes)"><input className="field" type="number" min="15" max="480" step="15" value={duration} onChange={(event) => setDuration(event.target.value)} required /></Field>
        <Field label="Agenda" className="sm:col-span-2"><textarea className="field min-h-20" value={agenda} onChange={(event) => setAgenda(event.target.value)} maxLength={500} /></Field>
        <div className="flex justify-end sm:col-span-2"><Button type="submit" loading={saving} disabled={!assignment}>Schedule session</Button></div>
      </form>
      <Section title="Mentor session history">
        {!sessions.length ? <EmptyState title="No sessions scheduled" text="Scheduled sessions and their outcomes will appear here." /> : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <SessionCard key={session.id} session={session} onUpdate={onUpdate} />
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}

function SessionCard({ session, onUpdate }) {
  const [status, setStatus] = useState(session.status)
  const [notes, setNotes] = useState(session.notes || '')
  const [saving, setSaving] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    try { await onUpdate(session.id, { status, notes: notes.trim() || null }) } finally { setSaving(false) }
  }

  return (
    <form className="card grid gap-3 p-4 sm:grid-cols-2" onSubmit={submit}>
      <div>
        <p className="font-semibold">{session.volunteer_name}</p>
        <p className="text-sm text-ink-muted">{formatDate(session.scheduled_at)} · {session.duration_minutes} minutes</p>
        {session.agenda && <p className="mt-2 text-sm">{session.agenda}</p>}
      </div>
      <div className="grid gap-3">
        <Field label="Session status">
          <select className="field" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </Field>
        <Field label="Session notes"><textarea className="field min-h-16" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} /></Field>
        <div className="flex justify-end"><Button type="submit" variant="soft" loading={saving}>Save session</Button></div>
      </div>
    </form>
  )
}

export default function CareerGuidance() {
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const requestedChildId = searchParams.get('child')
  const [children, setChildren] = useState([])
  const [volunteers, setVolunteers] = useState([])
  const [resources, setResources] = useState([])
  const [childId, setChildId] = useState('')
  const [activeFeature, setActiveFeature] = useState('assessment')
  const [initialLoading, setInitialLoading] = useState(true)
  const [initialError, setInitialError] = useState('')
  const [initialRetry, setInitialRetry] = useState(0)
  const [dataLoading, setDataLoading] = useState(false)
  const [dataError, setDataError] = useState('')
  const [data, setData] = useState({ assessments: [], recommendations: [], progress: [], mentor: null, sessions: [] })

  useEffect(() => {
    let active = true
    setInitialLoading(true)
    setInitialError('')
    Promise.all([api.listChildren(), api.listVolunteers(), api.listCareerResources()])
      .then(([childRows, volunteerRows, resourceRows]) => {
        if (!active) return
        setChildren(childRows)
        setVolunteers(volunteerRows)
        setResources(resourceRows)
        if (childRows.length) {
          const requestedChild = childRows.find((child) => String(child.id) === requestedChildId)
          setChildId(String(requestedChild?.id ?? childRows[0].id))
        }
      })
      .catch((error) => { if (active) setInitialError(error.message) })
      .finally(() => { if (active) setInitialLoading(false) })
    return () => { active = false }
  }, [initialRetry, requestedChildId])

  const loadChildData = useCallback(async () => {
    if (!childId) return
    setDataLoading(true)
    setDataError('')
    try {
      const [assessments, progress, mentor, sessions, recommendationData] = await Promise.all([
        api.listCareerAssessments(childId),
        api.listCareerProgress(childId),
        api.getCareerMentor(childId),
        api.listCareerSessions(childId),
        api.listCareerPathwayRecommendations(childId)
      ])
      setData({
        assessments,
        recommendations: recommendationData?.recommendations || [],
        progress,
        mentor,
        sessions
      })
    } catch (error) {
      setDataError(error.message)
    } finally {
      setDataLoading(false)
    }
  }, [childId])

  useEffect(() => {
    setData({ assessments: [], recommendations: [], progress: [], mentor: null, sessions: [] })
    loadChildData()
  }, [loadChildData])

  const withRefresh = useCallback(async (action, message) => {
    try {
      await action()
      toast.success(message)
      await loadChildData()
      return true
    } catch (error) {
      toast.error(error.message)
      return false
    }
  }, [loadChildData, toast])

  const saveAssessment = async (body) => withRefresh(() => api.createCareerAssessment(childId, body), 'Assessment saved.')
  const generateRecommendations = async () => {
    try {
      const result = await api.generateCareerRecommendations(childId)
      await loadChildData()
      if (result.recommendations.length) {
        toast.success(result.generated ? 'Career pathways generated from the saved assessment.' : 'Existing recommendations loaded.')
      } else {
        toast.success('No catalogue pathway matched the assessment signals. Review or update the assessment to explore different options.')
      }
      return true
    } catch (error) {
      toast.error(error.message)
      return false
    }
  }
  const reviewRecommendation = async (id, body) => withRefresh(
    () => api.reviewCareerRecommendation(id, body),
    body.review_status ? `Recommendation ${body.review_status}.` : 'Review notes saved.'
  )
  const createRecommendationGoals = async (id) => withRefresh(
    () => api.createCareerRecommendationGoals(id),
    'Career roadmap goals added to Skills Development.'
  )
  const createProgress = async (body) => withRefresh(() => api.createCareerProgress(childId, body), 'Skill goal added.')
  const updateProgress = async (id, body) => withRefresh(() => api.updateCareerProgress(id, body), 'Progress updated.')
  const assignMentor = async (volunteerId) => withRefresh(async () => {
    const assignment = await api.assignCareerMentor(childId, volunteerId)
    setData((current) => ({ ...current, mentor: assignment }))
  }, 'Mentor assignment saved.')
  const createSession = async (body) => withRefresh(() => api.createCareerSession(childId, body), 'Mentor session scheduled.')
  const updateSession = async (id, body) => withRefresh(() => api.updateCareerSession(id, body), 'Session updated.')

  const createResource = async (body) => {
    try {
      const saved = await api.createCareerResource(body)
      setResources((current) => [saved, ...current])
      toast.success('Learning resource saved.')
      return true
    } catch (error) {
      toast.error(error.message)
      return false
    }
  }

  const summary = useMemo(() => {
    const done = data.progress.filter((item) => item.status === 'completed').length
    return `${done} of ${data.progress.length} goals completed`
  }, [data.progress])

  return (
    <Layout title="Career Guidance">
      <PageHeader
        icon={IconBriefcase}
        title="Career Guidance"
        subtitle="Support each child’s interests, skill development, mentoring, and progress."
      />
      {initialError ? <ErrorState message={initialError} onRetry={() => setInitialRetry((retry) => retry + 1)} /> : initialLoading ? <CardSkeleton rows={3} /> : !children.length ? (
        <EmptyState icon={IconChildren} title="No registered children found" text="Register a child with your organization before starting career guidance." />
      ) : (
        <>
          <div className="card mb-5 flex flex-wrap items-end gap-3 p-4">
            <Field label="Registered child" className="min-w-[16rem] flex-1">
              <select className="field" value={childId} onChange={(event) => setChildId(event.target.value)}>
                {children.map((child) => <option key={child.id} value={child.id}>{childLabel(child)}{child.age != null ? ` · ${child.age} years` : ''}</option>)}
              </select>
            </Field>
            <p className="pb-2 text-xs text-ink-muted">{summary}</p>
          </div>
          <nav className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" role="tablist" aria-label="Career Guidance features">
            {FEATURES.map(({ key, label, description, icon: Icon }) => {
              const active = activeFeature === key
              return (
                <button
                  key={key}
                  id={`career-feature-${key}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="career-feature-panel"
                  onClick={() => setActiveFeature(key)}
                  className={`card card-hover flex min-h-32 flex-col items-start p-4 text-left ${active ? 'border-teal-300 ring-2 ring-teal-100' : ''}`}
                >
                  <span className={`mb-3 grid h-10 w-10 place-items-center rounded-xl ${active ? 'bg-teal-100 text-teal-700' : 'bg-bg text-ink-muted'}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-semibold leading-snug text-ink">{label}</span>
                  <span className="mt-1 text-xs leading-relaxed text-ink-muted">{description}</span>
                </button>
              )
            })}
          </nav>
          {dataError ? <ErrorState message={dataError} onRetry={loadChildData} /> : dataLoading ? <CardSkeleton rows={2} /> : (
            <section id="career-feature-panel" role="tabpanel" aria-labelledby={`career-feature-${activeFeature}`}>
              {activeFeature === 'assessment' && <InterestAssessment assessments={data.assessments} onSubmit={saveAssessment} />}
              {activeFeature === 'recommendations' && (
                <CareerRecommendations
                  assessments={data.assessments}
                  recommendations={data.recommendations}
                  onGenerate={generateRecommendations}
                  onRefresh={loadChildData}
                  onReview={reviewRecommendation}
                  onCreateGoals={createRecommendationGoals}
                  onDiscuss={createSession}
                  mentor={data.mentor}
                  onOpenAssessment={() => setActiveFeature('assessment')}
                  onOpenMentors={() => setActiveFeature('mentors')}
                />
              )}
              {activeFeature === 'skills' && <SkillsAndProgress items={data.progress} onCreate={createProgress} onUpdate={updateProgress} />}
              {activeFeature === 'mentors' && (
                <div className="space-y-5">
                  <MentorAssignment volunteers={volunteers} assignment={data.mentor} onAssign={assignMentor} />
                  <MentorSessions sessions={data.sessions} assignment={data.mentor} onCreate={createSession} onUpdate={updateSession} />
                </div>
              )}
              {activeFeature === 'resources' && <LearningResources resources={resources} onCreate={createResource} />}
            </section>
          )}
        </>
      )}
    </Layout>
  )
}
