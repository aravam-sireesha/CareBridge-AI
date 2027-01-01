import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { api } from '../src/api/client.js'
import AdminDonors from '../src/pages/AdminDonors.jsx'
import AdminVolunteers from '../src/pages/AdminVolunteers.jsx'
import { ToastProvider } from '../src/context/ToastContext.jsx'

vi.mock('../src/components/Layout.jsx', () => ({ default: ({ children }) => <main>{children}</main> }))

const createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
const revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')

function mount(Page) {
  return render(<MemoryRouter><ToastProvider><Page /></ToastProvider></MemoryRouter>)
}

beforeEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:local-preview') })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() })
  vi.spyOn(api, 'adminOrganizations').mockResolvedValue([])
})
afterEach(() => {
  vi.restoreAllMocks()
  if (createObjectUrlDescriptor) Object.defineProperty(URL, 'createObjectURL', createObjectUrlDescriptor)
  else delete URL.createObjectURL
  if (revokeObjectUrlDescriptor) Object.defineProperty(URL, 'revokeObjectURL', revokeObjectUrlDescriptor)
  else delete URL.revokeObjectURL
})

describe('separate administrator profile pages', () => {
  it('keeps donor records separate and supports donor location and interest filters', async () => {
    vi.spyOn(api, 'adminDonors').mockResolvedValue([
      { id: 1, name: 'Mira Donor', contact: '555-0100', email: 'mira@example.org', location: 'Pune', preferences: 'books, education', description: 'Supports reading.', organization_name: 'Hope Home', gifts: 2, total_given: 1200, profile_photo_url: null },
      { id: 2, name: 'Ravi Donor', contact: '555-0101', location: 'Mumbai', preferences: 'food', organization_name: null, gifts: 0, total_given: 0, profile_photo_url: null },
    ])
    const user = userEvent.setup()
    mount(AdminDonors)

    expect(await screen.findByRole('heading', { name: 'Donors' })).toBeInTheDocument()
    expect(screen.getByText('Mira Donor')).toBeInTheDocument()
    expect(screen.queryByText('Nila Volunteer')).not.toBeInTheDocument()
    expect(screen.getByText('Total donors')).toBeInTheDocument()
    expect(within(screen.getByText('Total donors').closest('.card')).getByText('2')).toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Location' }), 'Pune')
    expect(screen.getByText('Mira Donor')).toBeInTheDocument()
    expect(screen.queryByText('Ravi Donor')).not.toBeInTheDocument()
    expect(within(screen.getByText('Total donors').closest('.card')).getByText('2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Donation interests' }), 'food')
    expect(screen.getByText('Ravi Donor')).toBeInTheDocument()
    expect(screen.queryByText('Mira Donor')).not.toBeInTheDocument()
  })

  it('previews a manual donor photo, uploads it to the profile, and adds no user account', async () => {
    vi.spyOn(api, 'adminDonors').mockResolvedValue([])
    const create = vi.spyOn(api, 'adminCreateDonor').mockResolvedValue({ id: 42, name: 'Photo Donor' })
    const upload = vi.spyOn(api, 'adminUploadProfilePhoto').mockResolvedValue({ profile_photo_url: '/admin/donors/42/photo' })
    const user = userEvent.setup()
    mount(AdminDonors)
    await screen.findByRole('heading', { name: 'Donors' })
    await user.click(screen.getAllByRole('button', { name: 'Add donor' })[0])
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Full name'), 'Photo Donor')
    const file = new File(['manual-photo-bytes'], 'portrait.png', { type: 'image/png' })
    await user.upload(within(dialog).getByLabelText('Choose profile photo'), file)
    expect(await within(dialog).findByRole('img', { name: 'Photo Donor profile' })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Add donor' }))
    await waitFor(() => expect(upload).toHaveBeenCalledOnce())
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Photo Donor' }))
    expect(upload).toHaveBeenCalledWith('donors', 42, expect.objectContaining({
      filename: 'portrait.png', content_type: 'image/png', data_base64: btoa('manual-photo-bytes'),
    }))
  })

  it('searches volunteer profile fields, shows details, and removes the existing photo on save', async () => {
    const volunteers = [
      { id: 8, name: 'Nila Volunteer', location: 'Chennai', skills: 'teaching, mentoring', interests: 'education', availability: 'Weekends', profile_photo_url: null, matches: 1 },
      { id: 9, name: 'Dev Volunteer', location: 'Mumbai', skills: 'driving', interests: 'logistics', availability: 'Weekdays', profile_photo_url: '/admin/volunteers/9/photo', matches: 0 },
    ]
    vi.spyOn(api, 'adminVolunteers').mockResolvedValue(volunteers)
    vi.spyOn(api, 'adminVolunteer').mockResolvedValue({
      ...volunteers[1], contact: '555-0109', email: 'dev@example.org', description: 'Helps with deliveries.',
      recommended_needs: [], matches_history: [{ id: 4, need_category: 'Supply delivery', status: 'confirmed', created_at: '2026-06-01T10:00:00' }],
    })
    vi.spyOn(api, 'fetchProtectedBlobUrl').mockResolvedValue('blob:profile-preview')
    const update = vi.spyOn(api, 'adminUpdateVolunteer').mockResolvedValue({ ...volunteers[1], skills: 'driving, first aid' })
    const removePhoto = vi.spyOn(api, 'adminRemoveProfilePhoto').mockResolvedValue({ removed: true })
    const user = userEvent.setup()
    mount(AdminVolunteers)

    expect(await screen.findByRole('heading', { name: 'Volunteers' })).toBeInTheDocument()
    expect(screen.getByText('Nila Volunteer')).toBeInTheDocument()
    expect(screen.queryByText('Mira Donor')).not.toBeInTheDocument()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Availability' }), 'Weekends')
    expect(screen.getByText('Nila Volunteer')).toBeInTheDocument()
    expect(screen.queryByText('Dev Volunteer')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await user.type(screen.getByRole('textbox', { name: 'Search volunteers' }), 'Mumbai')
    expect(screen.getByText('Dev Volunteer')).toBeInTheDocument()
    expect(screen.queryByText('Nila Volunteer')).not.toBeInTheDocument()
    await user.clear(screen.getByRole('textbox', { name: 'Search volunteers' }))
    await user.click(screen.getAllByRole('button', { name: 'View Profile' })[1])
    const detail = await screen.findByRole('dialog')
    expect(within(detail).getByText('Supply delivery')).toBeInTheDocument()
    await user.click(within(detail).getByRole('button', { name: 'Close' }))

    const actions = screen.getByLabelText('Actions for Dev Volunteer')
    await user.click(actions)
    await user.click(within(actions.closest('details')).getByRole('button', { name: 'Edit' }))
    const edit = await screen.findByRole('dialog')
    await user.click(within(edit).getByRole('button', { name: 'Remove photo' }))
    await user.click(within(edit).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(removePhoto).toHaveBeenCalledWith('volunteers', 9))
    expect(update).toHaveBeenCalledWith(9, expect.objectContaining({ skills: 'driving', availability: 'Weekdays' }))
  })
})
