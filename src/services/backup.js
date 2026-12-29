// Sao lưu và khôi phục đánh dấu/ghi chú dạng JSON phiên bản 1 (Bước 9).
// Tệp sao lưu chỉ chứa ghi chú và đánh dấu: không có Blob EPUB, vị trí đọc
// hay bản dịch. Nhập là bổ sung/cập nhật theo dấu vân tay sách + CFI.

import { db } from '../db/db.js'
import {
  cleanQuote,
  HIGHLIGHT_COLORS,
  isAnnotationEmpty,
  MAX_CFI_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_QUOTE_LENGTH,
  normalizeAnnotationNote,
  normalizeHighlightColor,
} from '../utils/annotation.js'

export const BACKUP_FORMAT = 'tu-sach-backup'
export const BACKUP_VERSION = 1
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024
const MAX_BOOKS_IN_FILE = 2000
const MAX_RECORDS_IN_FILE = 100000
const MAX_UID_LENGTH = 200
const MAX_SPINE_HREF_LENGTH = 1000
const MAX_META_LENGTH = 500
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/

export const BACKUP_ERROR_TEXT = {
  JSON_INVALID: 'Tệp JSON bị hỏng hoặc sai cú pháp, nên không nhập được.',
  EMPTY_FILE: 'Tệp JSON rỗng, không có dữ liệu.',
  TOO_LARGE: 'Tệp JSON quá lớn (tối đa 5 MB), nên không nhập được.',
  WRONG_FORMAT: 'Tệp này không phải bản sao lưu của Tủ Sách (sai tên định dạng).',
  UNSUPPORTED_VERSION: 'Bản sao lưu thuộc phiên bản không được hỗ trợ.',
  BAD_STRUCTURE: 'Tệp JSON sai cấu trúc bản sao lưu, nên không nhập được.',
  TOO_MANY_RECORDS: 'Tệp có quá nhiều mục, nên không nhập được.',
  READ_FAILED: 'Không đọc được tệp JSON. Hãy thử chọn lại.',
  BOOK_NOT_FOUND: 'Không tìm thấy sách cần xuất trong thư viện.',
  WRITE_FAILED: 'Không ghi được tệp sao lưu.',
  UNKNOWN: 'Có lỗi khi xử lý bản sao lưu. Hãy thử lại.',
}

export function backupErrorText(error) {
  const code = error?.code
  return (code && BACKUP_ERROR_TEXT[code]) || BACKUP_ERROR_TEXT.UNKNOWN
}

function createBackupError(code, cause) {
  const error = new Error(code)
  error.code = code
  if (cause) error.cause = cause
  return error
}

function createAnnotationId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function safeText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function normalizeFingerprint(value) {
  if (typeof value !== 'string') return ''
  const fingerprint = value.trim().toLowerCase()
  return FINGERPRINT_PATTERN.test(fingerprint) ? fingerprint : ''
}

