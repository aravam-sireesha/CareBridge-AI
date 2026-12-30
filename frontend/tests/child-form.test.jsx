import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import ChildForm from '../src/components/ChildForm.jsx'

describe('ChildForm', () => {
  it('calculates age and saves selected profile and support fields', async () => {
    const onSave = vi.fn().mockResolvedValue({ id: 21 })
    const onClose = vi.fn()
    render(
      <ChildForm
        open
        onClose={onClose}
        child={null}
        user={{ role: 'organization', organization_id: 1 }}
        organizations={[{ id: 1, name: 'Hope Home' }]}
        onSave={onSave}
      />
    )

    const birthYear = new Date().getFullYear() - 10
    fireEvent.change(screen.getByLabelText('Full name (required)'), { target: { value: 'Asha Rao' } })
    fireEvent.change(screen.getByLabelText('Date of birth (required)'), { target: { value: `${birthYear}-01-01` } })
    fireEvent.click(screen.getByLabelText('Education'))
    fireEvent.click(screen.getByLabelText('Medical Assistance'))

    expect(screen.getByLabelText('Calculated age')).toHaveValue(`${new Date().getFullYear() - birthYear} years`)
    fireEvent.click(screen.getByRole('button', { name: /save child profile/i }))

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce())
    const [payload, photo] = onSave.mock.calls[0]
    expect(payload).toMatchObject({
      full_name: 'Asha Rao',
      date_of_birth: `${birthYear}-01-01`,
      support_categories: ['education', 'medical_assistance']
    })
    expect(photo).toBeNull()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('loads existing details for editing without changing the generated child id', () => {
    render(
      <ChildForm
        open
        onClose={vi.fn()}
        child={{ id: 7, full_name: 'Ravi', date_of_birth: '2014-01-01', support_categories: ['education'] }}
        user={{ role: 'organization', organization_id: 1 }}
        onSave={vi.fn()}
      />
    )
    expect(screen.getByText('Child ID:')).toBeInTheDocument()
    expect(screen.getByLabelText('Full name (required)')).toHaveValue('Ravi')
    expect(screen.getByLabelText('Education')).toBeChecked()
  })
})
