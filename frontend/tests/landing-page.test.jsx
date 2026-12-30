import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '../src/App.jsx'
import { AuthProvider } from '../src/context/AuthContext.jsx'
import { ThemeProvider } from '../src/context/ThemeContext.jsx'
import { ToastProvider } from '../src/context/ToastContext.jsx'

const mount = () => render(
  <MemoryRouter initialEntries={['/']}>
    <ThemeProvider><ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider></ThemeProvider>
  </MemoryRouter>
)

beforeEach(() => {
  document.documentElement.classList.remove('dark')
  localStorage.clear()
  global.fetch = vi.fn()
})

describe('public landing page', () => {
  it('renders the static teal-and-white information sections without photographs or live data', () => {
    mount()

    expect(screen.getByRole('heading', { level: 1, name: 'Every Child Deserves to Be Seen.' })).toBeInTheDocument()
    expect(screen.getAllByText('Connecting Hearts, Fulfilling Needs.').length).toBeGreaterThan(0)
    expect(within(document.getElementById('home')).getByText(/CareBridge AI connects verified child-care organizations with donors and volunteers/i)).toBeInTheDocument()
    for (const id of ['home', 'explore', 'organizations', 'about', 'how', 'needs', 'ai', 'trust', 'impact', 'contact']) {
      expect(document.getElementById(id)).not.toBeNull()
    }

    expect(screen.getByRole('heading', { name: 'Explore CareBridge AI' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'One Platform. Many Ways to Make a Difference.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Supporting Every Essential Need.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'AI-Powered Assistance' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Transparency and Trust' })).toBeInTheDocument()
    expect(document.querySelectorAll('#how ol > li')).toHaveLength(5)
    expect(document.querySelectorAll('#needs article')).toHaveLength(4)
    expect(document.querySelectorAll('#ai article')).toHaveLength(6)
    expect(document.querySelectorAll('#trust article')).toHaveLength(4)

    expect(document.querySelector('.lp img')).toBeNull()
    expect(document.querySelector('[role="progressbar"]')).toBeNull()
    expect(document.body.textContent).not.toMatch(/latest updates|live updates|live figures|urgent needs|try again|api offline/i)
    expect(global.fetch).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: /skip to main content/i })).toHaveAttribute('href', '#main')
  })

  it('keeps portal navigation and maps public actions to existing account routes', () => {
    mount()

    const navigation = screen.getByRole('navigation', { name: 'Main' })
    for (const [label, href] of [
      ['Home', '#home'],
      ['About Us', '#about'],
      ['How It Works', '#how'],
      ['Organizations', '#organizations'],
      ['Our Impact', '#impact'],
      ['Contact', '#contact']
    ]) {
      expect(within(navigation).getByRole('link', { name: label })).toHaveAttribute('href', href)
    }

    expect(within(document.getElementById('home')).getByRole('link', { name: /donate resources/i })).toHaveAttribute('href', '/register?role=donor')
    expect(within(document.getElementById('home')).getByRole('link', { name: /become a volunteer/i })).toHaveAttribute('href', '/register?role=volunteer')
    expect(within(document.getElementById('home')).getByRole('link', { name: /find support/i })).toHaveAttribute('href', '/register?role=organization')
    expect(screen.getByRole('link', { name: /register your organization/i })).toHaveAttribute('href', '/register?role=organization')

    const footer = document.getElementById('contact')
    expect(within(footer).getByRole('link', { name: 'Forgot Password' })).toHaveAttribute('href', '/forgot-password')
    expect(within(footer).getByRole('link', { name: 'Administrator Login' })).toHaveAttribute('href', '/admin/login')
    expect(within(footer).getByText(/© 2026 CareBridge AI/)).toBeInTheDocument()
  })

  it('opens and closes responsive navigation links', async () => {
    const user = userEvent.setup()
    mount()

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const mobileNavigation = screen.getByRole('navigation', { name: 'Mobile' })
    expect(mobileNavigation).toBeInTheDocument()
    await user.click(within(mobileNavigation).getByRole('link', { name: 'About Us' }))
    expect(screen.queryByRole('navigation', { name: 'Mobile' })).not.toBeInTheDocument()
  })

  it('uses a glass header with account access, a theme toggle, and a responsive menu', async () => {
    mount()

    const header = document.querySelector('.lp-header')
    expect(within(header).getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register')
    expect(within(header).getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/login')
    expect(within(header).getByRole('button', { name: /switch to (dark|light) mode/i })).toBeInTheDocument()
    expect(within(header).getByRole('button', { name: 'Open menu' })).toBeInTheDocument()
  })
})