/** Kiểm tra CFI có đúng cú pháp epubcfi(...) và đọc được không. */
export function isValidCfiRange(cfiRange) {
  if (typeof cfiRange !== 'string') return false
  const value = cfiRange.trim()
  if (!value || value.length > MAX_CFI_LENGTH) return false
  if (!value.startsWith('epubcfi(') || !value.endsWith(')')) return false
  const CFI = typeof window !== 'undefined' ? window?.ePub?.CFI : null
  if (typeof CFI === 'function') {
    try {
      const parsed = new CFI(value)
      return typeof parsed.spinePos === 'number' && parsed.spinePos >= 0
    } catch {
      return false
    }
  }
  // Dự phòng khi không có epub.js (ví dụ chạy hàm thuần ngoài trình duyệt).
  return /^epubcfi\(\/\d+\/\d+/.test(value)
}

/** Kiểm tra và chuẩn hóa một annotation trong tệp nhập. Trả về null nếu lỗi. */
export function validateBackupAnnotation(raw) {
  if (!isPlainObject(raw)) return null

  const cfiRange = typeof raw.cfiRange === 'string' ? raw.cfiRange.trim() : ''
  if (!isValidCfiRange(cfiRange)) return null

  if (typeof raw.quote !== 'string') return null
  const quote = cleanQuote(raw.quote)
  if (!quote || quote.length > MAX_QUOTE_LENGTH) return null

  let color = null
  if (raw.color !== undefined && raw.color !== null && raw.color !== '') {
    if (typeof raw.color !== 'string' || !HIGHLIGHT_COLORS.includes(raw.color)) return null
    color = raw.color
  }

  let note = null
  if (raw.note !== undefined && raw.note !== null) {
    if (typeof raw.note !== 'string') return null
    note = normalizeAnnotationNote(raw.note)
    if (note && note.length > MAX_NOTE_LENGTH) return null
  }

  if (!color && !note) return null

  const updatedAt = Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? Math.floor(raw.updatedAt) : 0
  if (!updatedAt) return null
  const createdAt =
    Number.isFinite(raw.createdAt) && raw.createdAt > 0 ? Math.floor(raw.createdAt) : updatedAt

  const spineHref = typeof raw.spineHref === 'string' ? raw.spineHref.slice(0, MAX_SPINE_HREF_LENGTH) : ''
  const uid =
    typeof raw.uid === 'string' && raw.uid.trim() && raw.uid.trim().length <= MAX_UID_LENGTH
      ? raw.uid.trim()
      : null

  return { uid, cfiRange, spineHref, quote, color, note, createdAt, updatedAt }
}

/**
 * Đọc và kiểm tra toàn bộ văn bản JSON.
 * Lỗi cấu trúc/định dạng/phiên bản thì từ chối cả tệp (ném lỗi có `code`).
 * Bản ghi lỗi riêng lẻ thì bỏ qua và đếm lại.
 */
export function parseBackupText(text) {
  if (typeof text !== 'string' || !text.trim()) throw createBackupError('EMPTY_FILE')

  let root
  try {
    root = JSON.parse(text)
  } catch {
    throw createBackupError('JSON_INVALID')
  }
  if (!isPlainObject(root)) throw createBackupError('BAD_STRUCTURE')
  if (root.format !== BACKUP_FORMAT) throw createBackupError('WRONG_FORMAT')
  if (typeof root.version !== 'number') throw createBackupError('BAD_STRUCTURE')
  if (root.version !== BACKUP_VERSION) throw createBackupError('UNSUPPORTED_VERSION')
  if (typeof root.exportedAt !== 'string' || !root.exportedAt.trim()) {
    throw createBackupError('BAD_STRUCTURE')
  }
  if (!Array.isArray(root.books)) throw createBackupError('BAD_STRUCTURE')
  if (root.books.length > MAX_BOOKS_IN_FILE) throw createBackupError('TOO_MANY_RECORDS')

  let invalidAnnotations = 0
  let invalidBooks = 0
  let recordCount = 0
  const books = []

  for (const rawBook of root.books) {
    if (!isPlainObject(rawBook)) {
      invalidBooks += 1
      continue
    }
    const bookFingerprint = normalizeFingerprint(rawBook.bookFingerprint)
    if (!bookFingerprint || !Array.isArray(rawBook.annotations)) {
      invalidBooks += 1
      continue
    }
    if (rawBook.annotations.length > MAX_RECORDS_IN_FILE) throw createBackupError('TOO_MANY_RECORDS')

    const annotations = []
    for (const rawAnnotation of rawBook.annotations) {
      recordCount += 1
      if (recordCount > MAX_RECORDS_IN_FILE) throw createBackupError('TOO_MANY_RECORDS')
      const annotation = validateBackupAnnotation(rawAnnotation)
      if (annotation) annotations.push(annotation)
      else invalidAnnotations += 1
    }

    books.push({
      bookFingerprint,
      title: safeText(rawBook.title, MAX_META_LENGTH),
      author: safeText(rawBook.author, MAX_META_LENGTH),
      fileName: safeText(rawBook.fileName, MAX_META_LENGTH),
      annotations,
    })
  }

  return {
    document: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: root.exportedAt.trim(),
      books,
    },
    invalidAnnotations,
    invalidBooks,
  }
}

/** Đọc tệp JSON do người dùng chọn, giới hạn dung lượng trước khi đọc. */
export async function readBackupFile(file) {
  if (!file) throw createBackupError('READ_FAILED')
  const size = Number(file.size) || 0
  if (size === 0) throw createBackupError('EMPTY_FILE')
  if (size > MAX_BACKUP_BYTES) throw createBackupError('TOO_LARGE')

  let text
  try {
    text = typeof file.text === 'function' ? await file.text() : await new Response(file).text()
  } catch (error) {
    throw createBackupError('READ_FAILED', error)
  }
  return parseBackupText(text)
}

