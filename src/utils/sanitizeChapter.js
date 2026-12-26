// Dọn nội dung một chương EPUB ngay trong DOM hiển thị (không sửa tệp EPUB gốc).
// Lớp bảo vệ chính là sandbox của iframe (chỉ allow-same-origin); đây là lớp thứ hai.

const FORBIDDEN_TAGS = new Set(['script', 'iframe', 'object', 'embed'])

const URL_ATTRIBUTES = new Set([
  'href',
  'xlink:href',
  'src',
  'action',
  'formaction',
  'data',
  'poster',
  'cite',
  'background',
  'longdesc',
  'manifest',
  'profile',
])

// DOM đã giải mã HTML entity trong giá trị thuộc tính. Bỏ mọi khoảng trắng và
// ký tự điều khiển để bắt cả các biến thể như "java\tscript:".
const DANGEROUS_URL = /^(?:javascript|vbscript):/i

export function isDangerousUrl(value) {
  if (typeof value !== 'string') return false
  const compact = value.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '')
  return DANGEROUS_URL.test(compact)
}

/**
 * Gỡ thẻ script, iframe, object, embed; mọi thuộc tính sự kiện on*;
 * và mọi liên kết javascript:/vbscript: khỏi tài liệu của chương.
 *
 * @param {Document} doc Tài liệu bên trong iframe của chương
 * @returns {{ removedElements: number, removedHandlers: number, removedUrls: number }}
 */
export function sanitizeChapterDocument(doc) {
  const stats = { removedElements: 0, removedHandlers: 0, removedUrls: 0 }

  if (!doc || !doc.documentElement) return stats

  // Duyệt mọi phần tử, kể cả phần tử trong namespace SVG/MathML.
  for (const element of Array.from(doc.querySelectorAll('*'))) {
    const tagName = (element.localName || element.tagName || '').toLowerCase()

    if (FORBIDDEN_TAGS.has(tagName)) {
      element.remove()
      stats.removedElements += 1
      continue
    }

    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase()

      if (name.startsWith('on')) {
        element.removeAttribute(attribute.name)
        stats.removedHandlers += 1
        continue
      }

      if (URL_ATTRIBUTES.has(name) && isDangerousUrl(attribute.value)) {
        element.removeAttribute(attribute.name)
        stats.removedUrls += 1
      }
    }
  }

  return stats
}
