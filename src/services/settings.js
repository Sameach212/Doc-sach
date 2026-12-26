// Cài đặt nhỏ để đọc ngay khi mở app (localStorage, mục 4.2 PLAN.md).
// Chỉ lưu cỡ chữ và màu nền; không chứa nội dung sách.

const FONT_SCALE_KEY = 'fontScale'
const THEME_KEY = 'theme'

// 5 mức cỡ chữ (phần trăm so với cỡ gốc của sách).
export const FONT_SCALES = [90, 100, 115, 130, 150]
export const DEFAULT_FONT_INDEX = 1
export const DEFAULT_THEME = 'light'

function readStorage(key) {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Safari ở chế độ riêng tư có thể không cho ghi; bỏ qua để không làm lỗi đọc.
  }
}

export function normalizeTheme(value) {
  if (value === 'dark') return 'dark'
  if (value === 'light') return 'light'
  return ''
}

/** Lần đầu theo cài đặt hệ thống nếu trình duyệt cho biết. */
export function detectSystemTheme() {
  try {
    if (typeof window.matchMedia !== 'function') return DEFAULT_THEME
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function normalizeFontIndex(value) {
  const index = Number(value)
  if (!Number.isInteger(index) || index < 0 || index >= FONT_SCALES.length) {
    return DEFAULT_FONT_INDEX
  }
  return index
}

/** Cỡ chữ (phần trăm) của một mức. */
export function fontSizePercent(index) {
  return FONT_SCALES[normalizeFontIndex(index)]
}

/**
 * Đọc cài đặt đã lưu.
 * Cỡ chữ sai/thiếu thì về 100%; màu nền chưa chọn lần nào thì theo hệ thống.
 */
export function loadReaderSettings() {
  const storedPercent = Number(readStorage(FONT_SCALE_KEY))
  const storedFontIndex = FONT_SCALES.indexOf(storedPercent)
  const storedTheme = normalizeTheme(readStorage(THEME_KEY))
  return {
    fontIndex: storedFontIndex >= 0 ? storedFontIndex : DEFAULT_FONT_INDEX,
    theme: storedTheme || detectSystemTheme(),
  }
}

export function saveFontIndex(index) {
  writeStorage(FONT_SCALE_KEY, String(fontSizePercent(index)))
}

export function saveTheme(theme) {
  writeStorage(THEME_KEY, normalizeTheme(theme) || DEFAULT_THEME)
}
