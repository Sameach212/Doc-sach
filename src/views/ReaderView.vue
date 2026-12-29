<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { createReaderEngine } from '../services/readerEngine.js'
import { cfiRangesOverlap } from '../utils/cfi.js'
import {
  addAnnotation,
  deleteAnnotation,
  getBookForReading,
  listAnnotations,
  loadProgress,
  markBookOpened,
  saveProgress,
  updateAnnotation,
} from '../services/library.js'
import {
  backupErrorText,
  deliverBackupFile,
  exportBackupData,
} from '../services/backup.js'
import {
  FONT_SCALES,
  fontSizePercent,
  loadReaderSettings,
  loadTranslationSettings,
  normalizeFontIndex,
  saveFontIndex,
  saveTheme,
  saveTranslationConsent,
  saveTranslationTarget,
} from '../services/settings.js'
import { registerFlushHandler } from '../services/update.js'
import { getProvider } from '../services/translation/providers.js'
import {
  clearProviderPause,
  PRIMARY_TRANSLATION_PROVIDER_ID,
  translateTextWithCache,
} from '../services/translation/reader.js'
import {
  cleanQuote,
  formatAnnotationTime,
  hasAnnotationNote,
  HIGHLIGHT_COLOR_FILLS,
  HIGHLIGHT_COLOR_LABELS,
  MAX_NOTE_LENGTH,
  normalizeAnnotationNote,
  normalizeHighlightColor,
} from '../utils/annotation.js'

const props = defineProps({
  // Sách đang mở: { kind: 'trial', file, fileName } hoặc
  // { kind: 'saved', id, title, author, fileName } (Blob nằm trong Dexie).
  book: {
    type: Object,
    required: true,
  },
})

const emit = defineEmits(['close'])

const viewerEl = ref(null)
const isLoading = ref(true)
const isTurning = ref(false)
const errorMessage = ref('')
const bookInfo = ref({ title: '', author: '', language: '', sectionCount: 0 })
const location = ref({
  page: 1,
  total: 1,
  atStart: true,
  atEnd: false,
  index: 0,
  href: '',
  cfi: '',
})
const selected = ref(null)
const actionNotice = ref('')
const stageNotice = ref('')

// Đánh dấu & ghi chú (Bước 7, 8): danh sách annotation của sách đang đọc.
const annotations = ref([])
const activeHighlight = ref(null)
const showColorPicker = ref(false)
const noteEditor = ref(null)
const annotationsPanelOpen = ref(false)
const annotationFilter = ref('all')
const savingNote = ref(false)
const annotationBusy = ref(false)
const exportingBackup = ref(false)
const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'].map((name) => ({
  name,
  label: HIGHLIGHT_COLOR_LABELS[name],
  fill: HIGHLIGHT_COLOR_FILLS[name],
}))

const ANNOTATION_FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'note', label: 'Có ghi chú' },
  { value: 'color', label: 'Có màu' },
]

// Cài đặt đọc (Bước 6): cỡ chữ và màu nền, nhớ trong localStorage.
const initialSettings = loadReaderSettings()
const fontIndex = ref(initialSettings.fontIndex)
const theme = ref(initialSettings.theme)

// Dịch khi đọc (Bước 10): bảng dịch riêng ở đáy màn hình, không sửa chữ trong trang sách.
const translation = ref(null)
const trialTranslationCache = new Map()
let translationController = null
let translationSeq = 0
const canShareText =
  typeof navigator !== 'undefined' && typeof navigator.share === 'function'

const SAVE_DEBOUNCE_MS = 300

// Đối tượng của epub.js phải nằm ngoài hệ thống phản ứng của Vue.
let engine = null
let sessionToken = 0
let stageNoticeTimer = null
let unmounted = false

// Lưu vị trí đọc cho sách đã lưu (Bước 5).
let unregisterFlush = null
let progressReady = false
let pendingCfi = ''
let saveTimer = null

const isSavedBook = computed(() => props.book?.kind === 'saved')
const fallbackTitle = computed(() => {
  const name = props.book?.fileName || props.book?.file?.name || ''
  return name.replace(/\.epub$/i, '') || 'Sách EPUB'
})
const displayTitle = computed(
  () => bookInfo.value.title || props.book?.title || fallbackTitle.value,
)
const displaySubtitle = computed(() => {
  if (bookInfo.value.author) return bookInfo.value.author
  if (isSavedBook.value) return props.book?.author || 'Không rõ tác giả'
  return 'Đọc thử — chưa lưu sách'
})
const badgeText = computed(() => (isSavedBook.value ? 'Đã lưu' : 'Đọc thử'))
const isReady = computed(() => !isLoading.value && !errorMessage.value)
const isDark = computed(() => theme.value === 'dark')
const fontPercent = computed(() => fontSizePercent(fontIndex.value))
const fontCanDecrease = computed(() => fontIndex.value > 0)
const fontCanIncrease = computed(() => fontIndex.value < FONT_SCALES.length - 1)

const activeAnnotation = computed(() => {
  const cfiRange = activeHighlight.value?.cfiRange
  if (!cfiRange) return null
  return annotations.value.find((item) => item.cfiRange === cfiRange) || null
})

// Bản ghi dùng cho bảng thao tác đánh dấu (ưu tiên bản trong danh sách để cập nhật ngay).
const panelAnnotation = computed(() => {
  if (activeAnnotation.value) return activeAnnotation.value
  if (!activeHighlight.value?.cfiRange) return null
  return {
    id: activeHighlight.value.id || null,
    cfiRange: activeHighlight.value.cfiRange,
    quote: activeHighlight.value.quote || '',
    color: normalizeHighlightColor(activeHighlight.value.color),
    note: null,
    spineHref: '',
    updatedAt: Date.now(),
  }
})

const panelHasNote = computed(() => hasAnnotationNote(panelAnnotation.value?.note))
const panelHasColor = computed(() => Boolean(normalizeHighlightColor(panelAnnotation.value?.color)))
const panelTitle = computed(() => {
  if (panelHasNote.value && panelHasColor.value) return 'Đánh dấu & ghi chú'
  if (panelHasNote.value) return 'Ghi chú'
  return 'Đánh dấu'
})

const isFooterCovered = computed(
  () =>
    Boolean(selected.value) ||
    Boolean(activeHighlight.value) ||
    Boolean(noteEditor.value) ||
    annotationsPanelOpen.value ||
    Boolean(translation.value),
)

const translationProgressText = computed(() => {
  const state = translation.value
  if (!state?.running) return ''
  if (!state.totalCount) return 'Đang chuẩn bị…'
  return `Đang dịch ${Math.min(state.doneCount, state.totalCount)}/${state.totalCount} phần…`
})

const translationProgressPercent = computed(() => {
  const state = translation.value
  if (!state?.totalCount) return 0
  return Math.max(0, Math.min(100, Math.round((state.doneCount / state.totalCount) * 100)))
})

const translationProviderText = computed(() => {
  const state = translation.value
  if (!state || state.phase !== 'active' || !state.chunks.length) return ''
  const labels = []
  for (const chunk of state.chunks) {
    if (chunk.status === 'done' && chunk.providerLabel && !labels.includes(chunk.providerLabel)) {
      labels.push(chunk.providerLabel)
    }
  }
  if (!labels.length && state.providerLabel) labels.push(state.providerLabel)
  return labels.join(' • ')
})

const translationInfoText = computed(() => {
  const state = translation.value
  if (!state || state.phase !== 'active' || state.running) return ''
  if (!state.chunks.length) return ''
  const total = state.totalCount || state.chunks.length
  const parts = []
  if (total > 1) {
    parts.push(`Đã chia thành ${total} phần, mỗi phần dưới 500 byte, gửi lần lượt.`)
  }
  let counts = `Đã dịch ${state.doneCount}/${total} phần`
  if (state.cachedCount > 0) counts += ` (${state.cachedCount} phần lấy từ cache)`
  if (state.missingCount > 0) counts += `; còn thiếu ${state.missingCount} phần`
  parts.push(`${counts}.`)
  if (translationProviderText.value) parts.push(`Nguồn: ${translationProviderText.value}.`)
  return parts.join(' ')
})

const fallbackProviderLabel = computed(() => {
  const state = translation.value
  if (!state) return ''
  const altId =
    state.providerId === PRIMARY_TRANSLATION_PROVIDER_ID ? 'mymemory' : PRIMARY_TRANSLATION_PROVIDER_ID
  return getProvider(altId)?.label || ''
})

