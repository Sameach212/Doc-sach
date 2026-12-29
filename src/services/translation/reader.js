// Dịch trong lúc đọc (Bước 10): chia mảnh < 500 byte, tra cache từng mảnh, gửi
// tuần tự các mảnh chưa có cache, lưu cache ngay khi mỗi mảnh xong, dừng khi lỗi
// và ghi nhớ thời gian tạm ngưng theo nhà cung cấp.
// Chỉ được gọi khi người dùng đã đồng ý và bấm nút dịch.

import {
  chunkTextForTranslation,
  joinTranslatedChunks,
  MAX_CHUNK_BYTES,
  utf8ByteLength,
} from '../../utils/sentence.js'
import {
  createTranslationError,
  getProvider,
  normalizeTranslationError,
} from './providers.js'
import { buildTranslationCacheKey, getCachedTranslation, putCachedTranslation } from './cache.js'

export const PRIMARY_TRANSLATION_PROVIDER_ID = 'google'
export const FALLBACK_TRANSLATION_PROVIDER_ID = 'mymemory'
export const TRANSLATION_SOURCE_LANG = 'auto'

const PAUSE_BETWEEN_CHUNKS_MS = 150
// Thời gian tạm ngưng của app khi dịch vụ không cho biết thời điểm thử lại.
// Đây là lựa chọn của app để tránh gửi dồn dập, không phải con số hạn mức của dịch vụ.
const DEFAULT_PAUSE_MS = {
  QUOTA: 10 * 60 * 1000,
  RATE_LIMIT: 60 * 1000,
}

const providerPauses = new Map()
const fallbackMemoryCache = new Map()

function wait(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    const finish = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', finish, { once: true })
  })
}

export function formatPauseTime(timestamp) {
  try {
    return new Date(timestamp).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
  }
}

export function getProviderPause(providerId, now = Date.now()) {
  if (!providerId) return null
  const pause = providerPauses.get(providerId)
  if (!pause) return null
  if (pause.until <= now) {
    providerPauses.delete(providerId)
    return null
  }
  return { ...pause }
}

export function clearProviderPause(providerId) {
  if (providerId) providerPauses.delete(providerId)
}

// Chỉ dùng cho kiểm thử để mỗi kịch bản bắt đầu với bộ nhớ tạm ngưng sạch.
export function resetTranslationPauseMemory() {
  providerPauses.clear()
}

export function recordProviderPause(providerId, error, now = Date.now()) {
  if (!providerId || !error) return null
  if (error.code !== 'QUOTA' && error.code !== 'RATE_LIMIT') return null
  const seconds = Number(error.retryAfterSeconds)
  const durationMs =
    Number.isFinite(seconds) && seconds > 0
      ? seconds * 1000
      : DEFAULT_PAUSE_MS[error.code] || DEFAULT_PAUSE_MS.RATE_LIMIT
  const pause = {
    providerId,
    code: error.code,
    label: error.label,
    until: now + durationMs,
    reason: error.message,
  }
  providerPauses.set(providerId, pause)
  return { ...pause }
}

function describeError(error, providerId, providerLabel) {
  const source = normalizeTranslationError(error)
  const code = source.code || 'UNKNOWN'
  const label = source.label || 'Lỗi'
  const message = String(source.message || 'Không rõ lỗi khi gọi dịch vụ.')
  const normalizedLabel = String(providerLabel || '')
  const alreadyNamed =
    !normalizedLabel ||
    code === 'CANCELLED' ||
    message.toLowerCase().includes(normalizedLabel.toLowerCase())
  const seconds = Number(source.retryAfterSeconds)
  return {
    code,
    label,
    message: alreadyNamed ? message : `${normalizedLabel}: ${message}`,
    detail: source.detail || '',
    resetText: source.resetText || '',
    retryAfterSeconds: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
    providerId: providerId || '',
    providerLabel: normalizedLabel,
  }
}

