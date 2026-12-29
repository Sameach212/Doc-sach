// Chia văn bản thành phần nhỏ để gửi dịch (Bước 3, dùng lại ở Bước 10).
// - Đơn vị chia là câu, giữ ranh giới đoạn văn.
// - Mỗi phần dưới giới hạn byte UTF-8 thực tế (tính cả dấu câu và khoảng trắng).
// - Câu quá dài được tách tiếp: dấu ngăn mệnh đề → khoảng trắng → cụm ký tự (grapheme).

const textEncoder = new TextEncoder()

// Giới hạn gửi là dưới 500 byte; dùng trần an toàn 480 byte.
// Tiếng Việt có dấu tốn 2–3 byte UTF-8 mỗi ký tự nên phải đo byte, không đo ký tự.
export const TRANSLATION_SEND_LIMIT_BYTES = 500
export const MAX_CHUNK_BYTES = 480

// Từ viết tắt thường gặp; không cắt câu ngay sau các từ này.
const ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'vs',
  'etc',
  'no',
  'vol',
  'fig',
  'ch',
  'p',
  'pp',
  'ltd',
  'co',
  'inc',
  'eg',
  'ie',
  'us',
  'uk',
])

const CLAUSE_BREAKS = new Set([',', ';', ':', '—', '–'])

export function utf8ByteLength(text) {
  return textEncoder.encode(String(text ?? '')).length
}

function splitGraphemes(text) {
  if (typeof Intl.Segmenter === 'function') {
    try {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      return Array.from(segmenter.segment(text), (item) => item.segment)
    } catch {
      // Dùng cách dự phòng bên dưới.
    }
  }
  return Array.from(text)
}

function splitSentencesFallback(paragraph) {
  const result = []
  let start = 0

  for (let index = 0; index < paragraph.length; index += 1) {
    const char = paragraph[index]
    if (char !== '.' && char !== '!' && char !== '?' && char !== '…') continue

    // Gộp cụm dấu câu liên tiếp (..., !?, …) và dấu đóng ngoặc/kép ngay sau.
    let end = index
    while (end + 1 < paragraph.length && '.!?…'.includes(paragraph[end + 1])) end += 1
    while (end + 1 < paragraph.length && '"\')]”’'.includes(paragraph[end + 1])) end += 1

    const nextChar = paragraph[end + 1]
    const nextNonSpace = nextChar && /\s/.test(nextChar) ? paragraph.slice(end + 1).match(/\S/)?.[0] : nextChar

    if (char === '.') {
      // Số thập phân (3.14) hoặc chữ thường theo sau: không cắt câu.
      if (index > 0 && /\d/.test(paragraph[index - 1]) && nextChar && /\d/.test(nextChar)) {
        index = end
        continue
      }
      if (nextNonSpace && /[a-zà-ỹ]/.test(nextNonSpace)) {
        index = end
        continue
      }
      const before = paragraph.slice(start, index).match(/([A-Za-zÀ-ỹ.]+)$/)
      const word = before ? before[1].toLowerCase().replace(/\./g, '') : ''
      if (ABBREVIATIONS.has(word)) {
        index = end
        continue
      }
    }

    // Dấu ba chấm giữa câu (chữ thường theo sau): không cắt.
    if (char === '…' && nextNonSpace && /[a-zà-ỹ]/.test(nextNonSpace)) {
      index = end
      continue
    }

    const piece = paragraph.slice(start, end + 1).trim()
    if (piece) result.push(piece)
    start = end + 1
    index = end
  }

  const tail = paragraph.slice(start).trim()
  if (tail) result.push(tail)
  return result.length ? result : [paragraph.trim()].filter(Boolean)
}

function splitSentences(paragraph) {
  if (typeof Intl.Segmenter === 'function') {
    try {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'sentence' })
      const parts = Array.from(segmenter.segment(paragraph), (item) => item.segment)
        .map((part) => part.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
      if (parts.length) return parts
    } catch {
      // Dùng luật dự phòng bên dưới.
    }
  }
  return splitSentencesFallback(paragraph)
}

function splitClauses(sentence) {
  const parts = []
  let start = 0

  for (let index = 0; index < sentence.length; index += 1) {
    if (!CLAUSE_BREAKS.has(sentence[index])) continue
    let end = index
    while (end + 1 < sentence.length && CLAUSE_BREAKS.has(sentence[end + 1])) end += 1
    const nextChar = sentence[end + 1]
    if (nextChar !== undefined && /\s/.test(nextChar)) {
      const piece = sentence.slice(start, end + 1).trim()
      if (piece) parts.push(piece)
      start = end + 1
    }
    index = end
  }

  const tail = sentence.slice(start).trim()
  if (tail) parts.push(tail)
  return parts.length ? parts : [sentence]
}

