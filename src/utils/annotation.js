// Quy ước dữ liệu cho đánh dấu & ghi chú (Bước 7, 8) và xuất/nhập JSON (Bước 9).
// Một bản ghi annotation có thể chỉ có màu, chỉ có ghi chú, hoặc có cả hai.

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink']

export const HIGHLIGHT_COLOR_LABELS = {
  yellow: 'Vàng',
  green: 'Xanh lá',
  blue: 'Xanh dương',
  pink: 'Hồng',
}

export const HIGHLIGHT_COLOR_FILLS = {
  yellow: '#FFE066',
  green: '#A8E6A1',
  blue: '#A5D8FF',
  pink: '#FFC2D9',
}

// Giới hạn an toàn để giao diện và file nhập không làm treo máy.
export const MAX_NOTE_LENGTH = 4000
export const MAX_QUOTE_LENGTH = 10000
export const MAX_CFI_LENGTH = 1000

export function normalizeHighlightColor(value) {
  return HIGHLIGHT_COLORS.includes(value) ? value : null
}

export function cleanQuote(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
}

/** Ghi chú là văn bản thuần; rỗng thì trả về null. */
export function normalizeAnnotationNote(value) {
  if (value === null || value === undefined) return null
  const text = String(value)
    .replace(/\r\n?/g, '\n')
    .trim()
  return text ? text : null
}

export function hasAnnotationNote(value) {
  return Boolean(normalizeAnnotationNote(value))
}

export function isAnnotationEmpty(data) {
  return !normalizeHighlightColor(data?.color) && !hasAnnotationNote(data?.note)
}

export function annotationKind(data) {
  const hasColor = Boolean(normalizeHighlightColor(data?.color))
  const hasNote = hasAnnotationNote(data?.note)
  if (hasColor && hasNote) return 'both'
  if (hasNote) return 'note'
  if (hasColor) return 'color'
  return 'empty'
}

/** Thời gian dễ đọc cho danh sách đánh dấu & ghi chú. */
export function formatAnnotationTime(timestamp) {
  const date = new Date(Number(timestamp) || 0)
  if (Number.isNaN(date.getTime()) || date.getTime() <= 0) return 'Không rõ thời gian'
  const time = date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  const day = date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
  return `${time} • ${day}`
}