const canFallbackTranslation = computed(() => {
  const state = translation.value
  if (!state || state.running || !state.error || !state.chunks.length) return false
  if (state.missingCount <= 0) return false
  return ['QUOTA', 'RATE_LIMIT', 'NETWORK', 'TIMEOUT', 'BAD_RESPONSE', 'PROVIDER'].includes(
    state.error.code,
  )
})

const noteCount = computed(
  () => annotations.value.filter((item) => hasAnnotationNote(item.note)).length,
)
const colorCount = computed(
  () => annotations.value.filter((item) => Boolean(normalizeHighlightColor(item.color))).length,
)

const filteredAnnotations = computed(() => {
  if (annotationFilter.value === 'note') {
    return annotations.value.filter((item) => hasAnnotationNote(item.note))
  }
  if (annotationFilter.value === 'color') {
    return annotations.value.filter((item) => Boolean(normalizeHighlightColor(item.color)))
  }
  return annotations.value
})

const filterCounts = computed(() => ({
  all: annotations.value.length,
  note: noteCount.value,
  color: colorCount.value,
}))

function annotationColorFill(item) {
  const color = normalizeHighlightColor(item?.color)
  return color ? HIGHLIGHT_COLOR_FILLS[color] : ''
}

const pageLabel = computed(() => {
  const { page, total, index } = location.value
  const chapterCount = bookInfo.value.sectionCount || 0
  // "Ch." viết tắt cho gọn, đủ chỗ trên màn hình điện thoại hẹp.
  const chapterText = chapterCount > 1 ? `Ch. ${index + 1}/${chapterCount}` : ''

  if (chapterText) return total > 1 ? `${chapterText} • ${page}/${total}` : chapterText
  return total > 0 ? `Trang ${page}/${total}` : 'Đang mở…'
})

function describeError(error) {
  switch (error?.code) {
    case 'EPUB_UNSUPPORTED':
      return 'Chưa tải được thư viện đọc EPUB. Hãy tải lại trang rồi thử lại.'
    case 'EPUB_TIMEOUT':
      return 'Mở sách quá lâu. Hãy thử lại hoặc chọn một tệp EPUB khác.'
    case 'EPUB_INVALID':
      return 'Không mở được tệp này. Có thể tệp không phải EPUB hợp lệ, đã bị hỏng hoặc có bảo vệ DRM.'
    default:
      return 'Không đọc được tệp này. Hãy chọn lại tệp EPUB trong Files.'
  }
}

function hideStageNotice() {
  window.clearTimeout(stageNoticeTimer)
  stageNoticeTimer = null
  stageNotice.value = ''
}

function showStageNotice(message, duration = 6500) {
  stageNotice.value = message
  window.clearTimeout(stageNoticeTimer)
  stageNoticeTimer = window.setTimeout(() => {
    stageNoticeTimer = null
    stageNotice.value = ''
  }, duration)
}

function clearSelectionState() {
  selected.value = null
  actionNotice.value = ''
}

function resetProgressTracking() {
  progressReady = false
  window.clearTimeout(saveTimer)
  saveTimer = null
  pendingCfi = ''
}

// Ghi ngay vị trí đang chờ (khi vào nền, đóng app hoặc rời màn hình đọc).
function flushProgress() {
  window.clearTimeout(saveTimer)
  saveTimer = null
  const cfi = pendingCfi
  pendingCfi = ''
  if (!isSavedBook.value || !progressReady || !cfi || !props.book?.id) return Promise.resolve()
  return saveProgress(props.book.id, cfi).catch((error) => {
    console.warn('Không lưu được vị trí đọc:', error)
  })
}

function queueProgressSave(cfi) {
  // Chỉ ghi sau khi đã khôi phục vị trí cũ, để không ghi đè về trang đầu.
  if (!isSavedBook.value || !progressReady || !props.book?.id) return
  if (typeof cfi !== 'string' || !cfi) return
  pendingCfi = cfi
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(flushProgress, SAVE_DEBOUNCE_MS)
}

function changeFont(delta) {
  const next = fontIndex.value + delta
  if (next < 0 || next >= FONT_SCALES.length || isLoading.value || errorMessage.value) return
  fontIndex.value = next
  saveFontIndex(next)

  const current = engine
  if (!current) return
  current.setFontSize(fontSizePercent(next)).catch((error) => {
    console.warn('Không đổi được cỡ chữ:', error)
  })
}

function toggleTheme() {
  const next = isDark.value ? 'light' : 'dark'
  theme.value = next
  saveTheme(next)
  engine?.setTheme(next)
}

function translationTargetName(lang) {
  return lang === 'en' ? 'English' : 'Tiếng Việt'
}

// Mặc định đích là ngôn ngữ khác với ngôn ngữ sách; nhớ lựa chọn gần nhất của người dùng.
function targetLangForNewTranslation() {
  const saved = loadTranslationSettings().lastTarget
  if (saved) return saved
  const bookLanguage = String(bookInfo.value.language || '').toLowerCase()
  return bookLanguage.startsWith('vi') ? 'en' : 'vi'
}

function createTranslationState({ text, paragraphText, cfiRange }) {
  const trimmedText = String(text || '').trim()
  const paragraph = String(paragraphText || '')
    .replace(/\s+/g, ' ')
    .trim()
  const settings = loadTranslationSettings()
  return {
    quoteText: trimmedText,
    sourceText: trimmedText,
    paragraphText: paragraph && paragraph !== trimmedText ? paragraph : '',
    fromParagraph: false,
    cfiRange: cfiRange || '',
    targetLang: targetLangForNewTranslation(),
    phase: settings.consent ? 'active' : 'consent',
    running: false,
    chunks: [],
    totalCount: 0,
    doneCount: 0,
    missingCount: 0,
    cachedCount: 0,
    error: null,
    displayText: '',
    translatedText: '',
    hasSplitSentence: false,
    maxChunkBytes: 0,
    providerId: PRIMARY_TRANSLATION_PROVIDER_ID,
    providerLabel: getProvider(PRIMARY_TRANSLATION_PROVIDER_ID)?.label || '',
    pauseUntil: 0,
    pauseActive: false,
    copyNotice: '',
  }
}

function resetTranslationResult(state) {
  state.chunks = []
  state.totalCount = 0
  state.doneCount = 0
  state.missingCount = 0
  state.cachedCount = 0
  state.error = null
  state.displayText = ''
  state.translatedText = ''
  state.hasSplitSentence = false
  state.maxChunkBytes = 0
  state.pauseUntil = 0
  state.pauseActive = false
  state.copyNotice = ''
  state.providerId = PRIMARY_TRANSLATION_PROVIDER_ID
  state.providerLabel = getProvider(PRIMARY_TRANSLATION_PROVIDER_ID)?.label || ''
}

function applyTranslationResult(state, result) {
  state.chunks = result.chunks
  state.totalCount = result.totalCount
  state.doneCount = result.doneCount
  state.missingCount = result.missingCount
  state.cachedCount = result.cachedCount
  state.translatedText = result.translatedText
  state.displayText = result.displayText
  state.hasSplitSentence = result.hasSplitSentence
  state.maxChunkBytes = result.maxChunkBytes
  state.error = result.error
  state.providerId = result.providerId
  state.providerLabel = result.providerLabel
  state.pauseUntil = result.pauseUntil || 0
  state.pauseActive = Boolean(result.pauseActive)
}

function closeTranslation() {
  translationSeq += 1
  translationController?.abort()
  translationController = null
  translation.value = null
}

function openTranslation({ text, paragraphText = '', cfiRange = '' }) {
  const state = createTranslationState({ text, paragraphText, cfiRange })
  if (!state.sourceText) return
  blurFooterFocus()
  translationSeq += 1
  translationController?.abort()
  translationController = null
  translation.value = state
  activeHighlight.value = null
  showColorPicker.value = false
  noteEditor.value = null
  annotationsPanelOpen.value = false
  clearSelectionState()
  engine?.clearNativeSelection()
  hideStageNotice()
  if (state.phase === 'active') {
    startTranslationRun({ providerId: PRIMARY_TRANSLATION_PROVIDER_ID })
  }
}

function openTranslationFromSelection() {
  if (!selected.value) return
  const snapshot = selected.value
  openTranslation({
    text: snapshot.quote,
    paragraphText: snapshot.paragraphText || '',
    cfiRange: snapshot.cfiRange || '',
  })
}

function openTranslationFromHighlight() {
  const record = panelAnnotation.value
  if (!record?.quote) return
  openTranslation({
    text: record.quote,
    paragraphText: '',
    cfiRange: record.cfiRange || '',
  })
}

