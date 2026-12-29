// Cache bản dịch theo mảnh (Bước 10), lưu trong Dexie bảng `translations`.
// Khóa = phiên bản + nhà cung cấp + ngôn ngữ đích + băm SHA-256 của phần chữ
// đã chuẩn hóa khoảng trắng. Có cache thì không gọi mạng.
// Khi đọc thử không lưu, cache chỉ nằm trong bộ nhớ của phiên đọc (không ghi Dexie).

import { db } from '../../db/db.js'

const KEY_VERSION = 'v1'

export function normalizeCacheText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim()
}

// Dự phòng khi trình duyệt không có Web Crypto (ngữ cảnh không bảo mật).
function fallbackHash(text) {
  let h1 = 0x811c9dc5
  let h2 = 0x9e3779b9
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    h1 ^= code
    h1 = Math.imul(h1, 0x01000193) >>> 0
    h2 ^= code
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0
  }
  return `f${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`
}

export async function hashCacheText(text) {
  const normalized = normalizeCacheText(text)
  const subtle = globalThis.crypto?.subtle
  if (subtle?.digest && typeof TextEncoder === 'function') {
    const bytes = new TextEncoder().encode(normalized)
    const digest = await subtle.digest('SHA-256', bytes)
    let hex = ''
    for (const byte of new Uint8Array(digest)) {
      hex += byte.toString(16).padStart(2, '0')
    }
    return hex
  }
  return fallbackHash(normalized)
}

export async function buildTranslationCacheKey({ providerId, targetLang, text }) {
  const hash = await hashCacheText(text)
  return `${KEY_VERSION}:${providerId}:${targetLang}:${hash}`
}

export async function getCachedTranslation(key, { memoryCache = null } = {}) {
  if (!key) return null
  try {
    if (memoryCache) {
      const entry = memoryCache.get(key)
      return entry ? { ...entry } : null
    }
    const entry = await db.translations.get(key)
    return entry || null
  } catch (error) {
    console.warn('Không đọc được cache dịch:', error)
    return null
  }
}

export async function putCachedTranslation(entry, { memoryCache = null } = {}) {
  const record = {
    key: entry.key,
    providerId: entry.providerId,
    targetLang: entry.targetLang,
    sourceText: normalizeCacheText(entry.sourceText),
    translatedText: String(entry.translatedText ?? ''),
    createdAt: Number(entry.createdAt) || Date.now(),
  }
  if (memoryCache) {
    memoryCache.set(record.key, record)
    return record
  }
  await db.translations.put(record)
  return record
}

export async function countTranslationCache() {
  try {
    return await db.translations.count()
  } catch (error) {
    console.warn('Không đếm được cache dịch:', error)
    return 0
  }
}

export async function clearTranslationCache() {
  const count = await db.translations.count()
  await db.translations.clear()
  return count
}
