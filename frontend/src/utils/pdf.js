import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

const formatCell = (value) => {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '—' : value.toLocaleString()
  if (Array.isArray(value)) return value.map(formatCell).join(', ')
  if (typeof value === 'object') return JSON.stringify(value) ?? '[Object]'
  throw new TypeError('Report cells must contain printable values.')
}

export function sanitizePdfFilename(name) {
  let normalized = String(name || 'report')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(normalized)) normalized = `report-${normalized}`
  return `${normalized || 'report'}.pdf`
}

function normalizeTable(headers, rows) {
  if (!Array.isArray(rows)) throw new TypeError('Report rows must be an array.')
  const columns = headers ?? (rows.length && rows[0] && !Array.isArray(rows[0]) ? Object.keys(rows[0]) : null)
  if (!Array.isArray(columns) || columns.length === 0 || columns.some((header) => typeof header !== 'string' || !header.trim())) {
    throw new TypeError('Report headers must be a non-empty array of names.')
  }
  const body = rows.map((row) => {
    if (Array.isArray(row)) {
      if (row.length !== columns.length) throw new TypeError('Every report row must match the header count.')
      return row.map(formatCell)
    }
    if (row && typeof row === 'object' && !(row instanceof Date)) return columns.map((column) => formatCell(row[column]))
    throw new TypeError('Report rows must be arrays or records.')
  })
  return { columns, body }
}

export function generatePdfReport({ title, subtitle = '', headers, rows, filename, generatedAt = new Date() } = {}) {
  if (typeof title !== 'string' || !title.trim()) throw new TypeError('A report title is required.')
  if (typeof subtitle !== 'string') throw new TypeError('Report subtitle must be text.')
  const { columns, body } = normalizeTable(headers, rows)
  const timestamp = generatedAt instanceof Date ? generatedAt : new Date(generatedAt)
  if (Number.isNaN(timestamp.getTime())) throw new TypeError('Report generation time must be a valid date.')
  const estimatedWidth = columns.reduce((width, column, index) => {
    const widestCell = body.reduce((widest, row) => Math.max(widest, row[index].length), column.length)
    return width + Math.min(widestCell, 30)
  }, 0)
  const orientation = columns.length >= 6 || estimatedWidth > 85
    ? 'landscape'
    : 'portrait'
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 14
  const stamp = timestamp.toLocaleString()

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(13, 116, 121)
  doc.text('CAREBRIDGE AI', margin, 15)
  doc.setFontSize(18)
  doc.setTextColor(19, 42, 63)
  doc.text(title.trim(), margin, 25)
  let startY = 31
  if (subtitle.trim()) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(82, 98, 112)
    const lines = doc.splitTextToSize(subtitle.trim(), pageWidth - margin * 2)
    doc.text(lines, margin, startY)
    startY += lines.length * 4 + 2
  }
  doc.setFontSize(8)
  doc.setTextColor(82, 98, 112)
  doc.text(`Generated ${stamp}  ·  ${body.length} record${body.length === 1 ? '' : 's'}`, margin, startY)
  startY += 5

  const tableBody = body.length ? body : [[`No records found.`, ...Array(columns.length - 1).fill('')]]
  autoTable(doc, {
    head: [columns],
    body: tableBody,
    startY,
    margin: { left: margin, right: margin, top: 14, bottom: 20 },
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.5, overflow: 'linebreak', textColor: [39, 55, 69], lineColor: [220, 229, 232] },
    headStyles: { fillColor: [13, 116, 121], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [241, 247, 248] },
    didParseCell: (data) => {
      if (!body.length && data.section === 'body' && data.column.index === 0) data.cell.styles.fontStyle = 'italic'
    }
  })

  const pageCount = doc.internal.getNumberOfPages()
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page)
    const pageHeight = doc.internal.pageSize.getHeight()
    doc.setDrawColor(220, 229, 232)
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(82, 98, 112)
    doc.text(`CareBridge AI  ·  Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' })
  }
  doc.save(sanitizePdfFilename(filename || `carebridge-${title}`))
  return doc
}
