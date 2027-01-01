import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '../src/App.jsx'
import { api } from '../src/api/client.js'
import { AuthProvider } from '../src/context/AuthContext.jsx'
import { ToastProvider } from '../src/context/ToastContext.jsx'

const orgUser = { id: 21, email: 'org@example.test', role: 'organization', organization_id: 4 }

function mountCareerGuidance(role = 'organization', {
  progress = [], volunteers = [], resources = [], sessions = [], mentor = null, assignMentor,
  assessments = [], recommendations = [], generationResponse, children = [{ id: 8, age: 15 }], initialEntry = '/career-guidance'
} = {}) {
  const user = { ...orgUser, role, organization_id: role === 'organization' ? 4 : null }
  const savedAssessments = [...assessments]
  let savedRecommendations = [...recommendations]
  localStorage.setItem('cb_token', 'test-token')
  localStorage.setItem('cb_user', JSON.stringify(user))
  vi.spyOn(api, 'me').mockResolvedValue(user)
  vi.spyOn(api, 'ping').mockResolvedValue({})
  vi.spyOn(api, 'unreadCount').mockResolvedValue({ unread: 0 })
  vi.spyOn(api, 'listChildren').mockResolvedValue(children)
  vi.spyOn(api, 'listVolunteers').mockResolvedValue(volunteers)
  vi.spyOn(api, 'listCareerResources').mockResolvedValue(resources)
  vi.spyOn(api, 'listCareerAssessments').mockImplementation(async () => savedAssessments)
  vi.spyOn(api, 'createCareerAssessment').mockImplementation(async (childId, body) => {
    const saved = { id: savedAssessments.length + 1, created_at: new Date().toISOString(), ...body }
    savedAssessments.unshift(saved)
    return saved
  })
  vi.spyOn(api, 'listCareerPathwayRecommendations').mockImplementation(async () => ({
    assessment_id: savedAssessments[0]?.id ?? null,
    recommendations: savedRecommendations
  }))
  vi.spyOn(api, 'generateCareerRecommendations').mockImplementation(async () => {
    const result = generationResponse || { assessment_id: savedAssessments[0]?.id, generated: true, recommendations: [] }
    savedRecommendations = result.recommendations || []
    return result
  })
  vi.spyOn(api, 'reviewCareerRecommendation').mockImplementation(async (id, body) => {
    savedRecommendations = savedRecommendations.map((item) => item.recommendation_id === id
      ? { ...item, review_status: body.review_status || item.review_status, review_notes: body.review_notes }
      : item)
    return savedRecommendations.find((item) => item.recommendation_id === id)
  })
  vi.spyOn(api, 'createCareerRecommendationGoals').mockImplementation(async (id) => {
    savedRecommendations = savedRecommendations.map((item) => item.recommendation_id === id ? { ...item, goals_created: true } : item)
    return { recommendation_id: id, created: true, goals: [] }
  })
  vi.spyOn(api, 'listCareerProgress').mockResolvedValue(progress)
  vi.spyOn(api, 'createCareerProgress').mockResolvedValue({ id: 45 })
  vi.spyOn(api, 'updateCareerProgress').mockResolvedValue({ id: 44 })
  vi.spyOn(api, 'getCareerMentor').mockImplementation(async () => typeof mentor === 'function' ? mentor() : mentor)
  vi.spyOn(api, 'assignCareerMentor').mockImplementation(assignMentor || (async () => null))
  vi.spyOn(api, 'listCareerSessions').mockResolvedValue(sessions)
  vi.spyOn(api, 'createCareerSession').mockResolvedValue({ id: 13 })
  vi.spyOn(api, 'updateCareerSession').mockResolvedValue({ id: 12 })
  vi.spyOn(api, 'createCareerResource').mockResolvedValue({ id: 2, title: 'Presentation basics', url: 'https://example.org/course' })
  vi.spyOn(api, 'recommendCareer')
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider>
    </MemoryRouter>
  )
}

