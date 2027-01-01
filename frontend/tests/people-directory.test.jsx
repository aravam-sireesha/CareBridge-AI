import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { api } from '../src/api/client.js'
import { AuthProvider } from '../src/context/AuthContext.jsx'
import { ToastProvider } from '../src/context/ToastContext.jsx'
import People from '../src/pages/People.jsx'

const donors = [
  { id: 10, name: 'Asha Rao', contact: 'asha@example.org', location: 'Pune', preferences: 'education, food' },
  { id: 11, name: 'Mira Shah', contact: '9876501234', location: 'Delhi', preferences: 'health' },
]

const volunteers = [
  { id: 20, name: 'Nila Patel', contact: 'nila@example.org', location: 'Pune', skills: 'teaching, first aid', interests: 'education, child wellbeing', availability: 'Weekends' },
  { id: 21, name: 'Dev Kumar', contact: '9876505678', location: 'Mumbai', skills: 'driving', interests: 'logistics', availability: 'Weekdays' },
]

function mount(path = '/people', role = 'organization', overrides = {}) {
  const user = { id: 1, email: 'team@example.org', role, display_name: 'CareBridge team', organization_id: 1 }
  localStorage.setItem('cb_token', 'test-token')
  localStorage.setItem('cb_user', JSON.stringify({ ...user, name: user.display_name }))
  api.me = vi.fn().mockResolvedValue(user)
  api.ping = vi.fn().mockResolvedValue({})
  api.unreadCount = vi.fn().mockResolvedValue({ unread: 0 })
  api.listDonors = vi.fn().mockResolvedValue(donors)
  api.listVolunteers = vi.fn().mockResolvedValue(volunteers)
  Object.assign(api, overrides)
  return render(<MemoryRouter initialEntries={[path]}><ToastProvider><AuthProvider><People /></AuthProvider></ToastProvider></MemoryRouter>)
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Donors and Volunteers directory', () => {
  it('keeps the tab sections separate and shows real list counts', async () => {
    const user = userEvent.setup()
    mount('/people?tab=donors')

    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()
    expect(screen.queryByText('Nila Patel')).not.toBeInTheDocument()
    expect(screen.getByText('Total Donors')).toBeInTheDocument()
    expect(screen.getByText('Total Volunteers')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /volunteers/i }))
    expect(await screen.findByText('Nila Patel')).toBeInTheDocument()
    expect(screen.queryByText('Asha Rao')).not.toBeInTheDocument()
    expect(screen.getAllByText('child wellbeing').length).toBeGreaterThan(0)
  })

  it('filters donor interests and volunteer location, skills, interests, and availability', async () => {
    const user = userEvent.setup()
    mount()
    await screen.findByText('Asha Rao')

    await user.selectOptions(screen.getByRole('combobox', { name: 'Donor interest filter' }), 'health')
    expect(await screen.findByText('Mira Shah')).toBeInTheDocument()
    expect(screen.queryByText('Asha Rao')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /volunteers/i }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Volunteer location filter' }), 'Pune')
    expect(await screen.findByText('Nila Patel')).toBeInTheDocument()
    expect(screen.queryByText('Dev Kumar')).not.toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Volunteer skills filter' }), 'first aid')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Volunteer interest filter' }), 'child wellbeing')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Volunteer availability filter' }), 'Weekends')
    expect(screen.getByText('Nila Patel')).toBeInTheDocument()

    await user.clear(screen.getByRole('searchbox', { name: 'Search volunteers by name or location' }))
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search volunteers by name or location' }), 'Mumbai')
    expect(await screen.findByText('Dev Kumar')).toBeInTheDocument()
    expect(screen.queryByText('Nila Patel')).not.toBeInTheDocument()
  })

  it('opens a donor profile with only organization-scoped contribution history', async () => {
    const user = userEvent.setup()
    mount()
    api.listDonations = vi.fn().mockResolvedValue([
      { id: 1, donor_id: 10, need_name: 'School books', amount: 250, timestamp: '2026-10-01T10:00:00', status: 'confirmed' },
      { id: 2, donor_id: 11, need_name: 'Private donor record', amount: 50, timestamp: '2026-10-02T10:00:00', status: 'confirmed' },
    ])

    await user.click(await screen.findByRole('button', { name: 'View Asha Rao profile' }))
    const dialog = await screen.findByRole('dialog', { name: 'Asha Rao' })
    expect((await within(dialog).findAllByText('School books')).length).toBeGreaterThan(0)
    expect(within(dialog).queryByText('Private donor record')).not.toBeInTheDocument()
  })

  it('opens a volunteer profile with only tasks visible to the organization', async () => {
    const user = userEvent.setup()
    mount()
    api.listDeliveries = vi.fn().mockResolvedValue([
      { id: 1, volunteer: { id: 20, name: 'Nila Patel' }, need: { category: 'Reading support' }, organization: { name: 'Hope' }, status: 'confirmed', status_label: 'Received' },
      { id: 2, volunteer: { id: 21, name: 'Dev Kumar' }, need: { category: 'Private delivery' }, organization: { name: 'Other' }, status: 'confirmed', status_label: 'Received' },
    ])

    await user.click(await screen.findByRole('tab', { name: /volunteers/i }))
    await user.click(await screen.findByRole('button', { name: 'View Nila Patel profile' }))
    const dialog = await screen.findByRole('dialog', { name: 'Nila Patel' })
    expect(await within(dialog).findByText('Reading support')).toBeInTheDocument()
    expect(within(dialog).queryByText('Private delivery')).not.toBeInTheDocument()
  })

  it('creates a volunteer through the existing API with its interest field', async () => {
    const user = userEvent.setup()
    mount()
    api.createVolunteer = vi.fn().mockResolvedValue({ id: 22 })

    await user.click(await screen.findByRole('button', { name: 'Add volunteer' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add volunteer' })
    await user.type(within(dialog).getByLabelText('Full name'), 'Tara Singh')
    await user.type(within(dialog).getByPlaceholderText('Education, child wellbeing'), 'Education, health')
    await user.click(within(dialog).getByRole('button', { name: 'Add volunteer' }))

    await waitFor(() => expect(api.createVolunteer).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Tara Singh',
      interests: 'Education, health',
    })))
  })

  it('paginates long lists instead of dropping profiles', async () => {
    const user = userEvent.setup()
    mount('/people', 'organization', { listDonors: vi.fn().mockResolvedValue(Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      name: `Donor ${index + 1}`,
      location: 'Pune',
      preferences: 'education',
    }))) })

    expect(await screen.findByText('Donor 1')).toBeInTheDocument()
    expect(screen.queryByText('Donor 10')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(await screen.findByText('Donor 10')).toBeInTheDocument()
  })
})