function dateStamp(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date()
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function slugifyTitle(title) {
  const ascii = String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
  const slug = ascii
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return slug || 'sach'
}

export function buildBackupFileName(book, date = new Date()) {
  const stamp = dateStamp(date)
  return book
    ? `tu-sach-${slugifyTitle(book.title || book.fileName)}-${stamp}.json`
    : `tu-sach-${stamp}.json`
}

/** Dựng đối tượng JSON v1 từ danh sách sách và annotation đang có. */
export function buildBackupDocument(books, annotations, { now = Date.now() } = {}) {
  const listBooks = Array.isArray(books) ? books : []
  const listAnnotations = Array.isArray(annotations) ? annotations : []

  const annotationsByBook = new Map()
  for (const row of listAnnotations) {
    if (!row || !row.bookId) continue
    const cfiRange = typeof row.cfiRange === 'string' ? row.cfiRange.trim() : ''
    if (!cfiRange) continue
    if (isAnnotationEmpty(row)) continue
    const list = annotationsByBook.get(row.bookId) || []
    list.push({
      uid: String(row.id || ''),
      cfiRange,
      spineHref: typeof row.spineHref === 'string' ? row.spineHref : '',
      quote: cleanQuote(row.quote),
      color: normalizeHighlightColor(row.color),
      note: normalizeAnnotationNote(row.note),
      createdAt: Number(row.createdAt) || 0,
      updatedAt: Number(row.updatedAt) || Number(row.createdAt) || 0,
    })
    annotationsByBook.set(row.bookId, list)
  }

  const exportedBooks = listBooks
    .filter((book) => book && book.id)
    .map((book) => {
      const list = (annotationsByBook.get(book.id) || []).sort(
        (a, b) => a.createdAt - b.createdAt || a.updatedAt - b.updatedAt,
      )
      return {
        bookFingerprint: String(book.fingerprint || '').toLowerCase(),
        title: String(book.title || ''),
        author: String(book.author || ''),
        fileName: String(book.fileName || ''),
        annotations: list,
      }
    })

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    books: exportedBooks,
  }
}

/** Chuẩn bị dữ liệu xuất: toàn bộ thư viện hoặc một sách. */
export async function exportBackupData(bookId = null, now = Date.now()) {
  const allBooks = await db.books.toArray()
  const selectedBooks = bookId ? allBooks.filter((book) => book.id === bookId) : allBooks
  if (bookId && selectedBooks.length === 0) throw createBackupError('BOOK_NOT_FOUND')
  const ids = new Set(selectedBooks.map((book) => book.id))
  const allAnnotations = await db.annotations.toArray()
  const selectedAnnotations = allAnnotations.filter((row) => ids.has(row.bookId))

  const document = buildBackupDocument(selectedBooks, selectedAnnotations, { now })
  const json = JSON.stringify(document, null, 2)
  const fileName = buildBackupFileName(bookId ? selectedBooks[0] : null, new Date(now))
  const annotationCount = document.books.reduce((total, book) => total + book.annotations.length, 0)
  return {
    document,
    json,
    fileName,
    counts: { books: document.books.length, annotations: annotationCount },
  }
}

/**
 * Đưa tệp JSON ra ngoài: ưu tiên Web Share API (lưu vào Files/iCloud trên iPhone),
 * nếu không dùng được thì tải tệp theo cách thông thường.
 * Trả về { method: 'share' | 'download' | 'cancelled' }.
 */
export async function deliverBackupFile(json, fileName) {
  const nav = globalThis.navigator
  const FileCtor = globalThis.File
  let file = null
  if (typeof FileCtor === 'function') {
    try {
      file = new FileCtor([json], fileName, { type: 'application/json' })
    } catch {
      file = null
    }
  }

  if (file && nav && typeof nav.share === 'function' && typeof nav.canShare === 'function') {
    let canShare = false
    try {
      canShare = Boolean(nav.canShare({ files: [file] }))
    } catch {
      canShare = false
    }
    if (canShare) {
      try {
        await nav.share({ files: [file], title: fileName })
        return { method: 'share' }
      } catch (error) {
        if (error?.name === 'AbortError') return { method: 'cancelled' }
        // Lỗi khác (ví dụ không cho phép chia sẻ): thử tải tệp thay thế.
      }
    }
  }

  try {
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.rel = 'noopener'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(url)
      } catch {
        // Bỏ qua.
      }
    }, 5000)
  } catch (error) {
    throw createBackupError('WRITE_FAILED', error)
  }
  return { method: 'download' }
}

