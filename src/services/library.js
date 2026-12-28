// Thư viện sách: nhập EPUB từ Files, kiểm tra bằng epub.js, tính dấu vân tay
// SHA-256, chống trùng, lưu Blob + metadata vào Dexie, liệt kê và xóa (Bước 4).
// Mở sách đã lưu và lưu/khôi phục vị trí đọc (Bước 5).

import { db } from '../db/db.js'
import { sha256Hex } from '../utils/sha256.js'
import {
  cleanQuote,
  isAnnotationEmpty,
  MAX_NOTE_LENGTH,
  MAX_QUOTE_LENGTH,
  normalizeAnnotationNote,
  normalizeHighlightColor,
} from '../utils/annotation.js'

const EPUB_NAME_PATTERN = /\.epub$/i
const OPEN_TIMEOUT_MS = 15000

function createLibraryError(code, cause) {
  const error = new Error(code)
  error.code = code
  if (cause) error.cause = cause
  return error
}

function cleanMetadataValue(value) {
  if (Array.isArray(value)) return cleanMetadataValue(value[0])
  return typeof value === 'string' ? value.trim() : ''
}

function fallbackTitle(fileName) {
  const name = String(fileName || '')
    .replace(EPUB_NAME_PATTERN, '')
    .trim()
  return name || 'Sách không tên'
}

function createAnnotationId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function hasOwn(object, key) {
  return Boolean(object) && Object.prototype.hasOwnProperty.call(object, key)
}

function noteForStorage(value) {
  const note = normalizeAnnotationNote(value)
  if (note && note.length > MAX_NOTE_LENGTH) {
    throw createLibraryError('NOTE_TOO_LONG')
  }
  return note
}

/**
 * Tạo hoặc cập nhật bản ghi annotation theo (bookId, cfiRange).
 * Trả về bản ghi đã lưu, hoặc null nếu sau khi cập nhật không còn màu/ghi chú.
 */
export async function addAnnotation(bookId, data) {
  if (!bookId) throw createLibraryError('MISSING_BOOK')
  const cfiRange = String(data?.cfiRange || '').trim()
  if (!cfiRange) throw createLibraryError('MISSING_CFI')

  // Tránh bản ghi trùng cùng CFI: cập nhật bản cũ thay vì thêm mới.
  const existingRows = await db.annotations.where('bookId').equals(bookId).toArray()
  const existing = existingRows.find((row) => row.cfiRange === cfiRange)
  if (existing) {
    const patch = {}
    if (hasOwn(data, 'color')) patch.color = normalizeHighlightColor(data.color)
    if (hasOwn(data, 'note')) patch.note = noteForStorage(data.note)
    if (hasOwn(data, 'quote')) patch.quote = cleanQuote(data.quote).slice(0, MAX_QUOTE_LENGTH)
    if (hasOwn(data, 'spineHref')) patch.spineHref = String(data.spineHref || '')
    if (Object.keys(patch).length > 0) await updateAnnotation(existing.id, patch)
    const refreshed = await db.annotations.get(existing.id)
    if (refreshed && isAnnotationEmpty(refreshed)) {
      await db.annotations.delete(existing.id)
      return null
    }
    return refreshed || { ...existing, ...patch, updatedAt: Date.now() }
  }

  const color = normalizeHighlightColor(data?.color)
  const note = noteForStorage(data?.note)
  if (!color && !note) return null

  const now = Date.now()
  const record = {
    id: createAnnotationId(),
    bookId,
    cfiRange,
    spineHref: String(data?.spineHref || ''),
    quote: cleanQuote(data?.quote).slice(0, MAX_QUOTE_LENGTH),
    color,
    note,
    createdAt: now,
    updatedAt: now,
  }
  await db.annotations.add(record)
  return record
}

/** Danh sách annotation của một sách, mới nhất trước. */
export async function listAnnotations(bookId) {
  if (!bookId) return []
  const rows = await db.annotations.where('bookId').equals(bookId).toArray()
  // Dọn bản ghi trùng cùng CFI, giữ bản mới nhất.
  const byCfi = new Map()
  for (const row of rows) {
    const key = row.cfiRange || row.id
    const prev = byCfi.get(key)
    if (!prev || (row.updatedAt || row.createdAt || 0) > (prev.updatedAt || prev.createdAt || 0)) {
      byCfi.set(key, row)
    }
  }
  const keepIds = new Set(Array.from(byCfi.values()).map((row) => row.id))
  const duplicates = rows.filter((row) => !keepIds.has(row.id))
  if (duplicates.length > 0) {
    await db.annotations.bulkDelete(duplicates.map((row) => row.id))
  }
  return Array.from(byCfi.values()).sort(
    (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0),
  )
}

