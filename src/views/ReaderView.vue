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
  FONT_SCALES,
  fontSizePercent,
  loadReaderSettings,
  normalizeFontIndex,
  saveFontIndex,
  saveTheme,
} from '../services/settings.js'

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

// Đánh dấu (Bước 7): danh sách annotation của sách đang đọc và đánh dấu đang chọn.
const annotations = ref([])
const activeHighlight = ref(null)
const showColorPicker = ref(false)
const HIGHLIGHT_COLORS = [
  { name: 'yellow', label: 'Vàng', fill: '#FFE066' },
  { name: 'green', label: 'Xanh lá', fill: '#A8E6A1' },
  { name: 'blue', label: 'Xanh dương', fill: '#A5D8FF' },
  { name: 'pink', label: 'Hồng', fill: '#FFC2D9' },
]

// Cài đặt đọc (Bước 6): cỡ chữ và màu nền, nhớ trong localStorage.
const initialSettings = loadReaderSettings()
const fontIndex = ref(initialSettings.fontIndex)
const theme = ref(initialSettings.theme)

const SAVE_DEBOUNCE_MS = 300

// Đối tượng của epub.js phải nằm ngoài hệ thống phản ứng của Vue.
let engine = null
let sessionToken = 0
let stageNoticeTimer = null
let unmounted = false

