// Các hàm thuần / thao tác DOM nhỏ dùng cho việc chụp vùng chọn chữ trong iframe.

const graphemeSegmenter = (() => {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return null
  try {
    return new Intl.Segmenter('vi', { granularity: 'grapheme' })
  } catch {
    return null
  }
})()

export function normalizeQuote(raw) {
  return String(raw ?? '').replace(/^\s+|\s+$/g, '')
}

export function countGraphemes(text) {
  if (!text) return 0
  if (!graphemeSegmenter) return Array.from(text).length

  let count = 0
  for (const _segment of graphemeSegmenter.segment(text)) count += 1
  return count
}

export function utf8ByteLength(text) {
  if (!text) return 0
  return new TextEncoder().encode(text).length
}

/**
 * Kiểm tra vùng chọn nằm gọn trong trang đang hiện.
 *
 * epub.js dựng cả chương thành nhiều cột trong iframe rộng hơn màn hình,
 * còn khung đọc (manager.container) chỉ lộ ra một trang. Vì vậy mọi dòng
 * của vùng chọn phải nằm trong khung nhìn của khung đọc; nếu có dòng lấn
 * sang cột/trang khác thì coi là chọn xuyên trang.
 *
 * @param {object} contents Đối tượng Contents của epub.js
 * @param {Range} range Vùng chọn hiện tại trong tài liệu chương
 * @param {object} manager ViewManager của rendition
 * @param {number} tolerance Sai số pixel cho phép
 * @returns {boolean}
 */
export function isRangeInsideVisiblePage(contents, range, manager, tolerance = 2) {
  const frame = contents?.document?.defaultView?.frameElement
  const container = manager?.container

  if (!frame || !container || !range) return false

  const frameRect = frame.getBoundingClientRect()
  const visible = container.getBoundingClientRect()

  if (visible.width <= 0 || visible.height <= 0) return false

  let clientRects = []
  try {
    clientRects = Array.from(range.getClientRects())
  } catch {
    clientRects = []
  }

  const lineRects = clientRects.filter((rect) => rect.width > 0.5 && rect.height > 0.5)

  if (lineRects.length === 0) {
    const bounding = range.getBoundingClientRect()
    if (bounding && bounding.width > 0.5 && bounding.height > 0.5) {
      lineRects.push(bounding)
    }
  }

  if (lineRects.length === 0) return false

  for (const rect of lineRects) {
    const left = frameRect.left + rect.left
    const right = frameRect.left + rect.right
    const top = frameRect.top + rect.top
    const bottom = frameRect.top + rect.bottom

    if (
      left < visible.left - tolerance ||
      right > visible.right + tolerance ||
      top < visible.top - tolerance ||
      bottom > visible.bottom + tolerance
    ) {
      return false
    }
  }

  return true
}