/** Cập nhật một annotation (màu, ghi chú, thời gian). Màu null = không tô màu. */
export async function updateAnnotation(id, patch) {
  if (!id) return false
  const changes = { updatedAt: Date.now() }
  if (hasOwn(patch, 'color')) {
    changes.color = normalizeHighlightColor(patch.color)
  }
  if (hasOwn(patch, 'note')) {
    changes.note = noteForStorage(patch.note)
  }
  if (hasOwn(patch, 'quote')) {
    changes.quote = cleanQuote(patch.quote).slice(0, MAX_QUOTE_LENGTH)
  }
  if (hasOwn(patch, 'spineHref')) {
    changes.spineHref = String(patch.spineHref || '')
  }
  await db.annotations.update(id, changes)
  return true
}

/** Xóa một annotation theo id. */
export async function deleteAnnotation(id) {
  if (!id) return
  await db.annotations.delete(id)
}

function createBookId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID()
  return `book-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function isQuotaError(error) {
  const name = error?.name || error?.inner?.name || ''
  return name === 'QuotaExceededError' || error?.code === 22
}

function toBookSummary(record) {
  return {
    id: record.id,
    fingerprint: record.fingerprint,
    title: record.title,
    author: record.author,
    language: record.language,
    fileName: record.fileName,
    size: record.size,
    addedAt: record.addedAt,
    lastOpenedAt: record.lastOpenedAt || 0,
  }
}

/** Chấp nhận tệp có đuôi .epub hoặc kiểu application/epub+zip. */
export function isEpubFile(file) {
  if (!file) return false
  const type = String(file.type || '').toLowerCase()
  const name = String(file.name || '')
  return EPUB_NAME_PATTERN.test(name) || type === 'application/epub+zip'
}

/**
 * Mở tệp bằng epub.js để kiểm tra EPUB hợp lệ và đọc metadata.
 * Không giữ đối tượng sách sau khi đọc xong.
 */
function readEpubMetadata(arrayBuffer) {
  return new Promise((resolve, reject) => {
    const ePubFactory = window.ePub
    if (typeof ePubFactory !== 'function') {
      reject(createLibraryError('UNSUPPORTED'))
      return
    }

    let book = null
    let settled = false
    let timer = null

    const handleOpenFailed = (error) => {
      finish(createLibraryError('EPUB_INVALID', error))
    }

    function finish(error, value) {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      try {
        book?.off?.('openFailed', handleOpenFailed)
      } catch {
        // Bỏ qua.
      }
      try {
        const destroyed = book?.destroy?.()
        if (destroyed && typeof destroyed.catch === 'function') destroyed.catch(() => {})
      } catch {
        // Không ảnh hưởng kết quả kiểm tra.
      }
      if (error) reject(error)
      else resolve(value)
    }

    timer = window.setTimeout(() => finish(createLibraryError('EPUB_TIMEOUT')), OPEN_TIMEOUT_MS)

    try {
      book = ePubFactory(arrayBuffer)
    } catch (error) {
      finish(createLibraryError('EPUB_INVALID', error))
      return
    }

    try {
      book.on('openFailed', handleOpenFailed)
    } catch {
      // Bỏ qua.
    }

    Promise.resolve(book.opened).then(
      () => {
        const metadata = book?.packaging?.metadata || {}
        finish(null, {
          title: cleanMetadataValue(metadata.title),
          author: cleanMetadataValue(metadata.creator),
          language: cleanMetadataValue(metadata.language),
        })
      },
      (error) => finish(createLibraryError('EPUB_INVALID', error)),
    )
  })
}

/**
 * Nhập một tệp EPUB vào thư viện.
 *
 * @param {File} file
 * @returns {Promise<{ ok: true, book: object } | { ok: false, code: string, book?: object, cause?: unknown }>}
 */
export async function importBookFile(file) {
  if (!file) return { ok: false, code: 'NOT_EPUB' }
  if (!isEpubFile(file)) return { ok: false, code: 'NOT_EPUB' }
  if (!file.size) return { ok: false, code: 'EMPTY' }
  if (typeof file.arrayBuffer !== 'function') return { ok: false, code: 'READ_FAILED' }

  let buffer
  try {
    buffer = await file.arrayBuffer()
  } catch (error) {
    return { ok: false, code: 'READ_FAILED', cause: error }
  }
  if (!buffer || buffer.byteLength === 0) return { ok: false, code: 'EMPTY' }

  let fingerprint
  try {
    fingerprint = await sha256Hex(buffer)
  } catch (error) {
    return { ok: false, code: 'HASH_FAILED', cause: error }
  }

  try {
    const existing = await db.books.where('fingerprint').equals(fingerprint).first()
    if (existing) {
      return { ok: false, code: 'DUPLICATE', book: toBookSummary(existing) }
    }
  } catch (error) {
    return { ok: false, code: 'SAVE_FAILED', cause: error }
  }

  let metadata
  try {
    metadata = await readEpubMetadata(buffer)
  } catch (error) {
    return { ok: false, code: error?.code || 'EPUB_INVALID', cause: error }
  }

  const record = {
    id: createBookId(),
    fingerprint,
    title: metadata.title || fallbackTitle(file.name),
    author: metadata.author || '',
    language: metadata.language || '',
    fileName: String(file.name || ''),
    blob: new Blob([buffer], { type: 'application/epub+zip' }),
    size: buffer.byteLength,
    addedAt: Date.now(),
    lastOpenedAt: 0,
  }

  try {
    await db.books.add(record)
  } catch (error) {
    if (error?.name === 'ConstraintError') {
      // Một tệp khác cùng dấu vân tay vừa được thêm trong lúc kiểm tra.
      const existing = await db.books.where('fingerprint').equals(fingerprint).first().catch(() => null)
      if (existing) return { ok: false, code: 'DUPLICATE', book: toBookSummary(existing) }
    }
    return {
      ok: false,
      code: isQuotaError(error) ? 'NO_SPACE' : 'SAVE_FAILED',
      cause: error,
    }
  }

  return { ok: true, book: toBookSummary(record) }
}

/** Danh sách sách đã lưu (không kèm Blob), sắp xếp theo lần đọc gần nhất. */
export async function listBooks() {
  const rows = await db.books.toArray()
  return rows
    .map(toBookSummary)
    .sort((a, b) => (b.lastOpenedAt || b.addedAt) - (a.lastOpenedAt || a.addedAt))
}

/** Xóa sách và dữ liệu đi kèm (vị trí đọc, đánh dấu, ghi chú) trong một giao dịch. */
export async function deleteBook(bookId) {
  if (!bookId) return
  await db.transaction('rw', db.books, db.progress, db.annotations, async () => {
    await db.books.delete(bookId)
    await db.progress.delete(bookId)
    await db.annotations.where('bookId').equals(bookId).delete()
  })
}

/**
 * Lấy bản ghi sách đã lưu kèm Blob để mở đọc.
 * Trả `null` nếu sách không còn trong thư viện.
 */
export async function getBookForReading(bookId) {
  if (!bookId) return null
  const record = await db.books.get(bookId)
  if (!record) return null
  const blob = record.blob
  if (!blob || typeof blob.arrayBuffer !== 'function') return null
  return {
    id: record.id,
    title: record.title || '',
    author: record.author || '',
    fileName: record.fileName || '',
    size: record.size || blob.size || 0,
    blob,
  }
}

/** Cập nhật thời điểm đọc gần nhất để thư viện sắp xếp đúng. */
export async function markBookOpened(bookId) {
  if (!bookId) return
  await db.books.update(bookId, { lastOpenedAt: Date.now() })
}

/**
 * Đọc vị trí đọc đã lưu của một sách.
 * Trả `null` nếu chưa có hoặc dữ liệu hỏng (khi đó sách mở từ đầu).
 */
export async function loadProgress(bookId) {
  if (!bookId) return null
  try {
    const record = await db.progress.get(bookId)
    if (!record || typeof record.cfi !== 'string' || !record.cfi) return null
    return { cfi: record.cfi, updatedAt: record.updatedAt || 0 }
  } catch (error) {
    console.warn('Không đọc được vị trí đọc đã lưu:', error)
    return null
  }
}

/** Lưu vị trí đọc hiện tại (CFI) của một sách đã lưu. */
export async function saveProgress(bookId, cfi) {
  if (!bookId || typeof cfi !== 'string' || !cfi) return false
  await db.progress.put({ bookId, cfi, updatedAt: Date.now() })
  return true
}

/** Xin trình duyệt giữ dữ liệu lâu dài nếu hỗ trợ (Safari iOS có thể bỏ qua). */
export async function requestPersistentStorage() {
  try {
    const storage = globalThis.navigator?.storage
    if (!storage?.persist) return false
    if (storage.persisted && (await storage.persisted())) return true
    return await storage.persist()
  } catch {
    return false
  }
}