// Lưu vị trí đọc cho sách đã lưu (Bước 5).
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
  if (!isSavedBook.value || !progressReady || !cfi || !props.book?.id) return
  saveProgress(props.book.id, cfi).catch((error) => {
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

function handleVisibilityChange() {
  if (document.visibilityState === 'hidden') flushProgress()
}

function handlePageHide() {
  flushProgress()
}

function handleSelection(snapshot) {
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

function handleHighlightClick(payload) {
  const cfiRange = payload?.cfiRange || payload?.data?.cfiRange || ''
  if (!cfiRange) return
  const found = findAnnotationByCfi(cfiRange)
  activeHighlight.value = {
    cfiRange,
    color: found?.color || payload?.data?.color || 'yellow',
    quote: found?.quote || payload?.data?.quote || '',
    id: found?.id || null,
  }
  showColorPicker.value = false
  // Đóng thanh chọn chữ để không che bảng thao tác đánh dấu.
  clearSelectionState()
}

async function createHighlight(color) {
  if (!selected.value) return
  const snapshot = selected.value
  const existing = findAnnotationByCfi(snapshot.cfiRange)
  if (existing) {
    await changeHighlightColor(existing, color)
    dismissSelection()
    return
  }

  // Nếu vùng chọn giao với đánh dấu cũ thì xóa bản cũ trước, không tạo thêm.
  const overlapping = annotations.value.filter(
    (item) => item.cfiRange !== snapshot.cfiRange && cfiRangesOverlap(item.cfiRange, snapshot.cfiRange),
  )
  for (const old of overlapping) {
    if (old?.id) {
      try {
        await deleteAnnotation(old.id)
      } catch (error) {
        console.warn('Không xóa được đánh dấu cũ:', error)
      }
    }
    annotations.value = annotations.value.filter((item) => item.cfiRange !== old.cfiRange)
    engine?.removeHighlight?.(old.cfiRange)
  }

  if (isSavedBook.value && props.book?.id) {
    try {
      const record = await addAnnotation(props.book.id, {
        cfiRange: snapshot.cfiRange,
        spineHref: snapshot.spineHref,
        quote: snapshot.quote,
        color,
        note: null,
      })
      annotations.value = [record, ...annotations.value]
      engine?.addHighlight?.({
        cfiRange: record.cfiRange,
        quote: record.quote,
        color: record.color,
        note: record.note,
        spineHref: record.spineHref,
      })
    } catch (error) {
      console.warn('Không lưu được đánh dấu:', error)
      showStageNotice('Không lưu được đánh dấu. Hãy thử lại.')
      return
    }
  } else {
    const temp = {
      id: null,
      bookId: null,
      cfiRange: snapshot.cfiRange,
      spineHref: snapshot.spineHref,
      quote: snapshot.quote,
      color,
      note: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    annotations.value = [temp, ...annotations.value]
    engine?.addHighlight?.({
      cfiRange: temp.cfiRange,
      quote: temp.quote,
      color: temp.color,
      note: temp.note,
      spineHref: temp.spineHref,
    })
  }

  dismissSelection()
}

async function changeHighlightColor(target, color) {
  const annotation =
    typeof target === 'string'
      ? findAnnotationByCfi(target)
      : target || activeHighlight.value
  if (!annotation?.cfiRange) return
  const cfiRange = annotation.cfiRange
  const record = findAnnotationByCfi(cfiRange)
  if (record?.id) {
    try {
      await updateAnnotation(record.id, { color })
      record.color = color
      record.updatedAt = Date.now()
    } catch (error) {
      console.warn('Không cập nhật được màu đánh dấu:', error)
    }
  } else {
    const local = annotations.value.find((item) => item.cfiRange === cfiRange)
    if (local) local.color = color
  }
  engine?.updateHighlightColor?.(cfiRange, color)
  if (activeHighlight.value?.cfiRange === cfiRange) activeHighlight.value.color = color
}

async function deleteHighlight(cfiRangeArg) {
  const cfiRange = cfiRangeArg || activeHighlight.value?.cfiRange
  if (!cfiRange) return
  const record = findAnnotationByCfi(cfiRange)
  if (record?.id) {
    try {
      await deleteAnnotation(record.id)
    } catch (error) {
      console.warn('Không xóa được đánh dấu:', error)
    }
  }
  annotations.value = annotations.value.filter((item) => item.cfiRange !== cfiRange)
  engine?.removeHighlight?.(cfiRange)
  if (activeHighlight.value?.cfiRange === cfiRange) activeHighlight.value = null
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

function handlePlaceholderAction(kind) {
  if (!selected.value) return

  if (kind === 'mark') {
    actionNotice.value =
      'Đánh dấu sẽ hoạt động ở Bước 7. Đoạn chữ và CFI ở trên vẫn được giữ nguyên để thử tiếp.'
  } else if (kind === 'note') {
    actionNotice.value =
      'Ghi chú sẽ hoạt động ở Bước 8. Đoạn chữ và CFI ở trên vẫn được giữ nguyên để thử tiếp.'
  } else if (kind === 'translate') {
    actionNotice.value = 'Dịch sẽ hoạt động ở Bước 10. Chưa có chữ nào được gửi đi.'
  }
}

function goBack() {
  flushProgress()
  emit('close')
}

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('pagehide', handlePageHide)
  startReader()
})

onBeforeUnmount(() => {
  flushProgress()
  resetProgressTracking()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('pagehide', handlePageHide)
  unmounted = true
  sessionToken += 1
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
      :class="{ 'is-covered': Boolean(selected) }"
      :aria-hidden="selected ? 'true' : undefined"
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
            <button class="selection-action" type="button" @click="handlePlaceholderAction('note')">
              Ghi chú
            </button>
            <button
              class="selection-action"
              type="button"
              @click="handlePlaceholderAction('translate')"
            >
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
      <section v-if="activeHighlight" class="selection-sheet" aria-label="Thao tác đánh dấu">
        <div class="selection-inner">
          <div class="selection-top">
            <p class="selection-label">Đánh dấu</p>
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

          <blockquote class="selection-quote">{{ activeHighlight.quote || 'Đoạn đã đánh dấu' }}</blockquote>

          <div class="color-row" role="group" aria-label="Đổi màu đánh dấu">
            <button
              v-for="color in HIGHLIGHT_COLORS"
              :key="color.name"
              class="color-button"
              type="button"
              :class="{ 'is-active': activeHighlight.color === color.name }"
              :style="{ background: color.fill }"
              :aria-label="'Đổi sang màu ' + color.label"
              @click="changeHighlightColor(null, color.name)"
            ></button>
          </div>

          <div class="selection-actions">
            <button class="selection-action" type="button" @click="handlePlaceholderAction('note')">
              Ghi chú
            </button>
            <button class="selection-action" type="button" @click="handlePlaceholderAction('translate')">
              Dịch
            </button>
            <button class="selection-action selection-action-danger" type="button" @click="deleteHighlight()">
              Xóa
            </button>
          </div>

          <p v-if="actionNotice" class="selection-notice" role="status" aria-live="polite">
            {{ actionNotice }}
          </p>
        </div>
      </section>
    </Transition>
  </div>
</template>
