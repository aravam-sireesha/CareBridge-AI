import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Donations from '../src/pages/Donations.jsx'
import { api } from '../src/api/client.js'

const authState = vi.hoisted(() => ({ user: { role: 'organization', name: 'Test Organization' } }))

vi.mock('../src/api/client.js', () => ({
  api: {
    listDonations: vi.fn(),
    listDonors: vi.fn(),
    listNeeds: vi.fn(),
    createDonation: vi.fn(),
    upiDonationOptions: vi.fn(),
    createUpiDonation: vi.fn(),
    submitUpiReference: vi.fn(),
    upiDonationAudit: vi.fn(),
    documentsList: vi.fn(),
    documentUrl: vi.fn(),
    documentUpload: vi.fn(),
    fetchProtectedBlobUrl: vi.fn(),
    myUpiDonations: vi.fn(),
    upiImpact: vi.fn(),
    organizationUpiDonations: vi.fn(),
    upiAuditHistory: vi.fn(),
    upiReceipt: vi.fn()
  }
}))

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => authState
}))

vi.mock('../src/context/ToastContext.jsx', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() })
}))

vi.mock('../src/components/Layout.jsx', () => ({
  default: ({ children }) => <>{children}</>
}))

const renderDonations = () => render(<MemoryRouter><Donations /></MemoryRouter>)

describe('donation need selection', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    authState.user = { role: 'organization', name: 'Test Organization' }
    api.listDonations.mockResolvedValue([])
    api.listDonors.mockResolvedValue([])
    api.listNeeds.mockResolvedValue([])
    api.upiDonationOptions.mockResolvedValue({ organizations: [] })
    api.createUpiDonation.mockResolvedValue({})
    api.upiDonationAudit.mockResolvedValue({ entries: [] })
    api.documentsList.mockResolvedValue({ documents: [] })
    api.myUpiDonations.mockResolvedValue({ donations: [], summary: {} })
    api.upiImpact.mockResolvedValue({ allocations: [], confirmed_amount_paise: 0 })
    api.organizationUpiDonations.mockResolvedValue({ donations: [], allocations: [], counts: {}, need_breakdown: [], verified_amount_paise: 0 })
    api.upiAuditHistory.mockResolvedValue({ events: [] })
  })

  async function openDonationForm() {
    renderDonations()
    fireEvent.click(await screen.findByRole('button', { name: /record donation/i }))
    return screen.findByRole('dialog')
  }

  it('explains when the current organization has no needs', async () => {
    const dialog = await openDonationForm()
    const needSelect = within(dialog).getByRole('combobox', { name: /for need/i })

    expect(await within(dialog).findByText(/no needs are available for your organization/i)).toBeInTheDocument()
    expect(needSelect).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: /save donation/i })).toBeDisabled()
  })

  it('shows request errors and lets the user retry loading needs', async () => {
    api.listNeeds
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce([{ id: 7, category: 'Food' }])
    const dialog = await openDonationForm()

    expect(await within(dialog).findByText('Could not load needs: Network error')).toBeInTheDocument()
    expect(within(dialog).getByRole('combobox', { name: /for need/i })).toBeDisabled()
    fireEvent.click(within(dialog).getByRole('button', { name: /retry loading needs/i }))

    await waitFor(() => {
      expect(within(dialog).getByRole('option', { name: 'Food (#7)' })).toBeInTheDocument()
    })
    expect(within(dialog).getByRole('combobox', { name: /for need/i })).toBeEnabled()
  })

  it('renders eligible Direct UPI organizations dynamically with categories and a donate action', async () => {
    authState.user = { role: 'donor', name: 'Test Donor' }
    api.upiDonationOptions.mockResolvedValue({
      organizations: [{
        id: 21,
        name: 'Hope Home',
        organization_display_name: 'Hope Home',
        description: 'Supporting local students.',
        upi_id: 'hope@bank',
        needs: [{ id: 8, category: 'Education' }, { id: 9, category: 'Food' }]
      }]
    })
    api.myUpiDonations.mockResolvedValue({ donations: [], summary: {} })

    renderDonations()

    expect(await screen.findByText('Hope Home')).toBeInTheDocument()
    expect(screen.getByText('Supporting local students.')).toBeInTheDocument()
    expect(screen.getAllByText('Education').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Food').length).toBeGreaterThan(0)
    expect(screen.queryByText(/razorpay/i)).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /donate now/i }).length).toBeGreaterThan(0)
  })

  it('creates a pending Direct UPI donation, displays required notice, and submits UTR without auto-verifying', async () => {
    authState.user = { role: 'donor', name: 'Test Donor' }
    api.upiDonationOptions.mockResolvedValue({
      organizations: [{ id: 31, name: 'UPI Home', organization_display_name: 'UPI Home Trust', upi_id: 'hope@bank', needs: [{ id: 9, title: 'Meals' }] }]
    })
    api.myUpiDonations.mockResolvedValue({ donations: [], summary: {} })
    api.upiImpact.mockResolvedValue({ allocations: [], confirmed_amount_paise: 0 })
    api.createUpiDonation.mockResolvedValue({
      id: 55,
      organization_id: 31,
      organization_display_name: 'UPI Home Trust',
      amount_paise: 50000,
      receipt: 'cb_ref55',
      donation_reference: 'cb_ref55',
      purpose: 'General support',
      status: 'pending',
      upi_id: 'hope@bank',
      upi_uri: 'upi://pay?pa=hope%40bank&pn=UPI%20Home%20Trust&am=500.00&cu=INR&tn=General%20support%20%7C%20Ref%20cb_ref55&tr=cb_ref55',
      qr_svg_data_uri: 'data:image/svg+xml;base64,PHN2Zy8+'
    })
    api.submitUpiReference.mockResolvedValue({
      id: 55,
      organization_id: 31,
      amount_paise: 50000,
      status: 'submitted_for_verification',
      transaction_reference: '123456789012'
    })
    renderDonations()

    fireEvent.click(await screen.findByRole('button', { name: /donate now/i }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Direct UPI QR – Real Money/i)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '₹100' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '₹500' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '₹1,000' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '₹2,000' })).toBeInTheDocument()
    expect(within(dialog).queryByText(/razorpay/i)).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: /create upi payment/i }))
    expect(await within(dialog).findByText('hope@bank')).toBeInTheDocument()
    expect(within(dialog).getByText(/Scan this QR using your UPI application/i)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /copy upi id/i })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /download qr/i })).toBeInTheDocument()
    expect(api.createUpiDonation).toHaveBeenCalledWith(expect.objectContaining({ organization_id: 31, amount_rupees: 500 }))

    fireEvent.change(within(dialog).getByRole('textbox', { name: /upi transaction reference/i }), { target: { value: '123456789012' } })
    fireEvent.click(within(dialog).getByRole('button', { name: /submit reference for verification/i }))
    expect((await within(dialog).findAllByText(/submitted for verification/i)).length).toBeGreaterThan(0)
    expect(api.submitUpiReference).toHaveBeenCalledWith(
      55,
      expect.objectContaining({ transaction_reference: '123456789012', amount_rupees: 500 })
    )
  })
})