describe('organization Career Guidance', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('saves an assessment and displays only backend-generated career recommendations', async () => {
    const user = userEvent.setup()
    const pathway = {
      recommendation_id: 90,
      career_key: 'graphic-designer',
      title: 'Graphic Designer',
      category: 'Design and Creative Arts',
      description: 'Explores visual communication through layouts and images.',
      required_skills: ['Visual communication', 'Creativity'],
      education_pathways: ['Explore design tools at school'],
      beginner_roadmap: ['Practice color and layout', 'Create a simple design'],
      learning_resources: [{ title: 'Design School', url: 'https://example.org/design', description: 'Design lessons' }],
      official_information_sources: [{ title: 'National Career Service', url: 'https://www.ncs.gov.in/', description: 'Career information' }],
      matching_factors: [{ type: 'interest', evidence: 'Arts and design' }],
      match_explanation: 'The assessment records an interest in design.',
      skills_to_develop: ['Visual communication'],
      alternative_careers: ['Teacher'],
      score: 6,
      engine_version: 'career-rules-1.0',
      review_status: 'pending',
      review_notes: null,
      reviewed_at: null,
      goals_created: false
    }
    mountCareerGuidance('organization', {
      generationResponse: { assessment_id: 1, generated: true, recommendations: [pathway] }
    })
    await screen.findByLabelText('Registered child')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const links = within(nav).getAllByRole('link')
    const matchingIndex = links.findIndex((link) => link.getAttribute('href') === '/ai/matching')
    const careerIndex = links.findIndex((link) => link.getAttribute('href') === '/career-guidance')
    expect(careerIndex).toBe(matchingIndex + 1)

    await user.click(await screen.findByRole('checkbox', { name: 'Arts and design' }))
    await user.type(screen.getByRole('textbox', { name: /Strengths/ }), 'Curiosity, teamwork')
    await user.type(screen.getByRole('textbox', { name: /Preferred activities/ }), 'Drawing, building')
    await user.click(screen.getByRole('button', { name: 'Save assessment' }))
    await screen.findByText('Assessment saved.')
    expect(api.createCareerAssessment).toHaveBeenCalledWith('8', {
      interests: ['Arts and design'],
      strengths: ['Curiosity', 'teamwork'],
      preferred_activities: ['Drawing', 'building'],
      education_level: undefined,
      aspirations: undefined
    })

    await user.click(screen.getByRole('tab', { name: /Career Recommendations/ }))
    await user.click(await screen.findByRole('button', { name: 'Generate recommendations' }))
    expect(await screen.findByRole('heading', { name: 'Graphic Designer' })).toBeInTheDocument()
    expect(screen.getByText('The assessment records an interest in design.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Design School' })).toHaveAttribute('href', 'https://example.org/design')
    expect(api.generateCareerRecommendations).toHaveBeenCalledWith('8')
    expect(api.recommendCareer).not.toHaveBeenCalled()
  })

  it('shows an assessment-first empty state rather than inventing pathways', async () => {
    const user = userEvent.setup()
    mountCareerGuidance()
    await screen.findByLabelText('Registered child')
    await user.click(screen.getByRole('tab', { name: /Career Recommendations/ }))
    expect(await screen.findByText('Complete a career assessment first')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Go to Career Assessment' }))
    expect(screen.getByRole('tab', { name: /Career Assessment/ })).toHaveAttribute('aria-selected', 'true')
    expect(api.generateCareerRecommendations).not.toHaveBeenCalled()
  })

  it('opens the child selected by a profile deep link', async () => {
    const children = [{ id: 8, full_name: 'Asha', age: 15 }, { id: 9, full_name: 'Ravi', age: 16 }]
    mountCareerGuidance('organization', { children, initialEntry: '/career-guidance?child=9' })
    const selector = await screen.findByLabelText('Registered child')
    expect(selector).toHaveValue('9')
    expect(api.listCareerAssessments).toHaveBeenCalledWith('9')
  })

  it('uses the existing skill goal and learning resource APIs', async () => {
    const user = userEvent.setup()
    const goal = { id: 44, skill: 'Communication', goal: 'Practice speeches', status: 'in_progress', progress_percent: 30, notes: '' }
    mountCareerGuidance('organization', { progress: [goal] })
    await screen.findByLabelText('Registered child')

    await user.click(screen.getByRole('tab', { name: /Skills Development/ }))
    await user.clear(screen.getByRole('spinbutton', { name: /Progress/ }))
    await user.type(screen.getByRole('spinbutton', { name: /Progress/ }), '65')
    await user.selectOptions(screen.getByLabelText('Status'), 'completed')
    await user.click(screen.getByRole('button', { name: 'Save progress' }))
    await screen.findByText('Progress updated.')
    expect(api.updateCareerProgress).toHaveBeenCalledWith(44, {
      status: 'completed',
      progress_percent: 65,
      notes: null
    })

    await user.type(screen.getByRole('textbox', { name: 'Skill' }), 'Communication')
    await user.type(screen.getByRole('textbox', { name: 'Goal' }), 'Practice presentations')
    await user.click(screen.getByRole('button', { name: 'Add goal' }))
    await screen.findByText('Skill goal added.')
    expect(api.createCareerProgress).toHaveBeenCalledWith('8', {
      skill: 'Communication',
      goal: 'Practice presentations',
      status: 'not_started',
      progress_percent: 0,
      notes: undefined
    })

    await user.click(screen.getByRole('tab', { name: /Learning Resources/ }))
    await user.type(screen.getByRole('textbox', { name: 'Title' }), 'Presentation basics')
    await user.type(screen.getByRole('textbox', { name: /Resource URL/ }), 'https://example.org/course')
    await user.type(screen.getByRole('textbox', { name: /Skills covered/ }), 'Communication, Public speaking')
    await user.click(screen.getByRole('button', { name: 'Save resource' }))
    await screen.findByText('Learning resource saved.')
    expect(api.createCareerResource).toHaveBeenCalledWith({
      title: 'Presentation basics',
      url: 'https://example.org/course',
      description: undefined,
      skill_tags: ['Communication', 'Public speaking']
    })
  })

  it('combines mentor assignment and session tracking in Mentor Support', async () => {
    const user = userEvent.setup()
    const volunteer = { id: 5, name: 'Registered mentor', skills: 'Design' }
    const session = {
      id: 12,
      volunteer_name: 'Registered mentor',
      scheduled_at: '2030-05-09T10:00:00Z',
      duration_minutes: 30,
      status: 'scheduled',
      notes: '',
      agenda: 'Explore career interests'
    }
    let assignment = null
    const assignMentor = async (childId, volunteerId) => {
      assignment = { volunteer_id: volunteerId, volunteer_name: volunteer.name }
      return assignment
    }
    mountCareerGuidance('organization', { volunteers: [volunteer], sessions: [session], mentor: () => assignment, assignMentor })
    await screen.findByLabelText('Registered child')

    await user.click(screen.getByRole('tab', { name: /Mentor Support/ }))
    expect(screen.getByRole('heading', { name: 'Assign a volunteer mentor' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Schedule a mentor session' })).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Volunteer'), '5')
    await user.click(screen.getByRole('button', { name: 'Assign mentor' }))
    await screen.findByText('Mentor assignment saved.')
    expect(api.assignCareerMentor).toHaveBeenCalledWith('8', 5)

    await user.selectOptions(screen.getByLabelText('Session status'), 'completed')
    await user.type(screen.getByLabelText('Session notes'), 'Discussed design interests')
    await user.click(screen.getByRole('button', { name: 'Save session' }))
    await screen.findByText('Session updated.')
    expect(api.updateCareerSession).toHaveBeenCalledWith(12, {
      status: 'completed',
      notes: 'Discussed design interests'
    })

    await user.type(screen.getByLabelText('Date and time'), '2030-05-10T10:00')
    await user.click(screen.getByRole('button', { name: 'Schedule session' }))
    await screen.findByText('Mentor session scheduled.')
    expect(api.createCareerSession).toHaveBeenCalledWith('8', expect.objectContaining({
      scheduled_at: new Date('2030-05-10T10:00').toISOString(),
      duration_minutes: 30,
      agenda: undefined
    }))
  })

  it('does not expose the module to an administrator', async () => {
    mountCareerGuidance('admin')
    expect(await screen.findByText(/This area is not available for your account/i)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Career Guidance' })).not.toBeInTheDocument()
  })
})
