// Gọi dịch vụ dịch cho Bước 3: chia văn bản theo câu (mỗi phần dưới 500 byte UTF-8),
// gửi tuần tự từng phần, dừng ngay khi lỗi và ghép bản dịch đã xong.

import { chunkTextForTranslation, joinTranslatedChunks, MAX_CHUNK_BYTES } from '../../utils/sentence.js'
import {
  createTranslationError,
  getProvider,
  normalizeTranslationError,
  translationProviders,
} from './providers.js'

export { getProvider, translationProviders }

// Nghỉ ngắn giữa các yêu cầu để không dồn dập dịch vụ miễn phí.
const PAUSE_BETWEEN_CHUNKS_MS = 150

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

/**
 * Dịch một đoạn bằng một nguồn đã chọn.
 *
 * @param {object} options
 * @param {string} options.text Đoạn chữ cần dịch
 * @param {'en' | 'vi'} [options.sourceLang] Ngôn ngữ nguồn
 * @param {'vi' | 'en'} [options.targetLang] Ngôn ngữ đích
 * @param {'google' | 'mymemory'} options.providerId Nguồn dịch
 * @param {AbortSignal} [options.signal] Tín hiệu hủy
 * @param {(progress: { done: number, total: number }) => void} [options.onProgress]
 */
export async function translateWithProvider({
  text = '',
  sourceLang = 'en',
  targetLang = 'vi',
  providerId,
  signal,
  onProgress,
} = {}) {
  const provider = getProvider(providerId)
  if (!provider) {
    throw createTranslationError('PROVIDER', 'Không tìm thấy nguồn dịch đã chọn.')
  }

  const chunks = chunkTextForTranslation(text, { maxBytes: MAX_CHUNK_BYTES }).map((chunk) => ({
    ...chunk,
    status: 'skipped',
    translatedText: '',
    error: null,
  }))
  if (chunks.length === 0) {
    throw createTranslationError('EMPTY', 'Chưa có chữ nào để dịch.')
  }

  const startedAt = performance.now()
  let failure = null
  let completed = 0

  for (let index = 0; index < chunks.length; index += 1) {
    if (signal?.aborted) {
      failure = createTranslationError('CANCELLED', 'Đã hủy yêu cầu dịch.')
      break
    }

    onProgress?.({ done: index, total: chunks.length })
    try {
      const output = await provider.translate(chunks[index].text, {
        sourceLang,
        targetLang,
        signal,
      })
      chunks[index].status = 'done'
      chunks[index].translatedText = output.text
      completed += 1
    } catch (error) {
      const normalized = normalizeTranslationError(error)
      chunks[index].status = 'failed'
      chunks[index].error = normalized
      failure = normalized
      break
    }

    if (index < chunks.length - 1) {
      await wait(PAUSE_BETWEEN_CHUNKS_MS, signal)
    }
  }

  onProgress?.({ done: completed, total: chunks.length })

  const durationMs = Math.max(0, Math.round(performance.now() - startedAt))
  return {
    providerId: provider.id,
    providerLabel: provider.label,
    sourceLang,
    targetLang,
    durationMs,
    chunks,
    totalCount: chunks.length,
    completedCount: completed,
    missingCount: chunks.length - completed,
    maxChunkBytes: chunks.reduce((max, chunk) => Math.max(max, chunk.bytes), 0),
    translatedText: joinTranslatedChunks(chunks),
    error: failure,
  }
}
