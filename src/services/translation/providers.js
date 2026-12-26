// Hai nguồn dịch cho Bước 3. Chỉ gọi khi người dùng bấm nút dịch.
// - Google Translate: điểm truy cập công khai không chính thức của Chrome
//   (clients5.google.com/translate_a/t?client=dict-chrome-ex): trả JSON, cho phép CORS.
// - MyMemory: https://api.mymemory.translated.net/get: trả JSON, cho phép CORS.
// Không gửi kèm thông tin cá nhân; không lưu gì ở bước này.

const REQUEST_TIMEOUT_MS = 15000

const GOOGLE_ENDPOINT = 'https://clients5.google.com/translate_a/t'
const MYMEMORY_ENDPOINT = 'https://api.mymemory.translated.net/get'

const ERROR_LABELS = {
  QUOTA: 'Hết hạn mức',
  RATE_LIMIT: 'Quá nhiều yêu cầu',
  NETWORK: 'Không kết nối được',
  TIMEOUT: 'Quá thời gian chờ',
  BAD_RESPONSE: 'Phản hồi không hợp lệ',
  PROVIDER: 'Dịch vụ báo lỗi',
  CANCELLED: 'Đã hủy',
  EMPTY: 'Không có chữ để dịch',
  UNKNOWN: 'Lỗi không rõ',
}

function summarizeDetail(detail) {
  const text = String(detail ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length > 200 ? `${text.slice(0, 200)}…` : text
}

export function createTranslationError(code, message, detail = '') {
  const error = new Error(message)
  error.code = code
  error.label = ERROR_LABELS[code] || ERROR_LABELS.UNKNOWN
  error.detail = summarizeDetail(detail)
  return error
}

export function normalizeTranslationError(error) {
  if (error?.code && error?.label) return error
  if (error?.name === 'AbortError') {
    return createTranslationError('CANCELLED', 'Đã hủy yêu cầu dịch.')
  }
  if (error?.name === 'TypeError') {
    return createTranslationError(
      'NETWORK',
      'Không gửi được yêu cầu tới dịch vụ. Hãy kiểm tra mạng, hoặc trình duyệt đã chặn kết nối (CORS).',
    )
  }
  return createTranslationError('UNKNOWN', 'Không rõ lỗi khi gọi dịch vụ.')
}

function createHttpError(status, statusText) {
  const detail = statusText ? `HTTP ${status} ${statusText}` : `HTTP ${status}`
  if (status === 429) {
    return createTranslationError(
      'RATE_LIMIT',
      `Dịch vụ báo quá nhiều yêu cầu (${detail}). Có thể đã hết hạn mức tạm thời; hãy thử lại sau ít phút.`,
      detail,
    )
  }
  if (status >= 500) {
    return createTranslationError(
      'PROVIDER',
      `Dịch vụ đang gặp lỗi (${detail}). Hãy thử lại sau.`,
      detail,
    )
  }
  return createTranslationError('PROVIDER', `Yêu cầu bị từ chối (${detail}).`, detail)
}

async function requestJson(url, { signal } = {}) {
  if (typeof fetch !== 'function') {
    throw createTranslationError('NETWORK', 'Trình duyệt không hỗ trợ gọi mạng.')
  }

  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, REQUEST_TIMEOUT_MS)
  const handleOuterAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', handleOuterAbort, { once: true })
  }

  try {
    let response
    try {
      response = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal,
      })
    } catch (error) {
      if (timedOut) {
        throw createTranslationError(
          'TIMEOUT',
          `Dịch vụ không trả lời sau ${REQUEST_TIMEOUT_MS / 1000} giây.`,
        )
      }
      if (signal?.aborted || error?.name === 'AbortError') {
        throw createTranslationError('CANCELLED', 'Đã hủy yêu cầu dịch.')
      }
      throw createTranslationError(
        'NETWORK',
        'Không gửi được yêu cầu tới dịch vụ. Hãy kiểm tra mạng, hoặc trình duyệt đã chặn kết nối (CORS).',
      )
    }

    if (!response.ok) throw createHttpError(response.status, response.statusText)

    try {
      return await response.json()
    } catch {
      if (signal?.aborted) throw createTranslationError('CANCELLED', 'Đã hủy yêu cầu dịch.')
      if (timedOut) {
        throw createTranslationError(
          'TIMEOUT',
          `Dịch vụ không trả lời sau ${REQUEST_TIMEOUT_MS / 1000} giây.`,
        )
      }
      throw createTranslationError('BAD_RESPONSE', 'Dịch vụ trả về dữ liệu không phải JSON hợp lệ.')
    }
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', handleOuterAbort)
  }
}