async function startTranslationRun({
  providerId = PRIMARY_TRANSLATION_PROVIDER_ID,
  existingChunks = null,
  clearPause = false,
} = {}) {
  const state = translation.value
  if (!state || state.running || state.phase !== 'active') return
  const provider = getProvider(providerId)
  if (!provider) return
  if (clearPause) clearProviderPause(providerId)

  const mySeq = (translationSeq += 1)
  const controller = new AbortController()
  translationController?.abort()
  translationController = controller
  state.running = true
  state.providerId = providerId
  state.providerLabel = provider.label
  state.error = null
  state.pauseUntil = 0
  state.pauseActive = false
  state.copyNotice = ''
  if (!existingChunks) {
    resetTranslationResult(state)
    state.providerId = providerId
    state.providerLabel = provider.label
  }

  try {
    const result = await translateTextWithCache({
      text: state.sourceText,
      targetLang: state.targetLang,
      providerId,
      existingChunks,
      signal: controller.signal,
      persistCache: isSavedBook.value,
      memoryCache: trialTranslationCache,
      onPrepared({ total }) {
        if (mySeq !== translationSeq || translation.value !== state) return
        state.totalCount = total
        state.missingCount = Math.max(0, total - state.doneCount)
      },
      onProgress({ done, total }) {
        if (mySeq !== translationSeq || translation.value !== state) return
        state.totalCount = total
        state.doneCount = done
        state.missingCount = Math.max(0, total - done)
      },
    })
    if (mySeq !== translationSeq || translation.value !== state) return
    applyTranslationResult(state, result)
  } catch (error) {
    if (mySeq !== translationSeq || translation.value !== state) return
    console.warn('Không dịch được:', error)
    state.error = {
      code: error?.code || 'UNKNOWN',
      label: error?.label || 'Lỗi',
      message: error?.message || 'Không dịch được. Hãy thử lại.',
      detail: '',
      providerId,
      providerLabel: provider.label,
    }
    state.missingCount = Math.max(0, state.totalCount - state.doneCount)
  } finally {
    if (translationController === controller) translationController = null
    if (mySeq === translationSeq && translation.value === state) state.running = false
  }
}

function agreeAndTranslate() {
  const state = translation.value
  if (!state || state.running) return
  saveTranslationConsent(true)
  state.phase = 'active'
  state.copyNotice = ''
  startTranslationRun({ providerId: state.providerId || PRIMARY_TRANSLATION_PROVIDER_ID })
}

function declineTranslation() {
  const state = translation.value
  if (!state || state.running) return
  state.phase = 'declined'
  state.copyNotice = ''
}

function setTranslationTarget(lang) {
  const state = translation.value
  const next = lang === 'en' ? 'en' : 'vi'
  if (!state || state.phase !== 'active' || state.running || state.targetLang === next) return
  state.targetLang = next
  saveTranslationTarget(next)
  resetTranslationResult(state)
}

function startFreshTranslation() {
  const state = translation.value
  if (!state || state.running || state.phase !== 'active') return
  startTranslationRun({ providerId: state.providerId || PRIMARY_TRANSLATION_PROVIDER_ID })
}

function retryMissingTranslation({ clearPause = false } = {}) {
  const state = translation.value
  if (!state || state.running || state.phase !== 'active' || !state.chunks.length) return
  startTranslationRun({
    providerId: state.providerId || PRIMARY_TRANSLATION_PROVIDER_ID,
    existingChunks: state.chunks,
    clearPause,
  })
}

function retryWithFallback() {
  const state = translation.value
  if (!state || state.running || state.phase !== 'active' || !state.chunks.length) return
  const altId =
    state.providerId === PRIMARY_TRANSLATION_PROVIDER_ID ? 'mymemory' : PRIMARY_TRANSLATION_PROVIDER_ID
  startTranslationRun({ providerId: altId, existingChunks: state.chunks })
}

function cancelTranslationRun() {
  translationController?.abort()
}

function translateWholeParagraph() {
  const state = translation.value
  if (!state || state.running || state.phase !== 'active' || !state.paragraphText) return
  state.sourceText = state.paragraphText
  state.fromParagraph = true
  resetTranslationResult(state)
  startTranslationRun({ providerId: PRIMARY_TRANSLATION_PROVIDER_ID })
}

function translateSelectedOnly() {
  const state = translation.value
  if (!state || state.running || state.phase !== 'active' || !state.fromParagraph) return
  state.sourceText = state.quoteText
  state.fromParagraph = false
  resetTranslationResult(state)
  startTranslationRun({ providerId: PRIMARY_TRANSLATION_PROVIDER_ID })
}

async function copySourceText() {
  const state = translation.value
  if (!state) return
  const text = state.sourceText
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      state.copyNotice = 'Đã sao chép đoạn chữ.'
      return
    }
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand?.('copy')
    document.body.removeChild(area)
    state.copyNotice = copied
      ? 'Đã sao chép đoạn chữ.'
      : 'Không sao chép được. Hãy chọn đoạn chữ rồi sao chép thủ công.'
  } catch (error) {
    console.warn('Không sao chép được đoạn chữ:', error)
    state.copyNotice = 'Không sao chép được. Hãy chọn đoạn chữ rồi sao chép thủ công.'
  }
}