// Mỗi "đơn vị" là một mảnh nhỏ kèm cách nối với mảnh trước (' ' hoặc '').
function pushGraphemeUnits(text, firstJoin, units, maxBytes) {
  const graphemes = splitGraphemes(text)
  let current = ''
  let join = firstJoin

  const flush = () => {
    if (!current) return
    units.push({ text: current, joinBefore: join, split: true })
    current = ''
    join = ''
  }

  for (const grapheme of graphemes) {
    if (current && utf8ByteLength(current + grapheme) > maxBytes) flush()
    current += grapheme
  }
  flush()
}

function pushWordUnits(text, firstJoin, units, maxBytes) {
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length > 1) {
    words.forEach((word, index) => {
      const join = index === 0 ? firstJoin : ' '
      if (utf8ByteLength(word) <= maxBytes) {
        units.push({ text: word, joinBefore: join, split: true })
      } else {
        pushGraphemeUnits(word, join, units, maxBytes)
      }
    })
    return
  }
  pushGraphemeUnits(text, firstJoin, units, maxBytes)
}

function pushSentenceUnits(sentence, firstJoin, units, maxBytes) {
  if (utf8ByteLength(sentence) <= maxBytes) {
    units.push({ text: sentence, joinBefore: firstJoin })
    return
  }

  const clauses = splitClauses(sentence)
  if (clauses.length > 1) {
    clauses.forEach((clause, index) => {
      const join = index === 0 ? firstJoin : ' '
      if (utf8ByteLength(clause) <= maxBytes) {
        units.push({ text: clause, joinBefore: join, split: true })
      } else {
        pushWordUnits(clause, join, units, maxBytes)
      }
    })
    return
  }

  pushWordUnits(sentence, firstJoin, units, maxBytes)
}

function packUnits(units, maxBytes) {
  const chunks = []
  let current = null

  for (const unit of units) {
    if (!current) {
      current = {
        text: unit.text,
        joinBefore: unit.joinBefore,
        splitSentence: Boolean(unit.split),
      }
      continue
    }
    const candidate = current.text + unit.joinBefore + unit.text
    if (utf8ByteLength(candidate) <= maxBytes) {
      current.text = candidate
      current.splitSentence = current.splitSentence || Boolean(unit.split)
      continue
    }
    chunks.push(current)
    current = {
      text: unit.text,
      joinBefore: unit.joinBefore,
      splitSentence: Boolean(unit.split),
    }
  }
  if (current) chunks.push(current)
  return chunks
}

/**
 * Chia văn bản thành từng phần để gửi dịch, mỗi phần dưới `maxBytes` byte UTF-8.
 *
 * @param {string} text Văn bản gốc (thuần chữ)
 * @param {{ maxBytes?: number }} [options]
 * @returns {{ text: string, bytes: number, paragraphIndex: number, joinBefore: '' | ' ', splitSentence: boolean }[]}
 */
export function chunkTextForTranslation(text, { maxBytes = MAX_CHUNK_BYTES } = {}) {
  const safeMax = Math.max(1, Math.floor(Number(maxBytes) || MAX_CHUNK_BYTES))
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n')
  const paragraphs = normalized
    .split(/\n+/)
    .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  const chunks = []
  paragraphs.forEach((paragraph, paragraphIndex) => {
    const sentences = splitSentences(paragraph)
    const units = []
    sentences.forEach((sentence, index) => {
      pushSentenceUnits(sentence, index === 0 ? '' : ' ', units, safeMax)
    })
    for (const packed of packUnits(units, safeMax)) {
      chunks.push({
        text: packed.text,
        bytes: utf8ByteLength(packed.text),
        paragraphIndex,
        joinBefore: packed.joinBefore,
        splitSentence: Boolean(packed.splitSentence),
      })
    }
  })
  return chunks
}

/**
 * Ghép bản dịch của các phần đã xong, giữ xuống đoạn. Phần lỗi/chưa gửi được bỏ qua
 * (giao diện sẽ báo rõ phần còn thiếu).
 *
 * @param {{ status: string, translatedText?: string, paragraphIndex: number, joinBefore?: string }[]} chunks
 */
export function joinTranslatedChunks(chunks) {
  let output = ''
  let lastParagraphIndex = -1

  for (const chunk of chunks) {
    if (chunk?.status !== 'done') continue
    const text = String(chunk.translatedText ?? '').trim()
    if (!text) continue

    if (lastParagraphIndex === -1) {
      output = text
    } else if (chunk.paragraphIndex !== lastParagraphIndex) {
      output += `\n\n${text}`
    } else {
      // Phần bị tách giữa từ (theo cụm ký tự) nối liền; còn lại nối bằng khoảng trắng.
      output += `${chunk.joinBefore === '' ? '' : ' '}${text}`
    }
    lastParagraphIndex = chunk.paragraphIndex
  }
  return output
}