function createEmptyResult({ provider, sourceLang, targetLang, error, startedAt }) {
  return {
    providerId: provider?.id || '',
    providerLabel: provider?.label || '',
    sourceLang,
    targetLang,
    durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    chunks: [],
    totalCount: 0,
    doneCount: 0,
    missingCount: 0,
    cachedCount: 0,
    maxChunkBytes: 0,
    translatedText: '',
    displayText: '',
    hasSplitSentence: false,
    error,
    pauseUntil: 0,
    pauseActive: false,
  }
}

/**
 * Ghép bản dịch để hiển thị: giữ xuống đoạn, phần đã xong giữ đúng thứ tự,
 * phần còn thiếu được đánh dấu rõ bằng “[Thiếu phần x/y]”.
 */
export function buildTranslationDisplayText(chunks = []) {
  const total = chunks.length
  const parts = []
  let index = 0

  const isDone = (chunk) =>
    chunk?.status === 'done' && String(chunk.translatedText ?? '').trim().length > 0

  while (index < total) {
    const chunk = chunks[index]
    const previous = parts[parts.length - 1] || null

    if (isDone(chunk)) {
      const text = String(chunk.translatedText).trim()
      let separator = ''
      if (previous) {
        if (chunk.paragraphIndex !== previous.paragraphIndex) separator = '\n\n'
        else if (previous.kind === 'missing') separator = '\n'
        else if (chunk.joinBefore === '') separator = ''
        else separator = ' '
      }
      parts.push({
        kind: 'text',
        paragraphIndex: chunk.paragraphIndex,
        separator,
        text,
      })
      index += 1
      continue
    }

    let end = index
    while (end + 1 < total && !isDone(chunks[end + 1])) end += 1
    const first = index + 1
    const last = end + 1
    const marker =
      first === last
        ? `[Thiếu phần ${first}/${total}]`
        : `[Thiếu phần ${first}–${last}/${total}]`
    let separator = ''
    if (previous) {
      separator = chunk.paragraphIndex !== previous.paragraphIndex ? '\n\n' : '\n'
    }
    parts.push({
      kind: 'missing',
      paragraphIndex: chunk.paragraphIndex,
      separator,
      text: marker,
    })
    index = end + 1
  }

  return parts.map((part) => part.separator + part.text).join('')
}

/**
 * Dịch văn bản kèm cache từng mảnh.
 *
 * @param {object} options
 * @param {string} options.text Văn bản nguồn (khi chưa có existingChunks)
 * @param {'vi' | 'en'} options.targetLang Ngôn ngữ đích
 * @param {string} [options.providerId] Nhà cung cấp
 * @param {string} [options.sourceLang] 'auto' để dịch vụ tự nhận biết
 * @param {object[] | null} [options.existingChunks] Các mảnh của lần trước (thử lại phần còn thiếu)
 * @param {AbortSignal} [options.signal]
 * @param {(progress: { done: number, total: number }) => void} [options.onProgress]
 * @param {(info: { total: number }) => void} [options.onPrepared]
 * @param {boolean} [options.persistCache] false = chỉ cache trong bộ nhớ (đọc thử)
 * @param {Map | null} [options.memoryCache]
 * @param {boolean | null} [options.isOnline] Ghi đè trạng thái mạng khi kiểm thử
 */
