import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  autoTable: vi.fn(),
  options: null,
  pageCount: 1,
  savedAs: null,
  pages: [],
  texts: []
}))

vi.mock('jspdf', () => ({
  jsPDF: class {
    constructor(options) {
      mocks.options = options
      this.internal = {
        pageSize: {
          getWidth: () => options.orientation === 'landscape' ? 297 : 210,
          getHeight: () => options.orientation === 'landscape' ? 210 : 297
        },
        getNumberOfPages: () => mocks.pageCount
      }
    }

    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setDrawColor() {}
    line() {}
    setPage(page) { mocks.pages.push(page) }
    text(...args) { mocks.texts.push(args) }
    splitTextToSize(text) { return [text] }
    save(filename) { mocks.savedAs = filename }
  }
}))

vi.mock('jspdf-autotable', () => ({ default: mocks.autoTable }))

import { generatePdfReport, sanitizePdfFilename } from '../src/utils/pdf.js'

describe('PDF report generation', () => {
  beforeEach(() => {
    mocks.autoTable.mockReset()
    mocks.options = null
    mocks.pageCount = 1
    mocks.savedAs = null
    mocks.pages = []
    mocks.texts = []
  })

  it('creates a branded report table and saves a PDF', () => {
    const doc = generatePdfReport({
      title: 'Donation summary',
      subtitle: 'Live report',
      headers: ['Date', 'Amount'],
      rows: [['2026-01-01', 25]],
      filename: 'donation-summary'
    })

    expect(doc).toBeDefined()
    expect(mocks.autoTable).toHaveBeenCalledOnce()
    expect(mocks.autoTable.mock.calls[0][1].head).toEqual([['Date', 'Amount']])
    expect(mocks.autoTable.mock.calls[0][1].body).toEqual([['2026-01-01', '25']])
    expect(mocks.savedAs).toBe('donation-summary.pdf')
    expect(mocks.texts.flat().join(' ')).toContain('CAREBRIDGE AI')
  })

  it('derives table headings and values from object records', () => {
    generatePdfReport({ title: 'Needs', rows: [{ id: 1, category: 'Food' }] })
    expect(mocks.autoTable.mock.calls[0][1].head).toEqual([['id', 'category']])
    expect(mocks.autoTable.mock.calls[0][1].body).toEqual([['1', 'Food']])
  })

  it('renders null and undefined values safely', () => {
    generatePdfReport({ title: 'Values', headers: ['First', 'Second'], rows: [[null, undefined]] })
    expect(mocks.autoTable.mock.calls[0][1].body).toEqual([['—', '—']])
  })

  it('formats array-valued cells as readable text', () => {
    generatePdfReport({ title: 'Values', headers: ['Tags'], rows: [[['food', 'shelter']]] })
    expect(mocks.autoTable.mock.calls[0][1].body).toEqual([['food, shelter']])
  })

  it('rejects invalid titles, headers, and row shapes', () => {
    expect(() => generatePdfReport({ headers: ['A'], rows: [] })).toThrow(/title/)
    expect(() => generatePdfReport({ title: 'Invalid', headers: [], rows: [] })).toThrow(/headers/)
    expect(() => generatePdfReport({ title: 'Invalid', headers: ['A'], rows: [['A', 'B']] })).toThrow(/header count/)
    expect(() => generatePdfReport({ title: 'Invalid', headers: ['A'], rows: [null] })).toThrow(/arrays or records/)
  })

  it('sanitizes filenames and supplies a fallback for unusable names', () => {
    expect(sanitizePdfFilename('../../March report: 2026?.pdf')).toBe('March-report-2026.pdf')
    expect(sanitizePdfFilename('***')).toBe('report.pdf')
  })

  it('numbers every page in a multi-page report', () => {
    mocks.pageCount = 3
    generatePdfReport({ title: 'Long report', headers: ['A'], rows: [['one']] })
    expect(mocks.pages).toEqual([1, 2, 3])
    const footerText = mocks.texts.map((call) => call[0]).filter((text) => typeof text === 'string')
    expect(footerText).toContain('CareBridge AI  ·  Page 1 of 3')
    expect(footerText).toContain('CareBridge AI  ·  Page 3 of 3')
  })

  it('renders an empty-data message while retaining the table header', () => {
    generatePdfReport({ title: 'Empty report', headers: ['Need', 'Status'], rows: [] })
    expect(mocks.autoTable.mock.calls[0][1].head).toEqual([['Need', 'Status']])
    expect(mocks.autoTable.mock.calls[0][1].body).toEqual([['No records found.', '']])
  })

  it('selects portrait or landscape based on table width', () => {
    generatePdfReport({ title: 'Portrait', headers: ['A', 'B'], rows: [] })
    expect(mocks.options.orientation).toBe('portrait')
    generatePdfReport({ title: 'Wide cells', headers: ['A', 'B'], rows: [['x'.repeat(80), 'y']] })
    expect(mocks.options.orientation).toBe('landscape')
    generatePdfReport({ title: 'Landscape', headers: ['A', 'B', 'C', 'D', 'E', 'F'], rows: [] })
    expect(mocks.options.orientation).toBe('landscape')
  })
})