async function shareSourceText() {
  const state = translation.value
  if (!state || typeof navigator === 'undefined' || typeof navigator.share !== 'function') return
  try {
    await navigator.share({ text: state.sourceText })
    state.copyNotice = 'Đã mở chia sẻ đoạn chữ.'
  } catch (error) {
    if (error?.name === 'AbortError') {
      state.copyNotice = 'Đã hủy chia sẻ.'
    } else {
      console.warn('Không mở được chia sẻ:', error)
      state.copyNotice = 'Không mở được chia sẻ. Hãy dùng “Sao chép đoạn chữ”.'
    }
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') flushProgress()
}

function handlePageHide() {
  flushProgress()
}

function handleSelection(snapshot) {
  if (translation.value) closeTranslation()
  selected.value = snapshot
  actionNotice.value = ''
  hideStageNotice()
}

function handleCrossPageSelection() {
  // Không giữ lại bản chụp cũ khi vùng chọn mới không hợp lệ.
  clearSelectionState()
  showStageNotice('Vùng chọn vắt qua hai trang nên chưa được nhận. Hãy chọn lại gọn trong một trang.')
}

function findAnnotationByCfi(cfiRange) {
  return annotations.value.find((item) => item.cfiRange === cfiRange) || null
}

function hasOwn(object, key) {
  return Boolean(object) && Object.prototype.hasOwnProperty.call(object, key)
}

function sortAnnotations(list) {
  return list
    .slice()
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
}

function replaceLocalAnnotation(record) {
  const rest = annotations.value.filter((item) => item.cfiRange !== record.cfiRange)
  annotations.value = sortAnnotations([record, ...rest])
}

function removeLocalAnnotation(cfiRange) {
  annotations.value = annotations.value.filter((item) => item.cfiRange !== cfiRange)
  engine?.removeAnnotation?.(cfiRange)
  if (activeHighlight.value?.cfiRange === cfiRange) activeHighlight.value = null
}

/**
 * Lưu thay đổi màu/ghi chú cho một annotation (hoặc tạo mới nếu chưa có).
 * Nếu sau thay đổi không còn màu lẫn ghi chú thì xóa bản ghi và overlay.
 */
async function persistAnnotationChange(base, patch, existing = null) {
  const current = existing || findAnnotationByCfi(base.cfiRange) || null
  const hasPatch = (key) => hasOwn(patch, key)
  const nextColor = hasPatch('color')
    ? normalizeHighlightColor(patch.color)
    : normalizeHighlightColor(current?.color ?? base?.color)
  const nextNote = hasPatch('note')
    ? normalizeAnnotationNote(patch.note)
    : normalizeAnnotationNote(current?.note ?? base?.note)
  const cfiRange = current?.cfiRange || base.cfiRange
  const data = {
    cfiRange,
    spineHref: current?.spineHref ?? base?.spineHref ?? '',
    quote: cleanQuote(current?.quote ?? base?.quote ?? ''),
    color: nextColor,
    note: nextNote,
  }

  if (!nextColor && !nextNote) {
    if (current?.id) await deleteAnnotation(current.id)
    removeLocalAnnotation(cfiRange)
    return null
  }

  let record
  if (isSavedBook.value && props.book?.id) {
    record = await addAnnotation(props.book.id, data)
    if (!record) {
      removeLocalAnnotation(cfiRange)
      return null
    }
  } else {
    const now = Date.now()
    record = {
      id: current?.id || null,
      bookId: null,
      ...data,
      createdAt: current?.createdAt || now,
      updatedAt: now,
    }
  }
  replaceLocalAnnotation(record)
  engine?.upsertAnnotation?.({ ...record })
  return record
}

function handleHighlightClick(payload) {
  const data = payload?.data || {}
  const cfiRange = payload?.cfiRange || data.cfiRange || ''
  if (!cfiRange) return
  const found = findAnnotationByCfi(cfiRange)
  const color = found ? found.color : normalizeHighlightColor(data.color)
  const quote = found?.quote || data.quote || ''
  if (!found && !color && data.hasNote !== 'yes') return
  if (translation.value) closeTranslation()
  noteEditor.value = null
  annotationsPanelOpen.value = false
  activeHighlight.value = {
    cfiRange,
    color: color || '',
    quote,
    id: found?.id || null,
  }
  showColorPicker.value = false
  // Đóng thanh chọn chữ để không che bảng thao tác đánh dấu.
  clearSelectionState()
}

async function createHighlight(color) {
  if (!selected.value || annotationBusy.value) return
  const snapshot = selected.value
  const normalizedColor = normalizeHighlightColor(color)
  if (!normalizedColor) return

  annotationBusy.value = true
  try {
    const existing = findAnnotationByCfi(snapshot.cfiRange)
    if (existing) {
      await persistAnnotationChange(existing, { color: normalizedColor }, existing)
      dismissSelection()
      return
    }

    // Nếu vùng chọn giao với đánh dấu cũ (không có ghi chú) thì xóa bản cũ trước,
    // không tạo thêm. Bản có ghi chú được giữ nguyên để không mất chữ người dùng đã viết.
    const overlapping = annotations.value.filter(
      (item) =>
        item.cfiRange !== snapshot.cfiRange &&
        !hasAnnotationNote(item.note) &&
        cfiRangesOverlap(item.cfiRange, snapshot.cfiRange),
    )
    for (const old of overlapping) {
      if (old?.id) await deleteAnnotation(old.id)
      removeLocalAnnotation(old.cfiRange)
    }

    await persistAnnotationChange(snapshot, { color: normalizedColor, note: null }, existing)
    dismissSelection()
  } catch (error) {
    console.warn('Không lưu được đánh dấu:', error)
    showStageNotice('Không lưu được đánh dấu. Hãy thử lại.')
  } finally {
    annotationBusy.value = false
  }
}

async function changeAnnotationColor(color) {
  const record = activeAnnotation.value || panelAnnotation.value
  const normalizedColor = normalizeHighlightColor(color)
  if (!record?.cfiRange || !normalizedColor || annotationBusy.value) return
  annotationBusy.value = true
  try {
    await persistAnnotationChange(record, { color: normalizedColor }, activeAnnotation.value)
  } catch (error) {
    console.warn('Không cập nhật được màu đánh dấu:', error)
    showStageNotice('Không cập nhật được màu đánh dấu. Hãy thử lại.')
  } finally {
    annotationBusy.value = false
  }
}

// Bỏ màu nhưng giữ ghi chú (dùng trong bảng thao tác khi có cả màu lẫn ghi chú).
async function clearAnnotationColor() {
  const record = activeAnnotation.value || panelAnnotation.value
  if (!record?.cfiRange || annotationBusy.value) return
  annotationBusy.value = true
  try {
    const updated = await persistAnnotationChange(record, { color: null }, activeAnnotation.value)
    if (updated) showStageNotice('Đã bỏ màu, ghi chú vẫn được giữ.')
  } catch (error) {
    console.warn('Không bỏ được màu đánh dấu:', error)
    showStageNotice('Không bỏ được màu đánh dấu. Hãy thử lại.')
  } finally {
    annotationBusy.value = false
  }
}

// Xóa ghi chú nhưng giữ màu (dùng trong bảng thao tác khi có cả màu lẫn ghi chú).
async function clearAnnotationNote() {
  const record = activeAnnotation.value || panelAnnotation.value
  if (!record?.cfiRange || annotationBusy.value) return
  annotationBusy.value = true
  try {
    const stillColor = Boolean(normalizeHighlightColor(record.color))
    const updated = await persistAnnotationChange(
      record,
      { note: null },
      activeAnnotation.value,
    )
    if (stillColor && updated) showStageNotice('Đã xóa ghi chú, màu đánh dấu vẫn được giữ.')
    else showStageNotice('Đã xóa ghi chú.')
  } catch (error) {
    console.warn('Không xóa được ghi chú:', error)
    showStageNotice('Không xóa được ghi chú. Hãy thử lại.')
  } finally {
    annotationBusy.value = false
  }
}

async function deleteAnnotationRecord(target = null) {
  const record = target || activeAnnotation.value || panelAnnotation.value
  const cfiRange = record?.cfiRange || noteEditor.value?.cfiRange || activeHighlight.value?.cfiRange
  if (!cfiRange || annotationBusy.value) return false
  annotationBusy.value = true
  try {
    const current = findAnnotationByCfi(cfiRange)
    if (current?.id) await deleteAnnotation(current.id)
    removeLocalAnnotation(cfiRange)
    if (noteEditor.value?.cfiRange === cfiRange) noteEditor.value = null
    showStageNotice('Đã xóa đánh dấu & ghi chú.')
    return true
  } catch (error) {
    console.warn('Không xóa được đánh dấu:', error)
    showStageNotice('Không xóa được đánh dấu. Hãy thử lại.')
    return false
  } finally {
    annotationBusy.value = false
  }
}

// Tên cũ giữ lại cho các nút xóa nhanh trong bảng thao tác.
function deleteHighlight() {
  return deleteAnnotationRecord()
}

// Xác nhận trước khi xóa đánh dấu/ghi chú (Bước 12).
const pendingAnnotationConfirm = ref(null)

function askDeleteAnnotation(target = null) {
  const record = target || activeAnnotation.value || panelAnnotation.value
  const cfiRange =
    record?.cfiRange || noteEditor.value?.cfiRange || activeHighlight.value?.cfiRange
  if (!cfiRange || annotationBusy.value) return
  pendingAnnotationConfirm.value = {
    kind: 'delete',
    target: record || null,
    quote: record?.quote || '',
  }
}

function askClearAnnotationNote() {
  const record = activeAnnotation.value || panelAnnotation.value
  if (!record?.cfiRange || annotationBusy.value) return
  pendingAnnotationConfirm.value = { kind: 'note', target: null, quote: record.quote || '' }
}

function cancelAnnotationConfirm() {
  if (annotationBusy.value) return
  pendingAnnotationConfirm.value = null
}

async function confirmAnnotationAction() {
  const action = pendingAnnotationConfirm.value
  if (!action || annotationBusy.value) return
  if (action.kind === 'note') await clearAnnotationNote()
  else await deleteAnnotationRecord(action.target)
  pendingAnnotationConfirm.value = null
}

function openNoteFromSelection() {
  if (!selected.value) return
  const snapshot = selected.value
  const existing = findAnnotationByCfi(snapshot.cfiRange)
  noteEditor.value = {
    returnTo: 'selection',
    cfiRange: snapshot.cfiRange,
    spineHref: existing?.spineHref || snapshot.spineHref || '',
    quote: cleanQuote(existing?.quote || snapshot.quote),
    note: existing?.note || '',
    color: normalizeHighlightColor(existing?.color),
    error: '',
  }
  showColorPicker.value = false
  clearSelectionState()
  engine?.clearNativeSelection()
  hideStageNotice()
}

function openNoteEditorFor(record, returnTo = 'annotation') {
  if (!record?.cfiRange) return
  if (translation.value) closeTranslation()
  const found = findAnnotationByCfi(record.cfiRange) || record
  noteEditor.value = {
    returnTo,
    cfiRange: found.cfiRange,
    spineHref: found.spineHref || '',
    quote: cleanQuote(found.quote || ''),
    note: found.note || '',
    color: normalizeHighlightColor(found.color),
    error: '',
  }
  showColorPicker.value = false
  if (returnTo === 'panel') {
    annotationsPanelOpen.value = false
    activeHighlight.value = null
  }
  hideStageNotice()
}

function closeNoteEditor() {
  if (savingNote.value) return
  const returnTo = noteEditor.value?.returnTo
  noteEditor.value = null
  if (returnTo === 'panel') annotationsPanelOpen.value = true
}

function setEditorColor(color) {
  if (!noteEditor.value || savingNote.value) return
  noteEditor.value.color = normalizeHighlightColor(color)
  noteEditor.value.error = ''
}

async function saveNoteEditor() {
  const editor = noteEditor.value
  if (!editor || savingNote.value) return
  const rawNote = String(editor.note ?? '')
  if (rawNote.length > MAX_NOTE_LENGTH) {
    editor.error = `Ghi chú quá dài (tối đa ${MAX_NOTE_LENGTH} ký tự). Hãy rút ngắn rồi lưu lại.`
    return
  }

  const note = normalizeAnnotationNote(rawNote)
  const color = normalizeHighlightColor(editor.color)
  const existing = findAnnotationByCfi(editor.cfiRange)

  if (!note && !color && !existing) {
    // Bấm Lưu khi chưa nhập gì và chưa chọn màu: không tạo bản ghi rỗng.
    noteEditor.value = null
    activeHighlight.value = null
    showStageNotice('Ghi chú trống nên không lưu.')
    return
  }

  savingNote.value = true
  editor.error = ''
  const returnTo = editor.returnTo
  try {
    const base = existing || {
      cfiRange: editor.cfiRange,
      spineHref: editor.spineHref,
      quote: editor.quote,
      color: null,
      note: null,
    }
    const record = await persistAnnotationChange(base, { note, color }, existing)
    if (noteEditor.value === editor) noteEditor.value = null
    if (returnTo === 'selection') {
      activeHighlight.value = null
    } else if (returnTo === 'annotation') {
      activeHighlight.value = record
        ? { cfiRange: record.cfiRange, color: record.color || '', quote: record.quote, id: record.id }
        : null
    } else if (returnTo === 'panel') {
      annotationsPanelOpen.value = true
    }
    if (record) {
      showStageNotice(note ? 'Đã lưu ghi chú.' : 'Đã lưu đánh dấu.')
    } else {
      showStageNotice('Đã xóa ghi chú.')
    }
  } catch (error) {
    console.warn('Không lưu được ghi chú:', error)
    if (noteEditor.value === editor) {
      editor.error =
        error?.code === 'NOTE_TOO_LONG'
          ? `Ghi chú quá dài (tối đa ${MAX_NOTE_LENGTH} ký tự). Hãy rút ngắn rồi lưu lại.`
          : 'Không lưu được ghi chú. Hãy thử lại.'
    }
  } finally {
    savingNote.value = false
  }
}

function openAnnotationsPanel() {
  if (!isReady.value || noteEditor.value) return
  blurFooterFocus()
  if (translation.value) closeTranslation()
  clearSelectionState()
  activeHighlight.value = null
  showColorPicker.value = false
  annotationFilter.value = 'all'
  annotationsPanelOpen.value = true
  hideStageNotice()
  engine?.clearNativeSelection()
}

function closeAnnotationsPanel() {
  if (savingNote.value) return
  annotationsPanelOpen.value = false
}

// Xuất riêng đánh dấu/ghi chú của sách đang đọc (Bước 9), cùng định dạng JSON v1.
async function exportCurrentBookBackup() {
  if (!isSavedBook.value || !props.book?.id || exportingBackup.value) return
  exportingBackup.value = true
  try {
    const { json, fileName, counts } = await exportBackupData(props.book.id)
    const result = await deliverBackupFile(json, fileName)
    if (result.method === 'cancelled') {
      showStageNotice('Đã hủy chia sẻ bản sao lưu.')
    } else {
      const how = result.method === 'share' ? 'Đã mở chia sẻ' : 'Đã tải bản sao lưu'
      showStageNotice(`${how} “${fileName}” (${counts.annotations} đánh dấu/ghi chú).`)
    }
  } catch (error) {
    console.warn('Không xuất được bản sao lưu:', error?.code || error)
    showStageNotice(backupErrorText(error))
  } finally {
    exportingBackup.value = false
  }
}

// Bàn phím/Screen reader không giữ tiêu điểm trong thanh công cụ bị ẩn khi mở bảng.
function blurFooterFocus() {
  const active = document.activeElement
  if (active && typeof active.closest === 'function' && active.closest('.reader-footer')) {
    active.blur()
  }
}

function editAnnotationFromList(record) {
  if (!record || annotationBusy.value) return
  openNoteEditorFor(record, 'panel')
}

async function jumpToAnnotation(record) {
  if (!record?.cfiRange || !isReady.value || annotationBusy.value) return
  hideStageNotice()
  annotationsPanelOpen.value = false
  noteEditor.value = null
  activeHighlight.value = null
  clearSelectionState()
  engine?.clearNativeSelection()
  try {
    const ok = await engine?.goToAnnotation?.(record.cfiRange)
    if (!ok) {
      showStageNotice(
        'Không nhảy được tới vị trí này. Đánh dấu vẫn được giữ trong danh sách.',
      )
    }
  } catch (error) {
    console.warn('Không nhảy được tới đánh dấu:', error)
    showStageNotice('Không nhảy được tới vị trí này. Đánh dấu vẫn được giữ trong danh sách.')
  }
}

function handleRelocated(nextLocation) {
  location.value = nextLocation
  queueProgressSave(nextLocation?.cfi || '')
  // Đổi trang hoặc đổi chương (kể cả khi xoay màn hình làm bố cục đổi) thì bản chụp cũ không còn đúng.
  if (selected.value) clearSelectionState()
  activeHighlight.value = null
  showColorPicker.value = false
}

function destroyEngine() {
  const current = engine
  engine = null
  if (current) current.destroy()
}

function resetReaderState() {
  hideStageNotice()
  clearSelectionState()
  if (translation.value) closeTranslation()
  translationSeq += 1
  translationController?.abort()
  translationController = null
  translation.value = null
  activeHighlight.value = null
  showColorPicker.value = false
  noteEditor.value = null
  annotationsPanelOpen.value = false
  annotations.value = []
  annotationBusy.value = false
  savingNote.value = false
  exportingBackup.value = false
  bookInfo.value = { title: '', author: '', language: '', sectionCount: 0 }
  location.value = {
    page: 1,
    total: 1,
    atStart: true,
    atEnd: false,
    index: 0,
    href: '',
    cfi: '',
  }
  isTurning.value = false
  errorMessage.value = ''
}

async function startReader() {
  const token = ++sessionToken
  flushProgress()
  resetProgressTracking()
  destroyEngine()
  resetReaderState()
  isLoading.value = true
  await nextTick()

  if (token !== sessionToken || unmounted || !viewerEl.value) return

  const currentEngine = createReaderEngine({
    container: viewerEl.value,
    callbacks: {
      onSelection(snapshot) {
        if (token === sessionToken) handleSelection(snapshot)
      },
      onCrossPageSelection() {
        if (token === sessionToken) handleCrossPageSelection()
      },
      onRelocated(nextLocation) {
        if (token === sessionToken) handleRelocated(nextLocation)
      },
      onHighlightClick(payload) {
        if (token === sessionToken) handleHighlightClick(payload)
      },
    },
  })
  engine = currentEngine

  try {
    let arrayBuffer
    let startCfi = ''

    if (isSavedBook.value) {
      const record = await getBookForReading(props.book.id)
      if (token !== sessionToken) return
      if (!record) {
        errorMessage.value =
          'Không tìm thấy sách này trong thư viện. Hãy quay lại thư viện và thêm lại sách.'
        isLoading.value = false
        return
      }
      arrayBuffer = await record.blob.arrayBuffer()
      if (token !== sessionToken) return

      const saved = await loadProgress(props.book.id)
      if (token !== sessionToken) return
      startCfi = saved?.cfi || ''
    } else {
      arrayBuffer = await props.book.file.arrayBuffer()
      if (token !== sessionToken) return
    }

    const appearance = { fontSize: fontPercent.value, theme: theme.value }
    const info = await currentEngine.open(arrayBuffer, { startCfi, appearance })
    if (token !== sessionToken) return

    bookInfo.value = {
      title: info.title || props.book?.title || '',
      author: info.author || '',
      language: info.language || '',
      sectionCount: info.sectionCount || 0,
    }

    // Nếu người dùng đổi cỡ chữ/màu nền trong lúc sách đang mở thì áp dụng nốt.
    if (appearance.theme !== theme.value) currentEngine.setTheme(theme.value)
    if (appearance.fontSize !== fontPercent.value) {
      currentEngine.setFontSize(fontPercent.value).catch((error) => {
        console.warn('Không áp dụng được cỡ chữ đã chọn:', error)
      })
    }

    if (isSavedBook.value) {
      // Đã khôi phục vị trí xong; từ giờ mới cho phép ghi vị trí mới.
      progressReady = true
      queueProgressSave(location.value.cfi)
      markBookOpened(props.book.id).catch((error) => {
        console.warn('Không cập nhật được lần đọc gần nhất:', error)
      })

      // Tải đánh dấu/ghi chú đã lưu và vẽ lại trên sách.
      try {
        const list = await listAnnotations(props.book.id)
        if (token !== sessionToken) return
        annotations.value = list
        currentEngine.loadAnnotations(list)
      } catch (error) {
        console.warn('Không tải được danh sách đánh dấu:', error)
      }
    } else {
      annotations.value = []
    }

    isLoading.value = false
  } catch (error) {
    if (token !== sessionToken || error?.code === 'EPUB_ABORTED') return
    errorMessage.value = describeError(error)
    isLoading.value = false
  }
}

async function turnPage(direction) {
  const current = engine
  if (!current || !isReady.value || isTurning.value) return
  if (direction === 'prev' && location.value.atStart) return
  if (direction === 'next' && location.value.atEnd) return

  isTurning.value = true
  hideStageNotice()
  clearSelectionState()
  activeHighlight.value = null
  showColorPicker.value = false
  current.clearNativeSelection()

  try {
    if (direction === 'next') await current.next()
    else await current.prev()
  } catch (error) {
    console.error('Không lật được trang:', error)
    if (sessionToken && !unmounted) {
      showStageNotice('Không lật được trang. Hãy thử lại.')
    }
  } finally {
    isTurning.value = false
  }
}

function dismissSelection() {
  clearSelectionState()
  engine?.clearNativeSelection()
}

function goBack() {
  flushProgress()
  emit('close')
}

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('pagehide', handlePageHide)
  // Trước khi tải lại để cập nhật phiên bản, ghi ngay vị trí đang chờ.
  unregisterFlush = registerFlushHandler(() => flushProgress())
  startReader()
})