export async function translateTextWithCache({
  text = '',
  targetLang = 'vi',
  providerId = PRIMARY_TRANSLATION_PROVIDER_ID,
  sourceLang = TRANSLATION_SOURCE_LANG,
  existingChunks = null,
  signal,
  onProgress,
  onPrepared,
  persistCache = true,
  memoryCache = null,
  isOnline = null,
} = {}) {
  const startedAt = performance.now()
  const provider = getProvider(providerId)
  if (!provider) {
    return createEmptyResult({
      provider: null,
      sourceLang,
      targetLang,
      startedAt,
      error: describeError(
        createTranslationError('PROVIDER', 'Không tìm thấy nguồn dịch đã chọn.'),
        providerId,
        '',
      ),
    })
  }

  const cacheOptions = persistCache
    ? {}
    : { memoryCache: memoryCache instanceof Map ? memoryCache : fallbackMemoryCache }

  let chunks
  if (Array.isArray(existingChunks) && existingChunks.length > 0) {
    chunks = existingChunks.map((chunk) => {
      const done = chunk.status === 'done' && String(chunk.translatedText ?? '').trim()
      return {
        text: String(chunk.text ?? ''),
        bytes: Number(chunk.bytes) || utf8ByteLength(chunk.text),
        paragraphIndex: Number(chunk.paragraphIndex) || 0,
        joinBefore: chunk.joinBefore === '' ? '' : ' ',
        splitSentence: Boolean(chunk.splitSentence),
        status: done ? 'done' : 'pending',
        translatedText: done ? String(chunk.translatedText).trim() : '',
        error: null,
        fromCache: Boolean(chunk.fromCache),
        providerId: done ? chunk.providerId || '' : '',
        providerLabel: done ? chunk.providerLabel || '' : '',
      }
    })
  } else {
    const rawChunks = chunkTextForTranslation(text, { maxBytes: MAX_CHUNK_BYTES })
    if (rawChunks.length === 0) {
      return createEmptyResult({
        provider,
        sourceLang,
        targetLang,
        startedAt,
        error: describeError(
          createTranslationError('EMPTY', 'Chưa có chữ nào để dịch.'),
          provider.id,
          provider.label,
        ),
      })
    }
    chunks = rawChunks.map((chunk) => ({
      text: chunk.text,
      bytes: chunk.bytes,
      paragraphIndex: chunk.paragraphIndex,
      joinBefore: chunk.joinBefore,
      splitSentence: Boolean(chunk.splitSentence),
      status: 'pending',
      translatedText: '',
      error: null,
      fromCache: false,
      providerId: '',
      providerLabel: '',
    }))
  }

  const total = chunks.length
  onPrepared?.({ total })

  const countDone = () => chunks.filter((chunk) => chunk.status === 'done').length
  let cachedCount = 0

  // 1) Tra cache từng mảnh trước khi gửi; có cache thì không gọi mạng.
  for (const chunk of chunks) {
    if (chunk.status === 'done') continue
    const key = await buildTranslationCacheKey({
      providerId: provider.id,
      targetLang,
      text: chunk.text,
    })
    const hit = await getCachedTranslation(key, cacheOptions)
    const cachedText = String(hit?.translatedText ?? '').trim()
    if (hit && cachedText) {
      chunk.status = 'done'
      chunk.translatedText = cachedText
      chunk.fromCache = true
      chunk.providerId = provider.id
      chunk.providerLabel = provider.label
      chunk.error = null
      cachedCount += 1
    }
  }

  const doneAfterCache = countDone()
  onProgress?.({ done: doneAfterCache, total })

  let failure = null
  let pauseUntil = 0
  const hasPending = chunks.some((chunk) => chunk.status !== 'done')

  if (hasPending) {
    // 2) Nhà cung cấp đang tạm ngưng: không gửi gì thêm cho tới khi hết giờ
    // hoặc người dùng bấm thử lại thủ công.
    const pause = getProviderPause(provider.id)
    if (pause) {
      const clock = formatPauseTime(pause.until)
      const pauseError = createTranslationError(
        pause.code,
        `${provider.label} đang tạm ngưng gửi yêu cầu đến ${clock} vì trước đó dịch vụ báo ${String(
          pause.label || 'lỗi',
        ).toLowerCase()}. Bạn có thể thử lại thủ công hoặc dùng nguồn khác.`,
      )
      failure = describeError(pauseError, provider.id, provider.label)
      pauseUntil = pause.until
    }

    // 3) Không có mạng: mảnh chưa cache báo cần mạng, mảnh đã cache vẫn giữ.
    const online =
      typeof isOnline === 'boolean'
        ? isOnline
        : typeof navigator === 'undefined'
          ? true
          : navigator.onLine !== false
    if (!failure && !online) {
      failure = describeError(
        createTranslationError(
          'OFFLINE',
          'Không có mạng. Phần chưa dịch cần kết nối mạng; các phần đã dịch trong cache vẫn xem được.',
        ),
        provider.id,
        provider.label,
      )
    }

    // 4) Gửi tuần tự từng mảnh chưa có cache.
    if (!failure) {
      for (let index = 0; index < total; index += 1) {
        const chunk = chunks[index]
        if (chunk.status === 'done') continue

        if (signal?.aborted) {
          failure = describeError(
            createTranslationError('CANCELLED', 'Đã hủy yêu cầu dịch.'),
            provider.id,
            provider.label,
          )
          break
        }

        onProgress?.({ done: countDone(), total })

        try {
          const output = await provider.translate(chunk.text, {
            sourceLang,
            targetLang,
            signal,
          })
          const translated = String(output?.text ?? '').trim()
          if (!translated) {
            throw createTranslationError(
              'BAD_RESPONSE',
              `${provider.label} trả về bản dịch rỗng.`,
            )
          }
          chunk.status = 'done'
          chunk.translatedText = translated
          chunk.fromCache = false
          chunk.providerId = provider.id
          chunk.providerLabel = provider.label
          chunk.error = null

          // Lưu cache ngay khi mảnh dịch xong.
          const key = await buildTranslationCacheKey({
            providerId: provider.id,
            targetLang,
            text: chunk.text,
          })
          try {
            await putCachedTranslation(
              {
                key,
                providerId: provider.id,
                targetLang,
                sourceText: chunk.text,
                translatedText: translated,
                createdAt: Date.now(),
              },
              cacheOptions,
            )
          } catch (cacheError) {
            // Không lưu được cache không làm mất bản dịch vừa xong.
            console.warn('Không lưu được cache dịch:', cacheError)
          }
          onProgress?.({ done: countDone(), total })
        } catch (error) {
          const described = describeError(error, provider.id, provider.label)
          if (described.code === 'CANCELLED') {
            chunk.status = 'pending'
            chunk.error = null
            failure = described
            break
          }
          chunk.status = 'failed'
          chunk.error = described
          failure = described
          const pause = recordProviderPause(provider.id, described)
          if (pause) pauseUntil = pause.until
          break
        }

        const hasMorePending = chunks
          .slice(index + 1)
          .some((nextChunk) => nextChunk.status !== 'done')
        if (hasMorePending) await wait(PAUSE_BETWEEN_CHUNKS_MS, signal)
      }
    }
  }

  if (!failure && signal?.aborted && chunks.some((chunk) => chunk.status !== 'done')) {
    failure = describeError(
      createTranslationError('CANCELLED', 'Đã hủy yêu cầu dịch.'),
      provider.id,
      provider.label,
    )
  }

  const doneCount = countDone()
  const missingCount = total - doneCount
  onProgress?.({ done: doneCount, total })

  return {
    providerId: provider.id,
    providerLabel: provider.label,
    sourceLang,
    targetLang,
    durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    chunks,
    totalCount: total,
    doneCount,
    missingCount,
    cachedCount,
    maxChunkBytes: chunks.reduce(
      (max, chunk) => Math.max(max, Number(chunk.bytes) || utf8ByteLength(chunk.text)),
      0,
    ),
    translatedText: joinTranslatedChunks(chunks),
    displayText: buildTranslationDisplayText(chunks),
    hasSplitSentence: chunks.some((chunk) => chunk.splitSentence),
    error: failure,
    pauseUntil,
    pauseActive: Boolean(pauseUntil && pauseUntil > Date.now()),
  }
}