function cloneRecord(annotation) {
  return {
    uid: annotation.uid || null,
    cfiRange: annotation.cfiRange,
    spineHref: annotation.spineHref || '',
    quote: annotation.quote,
    color: annotation.color || null,
    note: annotation.note || null,
    createdAt: annotation.createdAt,
    updatedAt: annotation.updatedAt,
  }
}

/**
 * Lập kế hoạch nhập (thuần, không ghi DB): ghép theo dấu vân tay sách + cfiRange.
 * Bản updatedAt mới hơn thắng; cũ hơn hoặc bằng bị bỏ qua.
 */
export function buildImportPlan(document, bookRows, annotationRows, meta = {}) {
  const booksByFingerprint = new Map()
  for (const book of bookRows || []) {
    if (book?.id && book?.fingerprint) {
      booksByFingerprint.set(String(book.fingerprint).toLowerCase(), book)
    }
  }

  const existingByBook = new Map()
  for (const row of annotationRows || []) {
    if (!row?.bookId || !row?.cfiRange) continue
    let map = existingByBook.get(row.bookId)
    if (!map) {
      map = new Map()
      existingByBook.set(row.bookId, map)
    }
    const prev = map.get(row.cfiRange)
    if (!prev || (row.updatedAt || 0) > (prev.updatedAt || 0)) map.set(row.cfiRange, row)
  }

  // Gộp các mục cùng dấu vân tay trong tệp.
  const grouped = new Map()
  for (const book of document?.books || []) {
    const fingerprint = normalizeFingerprint(book.bookFingerprint)
    if (!fingerprint) continue
    let group = grouped.get(fingerprint)
    if (!group) {
      group = {
        fingerprint,
        title: book.title || '',
        author: book.author || '',
        fileName: book.fileName || '',
        annotations: [],
      }
      grouped.set(fingerprint, group)
    }
    if (!group.title && book.title) group.title = book.title
    if (!group.fileName && book.fileName) group.fileName = book.fileName
    for (const annotation of book.annotations || []) group.annotations.push(annotation)
  }

  const matchedBooks = []
  const missingBooks = []
  const operations = []
  let added = 0
  let updated = 0
  let skipped = 0

  for (const group of grouped.values()) {
    const book = booksByFingerprint.get(group.fingerprint)
    if (!book) {
      missingBooks.push({
        fingerprint: group.fingerprint,
        title: group.title || group.fileName || 'Sách không rõ tên',
        fileName: group.fileName || '',
        annotationCount: group.annotations.length,
      })
      continue
    }

    // Trong cùng tệp, cùng cfiRange chỉ giữ bản updatedAt mới nhất.
    const byCfi = new Map()
    for (const annotation of group.annotations) {
      const prev = byCfi.get(annotation.cfiRange)
      if (!prev) {
        byCfi.set(annotation.cfiRange, annotation)
      } else {
        skipped += 1
        if (annotation.updatedAt > prev.updatedAt) byCfi.set(annotation.cfiRange, annotation)
      }
    }

    const existing = existingByBook.get(book.id) || new Map()
    let bookAdds = 0
    let bookUpdates = 0
    for (const annotation of byCfi.values()) {
      const current = existing.get(annotation.cfiRange)
      if (!current) {
        operations.push({
          type: 'add',
          bookId: book.id,
          fingerprint: book.fingerprint,
          record: cloneRecord(annotation),
        })
        added += 1
        bookAdds += 1
      } else if (annotation.updatedAt > (current.updatedAt || 0)) {
        operations.push({
          type: 'update',
          bookId: book.id,
          fingerprint: book.fingerprint,
          existingId: current.id,
          record: cloneRecord(annotation),
        })
        updated += 1
        bookUpdates += 1
      } else {
        skipped += 1
      }
    }

    matchedBooks.push({
      bookId: book.id,
      fingerprint: book.fingerprint,
      title: book.title || group.title || '',
      fileName: book.fileName || group.fileName || '',
      adds: bookAdds,
      updates: bookUpdates,
    })
  }

  return {
    matchedBooks,
    missingBooks,
    operations,
    summary: {
      matchedBookCount: matchedBooks.length,
      missingBookCount: missingBooks.length,
      added,
      updated,
      skipped,
      invalidAnnotations: Number(meta.invalidAnnotations) || 0,
      invalidBooks: Number(meta.invalidBooks) || 0,
      totalOperations: added + updated,
    },
  }
}