onBeforeUnmount(() => {
  unregisterFlush?.()
  unregisterFlush = null
  flushProgress()
  resetProgressTracking()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('pagehide', handlePageHide)
  unmounted = true
  sessionToken += 1
  translationSeq += 1
  translationController?.abort()
  translationController = null
  window.clearTimeout(stageNoticeTimer)
  stageNoticeTimer = null
  destroyEngine()
})
</script>

<template>
  <div class="reader-shell" :class="{ 'is-dark': isDark }">
    <header class="reader-header">
      <button class="reader-back" type="button" aria-label="Quay lại thư viện" @click="goBack">
        <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path
            d="M12.5 4.5 7 10l5.5 5.5"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span>Thư viện</span>
      </button>

      <div class="reader-heading">
        <p class="reader-title">{{ displayTitle }}</p>
        <p class="reader-author">{{ displaySubtitle }}</p>
      </div>

      <span class="reader-badge">{{ badgeText }}</span>
    </header>

    <main class="reader-stage">
      <div ref="viewerEl" class="reader-viewer"></div>

      <div v-if="isLoading" class="reader-overlay" role="status" aria-live="polite">
        <span class="reader-spinner" aria-hidden="true"></span>
        <p class="reader-overlay-title">Đang mở sách…</p>
        <p class="reader-overlay-text">{{ displayTitle }}</p>
      </div>

      <div v-else-if="errorMessage" class="reader-overlay reader-overlay-error" role="alert">
        <span class="reader-error-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" focusable="false">
            <path
              d="M12 3.8 21 20H3L12 3.8Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linejoin="round"
            />
            <path
              d="M12 9.5v4.8M12 17.1v.2"
              fill="none"
              stroke="currentColor"
              stroke-width="1.9"
              stroke-linecap="round"
            />
          </svg>
        </span>
        <p class="reader-overlay-title">Không mở được sách</p>
        <p class="reader-overlay-text">{{ errorMessage }}</p>
        <div class="reader-error-actions">
          <button class="reader-retry" type="button" @click="startReader">Thử lại</button>
          <button class="reader-cancel" type="button" @click="goBack">Quay lại</button>
        </div>
      </div>

      <Transition name="notice">
        <p v-if="stageNotice" class="reader-stage-notice" role="status" aria-live="polite">
          {{ stageNotice }}
        </p>
      </Transition>
    </main>

    <footer
      class="reader-footer"
      :class="{ 'is-covered': isFooterCovered }"
      :aria-hidden="isFooterCovered ? 'true' : undefined"
    >
      <div class="reader-tools" role="group" aria-label="Cỡ chữ và màu nền">
        <button
          class="tool-button"
          type="button"
          aria-label="Chữ nhỏ hơn"
          :disabled="!isReady || !fontCanDecrease"
          @click="changeFont(-1)"
        >
          <span class="tool-size" aria-hidden="true">A−</span>
        </button>
        <span class="reader-scale" aria-live="polite">{{ fontPercent }}%</span>
        <button
          class="tool-button"
          type="button"
          aria-label="Chữ lớn hơn"
          :disabled="!isReady || !fontCanIncrease"
          @click="changeFont(1)"
        >
          <span class="tool-size tool-size-large" aria-hidden="true">A+</span>
        </button>
        <button
          class="tool-button tool-theme"
          type="button"
          :aria-label="isDark ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối'"
          :aria-pressed="isDark"
          @click="toggleTheme"
        >
          <svg v-if="isDark" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <circle
              cx="10"
              cy="10"
              r="3.6"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
            />
            <path
              d="M10 2.2v2M10 15.8v2M2.2 10h2M15.8 10h2M4.5 4.5l1.4 1.4M14.1 14.1l1.4 1.4M15.5 4.5l-1.4 1.4M5.9 14.1l-1.4 1.4"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linecap="round"
            />
          </svg>
          <svg v-else viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path
              d="M15.8 12.3A6.6 6.6 0 0 1 7.7 4.2a6.8 6.8 0 1 0 8.1 8.1Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
            />
          </svg>
          <span>{{ isDark ? 'Sáng' : 'Tối' }}</span>
        </button>
        <button
          class="tool-button tool-annotations"
          type="button"
          :disabled="!isReady"
          :aria-label="
            annotations.length
              ? `Đánh dấu và ghi chú (${annotations.length})`
              : 'Đánh dấu và ghi chú'
          "
          @click="openAnnotationsPanel"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path
              d="M5.5 3.5h9a1 1 0 0 1 1 1v12l-5.5-3.4-5.5 3.4v-12a1 1 0 0 1 1-1Z"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
            />
          </svg>
          <span>Ghi chú</span>
          <span v-if="annotations.length" class="tool-count" aria-hidden="true">
            {{ annotations.length }}
          </span>
        </button>
      </div>

      <div class="reader-controls">
        <button
          class="page-button"
          type="button"
          :disabled="!isReady || isTurning || location.atStart"
          @click="turnPage('prev')"
        >
          <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path
              d="M12.5 4.5 7 10l5.5 5.5"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          Trang trước
        </button>

        <p class="page-indicator" aria-live="polite">{{ pageLabel }}</p>

        <button
          class="page-button"
          type="button"
          :disabled="!isReady || isTurning || location.atEnd"
          @click="turnPage('next')"
        >
          Trang sau
          <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path
              d="M7.5 4.5 13 10l-5.5 5.5"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>
    </footer>

    <Transition name="sheet">
      <section v-if="selected" class="selection-sheet" aria-label="Đoạn chữ đang chọn">
        <div class="selection-inner">
          <div class="selection-top">
            <p class="selection-label">Đoạn chữ đang chọn</p>
            <button
              class="selection-close"
              type="button"
              aria-label="Bỏ chọn"
              @click="dismissSelection"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path
                  d="m5.5 5.5 9 9m0-9-9 9"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>

          <blockquote class="selection-quote">{{ selected.quote }}</blockquote>

          <div class="selection-cfi">
            <span class="selection-cfi-label">CFI</span>
            <code>{{ selected.cfiRange }}</code>
          </div>

          <div class="selection-actions">
            <button
              class="selection-action"
              type="button"
              @click="showColorPicker = !showColorPicker"
            >
              Đánh dấu
            </button>
            <button class="selection-action" type="button" @click="openNoteFromSelection">
              Ghi chú
            </button>
            <button class="selection-action" type="button" @click="openTranslationFromSelection">
              Dịch
            </button>
          </div>

          <div v-if="showColorPicker" class="color-row" role="group" aria-label="Chọn màu đánh dấu">
            <button
              v-for="color in HIGHLIGHT_COLORS"
              :key="color.name"
              class="color-button"
              type="button"
              :style="{ background: color.fill }"
              :aria-label="'Đánh dấu màu ' + color.label"
              @click="createHighlight(color.name)"
            ></button>
          </div>

          <p v-if="actionNotice" class="selection-notice" role="status" aria-live="polite">
            {{ actionNotice }}
          </p>
        </div>
      </section>
    </Transition>

    <Transition name="sheet">
      <section
        v-if="activeHighlight && !noteEditor"
        class="selection-sheet"
        aria-label="Thao tác đánh dấu và ghi chú"
      >
        <div class="selection-inner">
          <div class="selection-top">
            <p class="selection-label">{{ panelTitle }}</p>
            <button
              class="selection-close"
              type="button"
              aria-label="Đóng"
              @click="activeHighlight = null"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path
                  d="m5.5 5.5 9 9m0-9-9 9"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>

          <blockquote class="selection-quote">{{ panelAnnotation?.quote || 'Đoạn đã đánh dấu' }}</blockquote>

          <p v-if="panelHasNote" class="note-preview">{{ panelAnnotation?.note }}</p>

          <div class="color-row" role="group" aria-label="Đổi màu đánh dấu">
            <button
              v-for="color in HIGHLIGHT_COLORS"
              :key="color.name"
              class="color-button"
              type="button"
              :class="{ 'is-active': panelAnnotation?.color === color.name }"
              :style="{ background: color.fill }"
              :aria-label="'Đổi sang màu ' + color.label"
              :aria-pressed="panelAnnotation?.color === color.name"
              :disabled="annotationBusy"
              @click="changeAnnotationColor(color.name)"
            ></button>
          </div>

          <div class="selection-actions selection-actions-wrap">
            <button
              class="selection-action"
              type="button"
              :disabled="annotationBusy"
              @click="openNoteEditorFor(panelAnnotation, 'annotation')"
            >
              {{ panelHasNote ? 'Sửa ghi chú' : 'Thêm ghi chú' }}
            </button>
            <button
              v-if="panelHasNote"
              class="selection-action"
              type="button"
              :disabled="annotationBusy"
              @click="askClearAnnotationNote"
            >
              Xóa ghi chú
            </button>
            <button
              v-if="panelHasNote && panelHasColor"
              class="selection-action"
              type="button"
              :disabled="annotationBusy"
              @click="clearAnnotationColor"
            >
              Bỏ màu
            </button>
            <button
              class="selection-action"
              type="button"
              :disabled="annotationBusy"
              @click="openTranslationFromHighlight"
            >
              Dịch
            </button>
            <button
              class="selection-action selection-action-danger"
              type="button"
              :disabled="annotationBusy"
              @click="askDeleteAnnotation()"
            >
              Xóa hết
            </button>
          </div>

          <p v-if="actionNotice" class="selection-notice" role="status" aria-live="polite">
            {{ actionNotice }}
          </p>
        </div>
      </section>
    </Transition>

    <Transition name="sheet">
      <section v-if="noteEditor" class="selection-sheet note-sheet" aria-label="Ghi chú">
        <div class="selection-inner">
          <div class="selection-top">
            <p class="selection-label">Ghi chú</p>
            <button
              class="selection-close"
              type="button"
              aria-label="Đóng ghi chú"
              :disabled="savingNote"
              @click="closeNoteEditor"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path
                  d="m5.5 5.5 9 9m0-9-9 9"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>

          <blockquote class="selection-quote">{{ noteEditor.quote || 'Đoạn đã chọn' }}</blockquote>

          <label class="note-label" for="reader-note-input">Nội dung ghi chú</label>
          <textarea
            id="reader-note-input"
            v-model="noteEditor.note"
            class="note-input"
            rows="3"
            :maxlength="MAX_NOTE_LENGTH"
            placeholder="Viết ghi chú của bạn…"
            :disabled="savingNote"
            enterkeyhint="newline"
          ></textarea>
          <p class="note-counter" aria-hidden="true">
            {{ (noteEditor.note || '').length }}/{{ MAX_NOTE_LENGTH }}
          </p>

          <div class="color-row note-color-row" role="group" aria-label="Màu đánh dấu kèm ghi chú">
            <button
              v-for="color in HIGHLIGHT_COLORS"
              :key="color.name"
              class="color-button"
              type="button"
              :class="{ 'is-active': noteEditor.color === color.name }"
              :style="{ background: color.fill }"
              :aria-label="'Màu ' + color.label"
              :aria-pressed="noteEditor.color === color.name"
              :disabled="savingNote"
              @click="setEditorColor(noteEditor.color === color.name ? null : color.name)"
            ></button>
            <button
              v-if="noteEditor.color"
              class="color-none"
              type="button"
              :disabled="savingNote"
              @click="setEditorColor(null)"
            >
              Không màu
            </button>
          </div>

          <p v-if="noteEditor.error" class="selection-notice" role="alert">
            {{ noteEditor.error }}
          </p>

          <div class="note-actions">
            <button
              class="selection-action"
              type="button"
              :disabled="savingNote"
              @click="closeNoteEditor"
            >
              Hủy
            </button>
            <button
              class="selection-action selection-action-primary"
              type="button"
              :disabled="savingNote"
              @click="saveNoteEditor"
            >
              {{ savingNote ? 'Đang lưu…' : 'Lưu ghi chú' }}
            </button>
          </div>
        </div>
      </section>
    </Transition>

    <Transition name="sheet">
      <section
        v-if="annotationsPanelOpen && !noteEditor"
        class="selection-sheet annotations-sheet"
        aria-label="Danh sách đánh dấu và ghi chú"
      >
        <div class="selection-inner annotations-inner">
          <div class="selection-top">
            <p class="selection-label">Đánh dấu &amp; ghi chú ({{ annotations.length }})</p>
            <div class="selection-top-actions">
              <button
                v-if="isSavedBook"
                class="reader-export-button"
                type="button"
                :disabled="exportingBackup"
                aria-label="Xuất bản sao lưu JSON của sách này"
                @click="exportCurrentBookBackup"
              >
                {{ exportingBackup ? 'Đang xuất…' : 'Xuất .json' }}
              </button>
              <button
                class="selection-close"
                type="button"
                aria-label="Đóng danh sách"
                @click="closeAnnotationsPanel"
              >
                <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                  <path
                    d="m5.5 5.5 9 9m0-9-9 9"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                  />
                </svg>
              </button>
            </div>
          </div>

          <div class="annotation-filters" role="group" aria-label="Lọc danh sách">
            <button
              v-for="filter in ANNOTATION_FILTERS"
              :key="filter.value"
              class="filter-chip"
              type="button"
              :class="{ 'is-active': annotationFilter === filter.value }"
              :aria-pressed="annotationFilter === filter.value"
              @click="annotationFilter = filter.value"
            >
              {{ filter.label }}
              <span class="filter-count">{{ filterCounts[filter.value] }}</span>
            </button>
          </div>

          <p v-if="filteredAnnotations.length === 0" class="annotation-empty">
            <template v-if="annotations.length === 0">
              Chưa có đánh dấu hay ghi chú nào. Chọn chữ trong sách rồi bấm “Đánh dấu” hoặc “Ghi
              chú”.
            </template>
            <template v-else>Không có mục nào phù hợp với bộ lọc.</template>
          </p>

          <ul v-else class="annotation-list">
            <li
              v-for="item in filteredAnnotations"
              :key="item.id || item.cfiRange"
              class="annotation-item"
            >
              <button
                class="annotation-jump"
                type="button"
                :disabled="annotationBusy"
                @click="jumpToAnnotation(item)"
              >
                <span class="annotation-meta">
                  <span
                    v-if="normalizeHighlightColor(item.color)"
                    class="annotation-color"
                    :style="{ background: annotationColorFill(item) }"
                    :aria-label="'Màu ' + HIGHLIGHT_COLOR_LABELS[item.color]"
                    role="img"
                  ></span>
                  <span v-if="hasAnnotationNote(item.note)" class="annotation-tag">Ghi chú</span>
                  <span class="annotation-time">
                    {{ formatAnnotationTime(item.updatedAt || item.createdAt) }}
                  </span>
                </span>
                <span class="annotation-quote">{{ item.quote || 'Đoạn đã đánh dấu' }}</span>
                <span v-if="hasAnnotationNote(item.note)" class="annotation-note">
                  {{ item.note }}
                </span>
                <span class="annotation-jump-hint">Chạm để tới trang này</span>
              </button>
              <div class="annotation-item-actions">
                <button
                  class="annotation-mini"
                  type="button"
                  :disabled="annotationBusy"
                  @click="editAnnotationFromList(item)"
                >
                  {{ hasAnnotationNote(item.note) ? 'Sửa' : 'Ghi chú' }}
                </button>
                <button
                  class="annotation-mini annotation-mini-danger"
                  type="button"
                  :disabled="annotationBusy"
                  @click="askDeleteAnnotation(item)"
                >
                  Xóa
                </button>
              </div>
            </li>
          </ul>
        </div>
      </section>
    </Transition>

    <Transition name="sheet">
      <section
        v-if="translation"
        class="selection-sheet translation-sheet"
        aria-label="Dịch đoạn chữ"
      >
        <div class="selection-inner translation-inner">
          <div class="selection-top">
            <p class="selection-label">
              {{ translation.fromParagraph ? 'Dịch cả đoạn' : 'Dịch đoạn chữ' }}
            </p>
            <button
              class="selection-close"
              type="button"
              aria-label="Đóng bảng dịch"
              @click="closeTranslation"
            >
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path
                  d="m5.5 5.5 9 9m0-9-9 9"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
            </button>
          </div>

          <div class="translation-source">
            <p class="translation-source-label">
              {{ translation.fromParagraph ? 'Đoạn gốc' : 'Đoạn đã chọn' }}
            </p>
            <blockquote class="selection-quote translation-source-text">
              {{ translation.sourceText }}
            </blockquote>
          </div>

          <template v-if="translation.phase === 'consent'">
            <div class="translation-consent-box">
              <p class="translation-consent-title">Gửi chữ để dịch?</p>
              <p class="translation-consent-text">
                Khi bạn đồng ý, đúng phần chữ trên sẽ được gửi tới Google Translate (điểm truy cập
                công khai không chính thức) và MyMemory để dịch. Không gửi gì khác và không tự gửi
                khi đang đọc. Bạn có thể tắt lại trong mục “Cài đặt dịch” ở Thư viện.
              </p>
            </div>
            <div class="translation-actions">
              <button class="selection-action" type="button" @click="declineTranslation">
                Không đồng ý
              </button>
              <button
                class="selection-action selection-action-primary"
                type="button"
                @click="agreeAndTranslate"
              >
                Đồng ý và dịch
              </button>
            </div>
          </template>

          <template v-else-if="translation.phase === 'declined'">
            <div class="translation-consent-box">
              <p class="translation-consent-title">Chưa gửi chữ ra ngoài</p>
              <p class="translation-consent-text">
                Không có yêu cầu nào được gửi đi. Bạn có thể sao chép hoặc chia sẻ đoạn chữ để tự
                dịch ở ứng dụng khác.
              </p>
            </div>
            <div class="translation-actions translation-actions-wrap">
              <button class="selection-action" type="button" @click="copySourceText">
                Sao chép đoạn chữ
              </button>
              <button
                v-if="canShareText"
                class="selection-action"
                type="button"
                @click="shareSourceText"
              >
                Chia sẻ đoạn chữ
              </button>
              <button
                class="selection-action selection-action-primary"
                type="button"
                @click="agreeAndTranslate"
              >
                Đồng ý và dịch
              </button>
            </div>
            <p v-if="translation.copyNotice" class="translation-hint" role="status">
              {{ translation.copyNotice }}
            </p>
          </template>

          <template v-else>
            <div class="translation-target-row">
              <span class="translation-target-label">Dịch sang</span>
              <div class="translation-targets" role="group" aria-label="Ngôn ngữ đích">
                <button
                  class="translation-target"
                  type="button"
                  :class="{ 'is-active': translation.targetLang === 'vi' }"
                  :aria-pressed="translation.targetLang === 'vi'"
                  :disabled="translation.running"
                  @click="setTranslationTarget('vi')"
                >
                  Tiếng Việt
                </button>
                <button
                  class="translation-target"
                  type="button"
                  :class="{ 'is-active': translation.targetLang === 'en' }"
                  :aria-pressed="translation.targetLang === 'en'"
                  :disabled="translation.running"
                  @click="setTranslationTarget('en')"
                >
                  English
                </button>
              </div>
            </div>

            <template v-if="translation.running">
              <p class="translation-progress-text" role="status" aria-live="polite">
                {{ translationProgressText }}
              </p>
              <div class="translation-progress" aria-hidden="true">
                <span
                  class="translation-progress-bar"
                  :style="{ width: translationProgressPercent + '%' }"
                ></span>
              </div>
              <p v-if="translation.providerLabel" class="translation-hint">
                Nguồn: {{ translation.providerLabel }}
              </p>
            </template>

            <div
              v-if="translation.error"
              class="translate-run-error translation-error"
              role="alert"
            >
              <strong>{{ translation.error.label }}</strong>
              <span>{{ translation.error.message }}</span>
              <small v-if="translation.error.detail">
                Dịch vụ trả lời: {{ translation.error.detail }}
              </small>
            </div>

            <div v-if="translation.displayText" class="translation-result" aria-live="polite">
              <p class="translation-result-label">
                {{ translation.fromParagraph ? 'Bản dịch cả đoạn' : 'Bản dịch' }}
              </p>
              <p class="translation-result-text">{{ translation.displayText }}</p>
            </div>

            <p v-if="translationInfoText" class="translation-hint">{{ translationInfoText }}</p>
            <p v-if="translation.hasSplitSentence" class="translation-hint">
              Có câu dài đã được chia nhỏ để mỗi lần gửi dưới 500 byte.
            </p>
            <p v-if="translation.copyNotice" class="translation-hint" role="status">
              {{ translation.copyNotice }}
            </p>

            <div class="translation-actions translation-actions-wrap">
              <button
                v-if="!translation.running && translation.chunks.length === 0 && !translation.error"
                class="selection-action selection-action-primary"
                type="button"
                @click="startFreshTranslation"
              >
                Dịch sang {{ translationTargetName(translation.targetLang) }}
              </button>

              <button
                v-if="translation.running"
                class="selection-action translation-cancel-button"
                type="button"
                @click="cancelTranslationRun"
              >
                Hủy
              </button>

              <template
                v-if="
                  !translation.running &&
                  translation.error &&
                  translation.missingCount > 0 &&
                  translation.chunks.length > 0
                "
              >
                <button
                  class="selection-action selection-action-primary"
                  type="button"
                  @click="retryMissingTranslation({ clearPause: translation.pauseActive })"
                >
                  {{ translation.pauseActive ? 'Thử lại ngay' : 'Thử lại phần còn thiếu' }}
                </button>
                <button
                  v-if="canFallbackTranslation"
                  class="selection-action"
                  type="button"
                  @click="retryWithFallback"
                >
                  Thử phần còn thiếu bằng {{ fallbackProviderLabel }}
                </button>
              </template>

              <button
                v-if="
                  !translation.running &&
                  !translation.fromParagraph &&
                  translation.paragraphText
                "
                class="selection-action"
                type="button"
                @click="translateWholeParagraph"
              >
                Dịch cả đoạn
              </button>
              <button
                v-if="!translation.running && translation.fromParagraph"
                class="selection-action"
                type="button"
                @click="translateSelectedOnly"
              >
                Chỉ dịch đoạn đã chọn
              </button>
            </div>
          </template>
        </div>
      </section>
    </Transition>

    <div
      v-if="pendingAnnotationConfirm"
      class="confirm-backdrop"
      role="presentation"
      @click.self="cancelAnnotationConfirm"
    >
      <div
        class="confirm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="annotation-confirm-title"
      >
        <h2 id="annotation-confirm-title" class="confirm-title">
          {{ pendingAnnotationConfirm.kind === 'note' ? 'Xóa ghi chú này?' : 'Xóa đánh dấu này?' }}
        </h2>
        <p class="confirm-text">
          <template v-if="pendingAnnotationConfirm.kind === 'note'">
            Ghi chú của đoạn “{{ pendingAnnotationConfirm.quote || 'đã chọn' }}” sẽ bị xóa.
            Màu đánh dấu (nếu có) vẫn được giữ.
          </template>
          <template v-else>
            Đánh dấu và ghi chú của đoạn “{{ pendingAnnotationConfirm.quote || 'đã chọn' }}” sẽ
            bị xóa khỏi sách này.
          </template>
        </p>
        <div class="confirm-actions">
          <button
            class="confirm-cancel"
            type="button"
            :disabled="annotationBusy"
            @click="cancelAnnotationConfirm"
          >
            Hủy
          </button>
          <button
            class="confirm-delete"
            type="button"
            :disabled="annotationBusy"
            @click="confirmAnnotationAction"
          >
            {{ annotationBusy ? 'Đang xóa…' : 'Xóa' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
