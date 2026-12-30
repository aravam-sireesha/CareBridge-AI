import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Login from '../src/pages/Login.jsx'

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ login: vi.fn(), isAuthenticated: false })
}))

vi.mock('../src/context/ToastContext.jsx', () => ({
  useToast: () => ({ success: vi.fn() })
}))

describe('login role cards', () => {
  it('shows four selectable roles without changing the existing login form', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><Login /></MemoryRouter>)

    const group = screen.getByRole('group', { name: /select your role/i })
    const roles = within(group).getAllByRole('button')

    expect(roles).toHaveLength(4)
    expect(roles.map((button) => button.textContent)).toEqual([
      'DonorMake an impact',
      'VolunteerShare your time',
      'AdminManage & grow',
      'OrganizationCreate change'
    ])
    expect(screen.getByRole('button', { name: /^login$/i })).toBeInTheDocument()

    await user.click(within(group).getByRole('button', { name: /volunteer share your time/i }))

    expect(within(group).getByRole('button', { name: /volunteer share your time/i }))
      .toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getAllByRole('button', { pressed: true })).toHaveLength(1)
  })
})