export const googleProvider = {
  id: 'google',
  label: 'Google (không chính thức)',
  async translate(text, { sourceLang = 'en', targetLang = 'vi', signal } = {}) {
    const params = new URLSearchParams({
      client: 'dict-chrome-ex',
      sl: sourceLang,
      tl: targetLang,
      q: text,
    })
    const data = await requestJson(`${GOOGLE_ENDPOINT}?${params.toString()}`, { signal })

    // Dạng thường: ["Xin chào thế giới"].
    // Với sl=auto có thể là [["Xin chào thế giới","en"]].
    if (!Array.isArray(data) || data.length === 0) {
      throw createTranslationError('BAD_RESPONSE', 'Google trả về dữ liệu không đúng dạng mong đợi.')
    }
    const pieces = []
    for (const item of data) {
      if (typeof item === 'string') {
        pieces.push(item)
      } else if (Array.isArray(item) && typeof item[0] === 'string') {
        pieces.push(item[0])
      } else {
        throw createTranslationError(
          'BAD_RESPONSE',
          'Google trả về dữ liệu không đúng dạng mong đợi.',
        )
      }
    }
    const translated = pieces.join(' ').replace(/\s+/g, ' ').trim()
    if (!translated) {
      throw createTranslationError('BAD_RESPONSE', 'Google trả về bản dịch rỗng.')
    }
    return { text: translated }
  },
}

export const myMemoryProvider = {
  id: 'mymemory',
  label: 'MyMemory',
  async translate(text, { sourceLang = 'en', targetLang = 'vi', signal } = {}) {
    const params = new URLSearchParams({
      q: text,
      langpair: `${sourceLang}|${targetLang}`,
    })
    const data = await requestJson(`${MYMEMORY_ENDPOINT}?${params.toString()}`, { signal })

    if (!data || typeof data !== 'object') {
      throw createTranslationError(
        'BAD_RESPONSE',
        'MyMemory trả về dữ liệu không đúng dạng mong đợi.',
      )
    }

    const status = Number(data.responseStatus)
    const details = typeof data.responseDetails === 'string' ? data.responseDetails : ''
    const rawText = data.responseData?.translatedText
    const warning = `${details} ${typeof rawText === 'string' ? rawText : ''}`

    // Hết hạn mức miễn phí: MyMemory bật quotaFinished, trả mã 429 hoặc ghi "MYMEMORY WARNING".
    if (data.quotaFinished === true || status === 429 || /MYMEMORY WARNING/i.test(warning)) {
      throw createTranslationError(
        'QUOTA',
        'MyMemory báo đã hết hạn mức dịch miễn phí. Hãy thử lại sau hoặc dùng nguồn khác.',
        details || (typeof rawText === 'string' ? rawText : ''),
      )
    }

    if (/INVALID (SOURCE|TARGET) LANGUAGE/i.test(warning)) {
      throw createTranslationError(
        'BAD_RESPONSE',
        'MyMemory không nhận ngôn ngữ đã chọn.',
        details || (typeof rawText === 'string' ? rawText : ''),
      )
    }

    if (status !== 200) {
      throw createTranslationError(
        'PROVIDER',
        `MyMemory báo lỗi (mã ${Number.isFinite(status) ? status : 'không rõ'}).`,
        details,
      )
    }

    if (typeof rawText !== 'string' || !rawText.trim()) {
      throw createTranslationError('BAD_RESPONSE', 'MyMemory trả về bản dịch rỗng.', details)
    }
    return { text: rawText.trim() }
  },
}

export const translationProviders = [googleProvider, myMemoryProvider]

export function getProvider(id) {
  return translationProviders.find((provider) => provider.id === id) || null
}
