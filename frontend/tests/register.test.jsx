import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Register from '../src/pages/Register.jsx'
import { ToastProvider } from '../src/context/ToastContext.jsx'

const response = (data, status = 200) => ({
  ok: status < 400,
  status,
  text: async () => JSON.stringify(data)
})

function mount(path = '/register') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <Routes>
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<h1>Sign-in page</h1>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>
  )
}

describe('account registration', () => {
  it('explains why create account is disabled until the password meets policy', async () => {
    const user = userEvent.setup()
    global.fetch = vi.fn(async () => response({ required: false }))

    mount()
    const createButton = screen.getByRole('button', { name: 'Create account' })
    expect(createButton).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('at least 12 characters')

    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'shortpass')
    await user.type(screen.getByPlaceholderText('Repeat your password'), 'shortpass')
    expect(createButton).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('at least 12 characters')

    await user.clear(screen.getByPlaceholderText('At least 12 characters'))
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'ValidPassword12!')
    await user.clear(screen.getByPlaceholderText('Repeat your password'))
    await user.type(screen.getByPlaceholderText('Repeat your password'), 'ValidPassword12!')
    expect(createButton).toBeEnabled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('creates the selected role account and continues to sign in when verification is not required', async () => {
    const user = userEvent.setup()
    global.fetch = vi.fn(async (url, init = {}) => {
      if (String(url).endsWith('/auth/phone-verification/config')) return response({ required: false })
      if (String(url).endsWith('/auth/register')) return response({ id: 1, role: 'donor' }, 201)
      if (String(url).endsWith('/auth/verification/config')) return response({ required: false })
      return response({ detail: 'Unexpected request' }, 404)
    })

    mount('/register?role=donor')
    await user.type(screen.getByPlaceholderText('Your full name'), 'Asha Donor')
    await user.type(screen.getByPlaceholderText('you@example.org'), 'asha@example.org')
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'SafeDonorPass2026!')
    await user.type(screen.getByPlaceholderText('Repeat your password'), 'SafeDonorPass2026!')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: 'Sign-in page' })).toBeInTheDocument()
    const [url, options] = global.fetch.mock.calls.find(([requestUrl]) => String(requestUrl).endsWith('/auth/register'))
    expect(String(url)).toContain('/auth/register')
    expect(JSON.parse(options.body)).toMatchObject({
      email: 'asha@example.org',
      role: 'donor',
      name: 'Asha Donor'
    })
  })

  it('shows registration errors instead of leaving the submit action without feedback', async () => {
    const user = userEvent.setup()
    global.fetch = vi.fn(async (url) => {
      if (String(url).endsWith('/auth/phone-verification/config')) return response({ required: false })
      return response({ detail: 'An account with this email already exists' }, 409)
    })

    mount()
    await user.type(screen.getByPlaceholderText("Hope Children's Home"), 'Hope Home')
    await user.type(screen.getByPlaceholderText('you@example.org'), 'existing@example.org')
    await user.type(screen.getByPlaceholderText('At least 12 characters'), 'SafeOrgPass2026!')
    await user.type(screen.getByPlaceholderText('Repeat your password'), 'SafeOrgPass2026!')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists')
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
  })
})