/** Đọc thư viện hiện tại và lập kế hoạch nhập để xem trước. */
export async function previewBackupImport(parsed) {
  const document = parsed?.document
  if (!document) throw createBackupError('BAD_STRUCTURE')
  const [bookRows, annotationRows] = await Promise.all([db.books.toArray(), db.annotations.toArray()])
  return buildImportPlan(document, bookRows, annotationRows, {
    invalidAnnotations: parsed.invalidAnnotations || 0,
    invalidBooks: parsed.invalidBooks || 0,
  })
}

/**
 * Ghi kế hoạch nhập vào DB trong một giao dịch: được hết hay không được gì.
 * Không đụng tới `progress` hay `translations`.
 */
export async function applyBackupImport(plan) {
  const operations = Array.isArray(plan?.operations) ? plan.operations : []
  if (operations.length === 0) return { added: 0, updated: 0, skipped: 0 }

  let added = 0
  let updated = 0
  let skipped = 0

  await db.transaction('rw', db.books, db.annotations, async () => {
    const bookCache = new Map()
    const existingCache = new Map()

    for (const operation of operations) {
      const record = operation?.record
      if (!operation?.bookId || !record || typeof record.cfiRange !== 'string' || !record.cfiRange) {
        skipped += 1
        continue
      }

      let book = bookCache.get(operation.bookId)
      if (book === undefined) {
        book = await db.books.get(operation.bookId)
        bookCache.set(operation.bookId, book)
      }
      if (
        !book ||
        String(book.fingerprint || '').toLowerCase() !==
          String(operation.fingerprint || '').toLowerCase()
      ) {
        skipped += 1
        continue
      }

      const cfiRange = record.cfiRange.trim()
      const quote = cleanQuote(record.quote)
      const color = normalizeHighlightColor(record.color)
      const note = normalizeAnnotationNote(record.note)
      const createdAt =
        Number.isFinite(record.createdAt) && record.createdAt > 0
          ? Math.floor(record.createdAt)
          : Number(record.updatedAt) || Date.now()
      const updatedAt =
        Number.isFinite(record.updatedAt) && record.updatedAt > 0
          ? Math.floor(record.updatedAt)
          : 0

      if (
        !cfiRange ||
        cfiRange.length > MAX_CFI_LENGTH ||
        !quote ||
        quote.length > MAX_QUOTE_LENGTH ||
        (note && note.length > MAX_NOTE_LENGTH) ||
        (!color && !note) ||
        !updatedAt
      ) {
        skipped += 1
        continue
      }

      let byCfi = existingCache.get(operation.bookId)
      if (!byCfi) {
        const rows = await db.annotations.where('bookId').equals(operation.bookId).toArray()
        byCfi = new Map()
        for (const row of rows) {
          if (!row?.cfiRange) continue
          const previous = byCfi.get(row.cfiRange)
          if (!previous || (row.updatedAt || 0) > (previous.updatedAt || 0)) {
            byCfi.set(row.cfiRange, row)
          }
        }
        existingCache.set(operation.bookId, byCfi)
      }

      const fields = {
        spineHref: typeof record.spineHref === 'string' ? record.spineHref : '',
        quote,
        color,
        note,
        createdAt,
        updatedAt,
      }
      const existing = byCfi.get(cfiRange)
      if (existing) {
        if (updatedAt > (existing.updatedAt || 0)) {
          await db.annotations.update(existing.id, fields)
          byCfi.set(cfiRange, { ...existing, ...fields })
          updated += 1
        } else {
          skipped += 1
        }
      } else {
        const newRecord = {
          id: createAnnotationId(),
          bookId: operation.bookId,
          cfiRange,
          ...fields,
        }
        await db.annotations.add(newRecord)
        byCfi.set(cfiRange, newRecord)
        added += 1
      }
    }
  })

  return { added, updated, skipped }
}
