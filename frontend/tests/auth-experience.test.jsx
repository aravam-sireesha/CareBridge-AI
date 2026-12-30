import React, { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import AuthExperience from '../src/components/AuthExperience.jsx'

function RoleSwitcher() {
  const [role, setRole] = useState('donor')
  return <AuthExperience role={role} onRoleSelect={setRole}><p>Authentication form</p></AuthExperience>
}

describe('authentication role experience', () => {
  it('switches the scene, quote, image and selected card without navigating', async () => {
    const user = userEvent.setup()
    render(<MemoryRouter><RoleSwitcher /></MemoryRouter>)

    await user.click(screen.getByRole('button', { name: /volunteer share your time/i }))

    expect(screen.getByRole('heading', { name: 'Your time can change a little life.' })).toBeInTheDocument()
    expect(screen.getByText('“Sometimes, being there is the greatest gift of all.”')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /volunteer share your time/i })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /donor make an impact/i })).toHaveAttribute('aria-pressed', 'false')
    expect(document.querySelector('.auth-scene-photo.is-active')).toHaveAttribute('src', '/images/auth/volunteer.jpg')
    expect(document.querySelector('.auth-primary-photo')).toHaveAttribute('src', '/images/child-portrait.jpg')
    expect(window.sessionStorage.getItem('cb_auth_role')).toBe('volunteer')
    expect(screen.getByText('Authentication form')).toBeInTheDocument()
  })

  it('exposes all four roles with their required messages and local image paths', () => {
    render(<MemoryRouter><RoleSwitcher /></MemoryRouter>)

    expect(screen.getByRole('heading', { name: 'Every helping hand builds a brighter future.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /donor make an impact/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /admin coordinate impact/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /organization create change/i })).toBeInTheDocument()
    expect(document.querySelector('[src="/images/child-portrait.jpg"]')).toBeInTheDocument()
    expect(document.querySelector('[src="/images/auth/donor.jpg"]')).toBeInTheDocument()
    expect(document.querySelector('[src="/images/auth/admin.jpg"]')).toBeInTheDocument()
    expect(document.querySelector('[src="/images/auth/organization.jpg"]')).toBeInTheDocument()
  })
})
