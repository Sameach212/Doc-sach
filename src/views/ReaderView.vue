<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { createReaderEngine } from '../services/readerEngine.js'

const props = defineProps({
  file: {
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
// Dòng tạm để thử trên iPhone: cho biết trang cha có đọc được vùng chọn không.
const probeLine = ref('Dòng thử: chưa đọc được vùng chọn.')

// Đối tượng của epub.js phải nằm ngoài hệ thống phản ứng của Vue.
let engine = null
let sessionToken = 0
let stageNoticeTimer = null
let unmounted = false

const fallbackTitle = computed(() => props.file?.name?.replace(/\.epub$/i, '') || 'Sách EPUB')
const displayTitle = computed(() => bookInfo.value.title || fallbackTitle.value)
const displayAuthor = computed(() => bookInfo.value.author)
const isReady = computed(() => !isLoading.value && !errorMessage.value)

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

function describeProbe(probe) {
  if (probe?.state === 'selected') {
    const count = probe.quote?.length || 0
    return `Dòng thử: đọc được vùng chọn (${count} ký tự) bằng kiểm tra định kỳ.`
  }
  if (probe?.state === 'cross-page') {
    return 'Dòng thử: đọc được vùng chọn nhưng vùng chọn vắt qua hai trang.'
  }
  if (probe?.state === 'unreadable') {
    return 'Dòng thử: chưa đọc được vùng chọn trong trang sách.'
  }
  return 'Dòng thử: chưa đọc được vùng chọn.'
}

function handleSelectionProbe(probe) {
  probeLine.value = describeProbe(probe)
}

function handleRelocated(nextLocation) {
  location.value = nextLocation
  // Đổi trang hoặc đổi chương (kể cả khi xoay màn hình làm bố cục đổi) thì bản chụp cũ không còn đúng.
  if (selected.value) clearSelectionState()
}

function destroyEngine() {
  const current = engine
  engine = null
  if (current) current.destroy()
}

function resetReaderState() {
  hideStageNotice()
  clearSelectionState()
  probeLine.value = 'Dòng thử: chưa đọc được vùng chọn.'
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
      onSelectionProbe(probe) {
        if (token === sessionToken) handleSelectionProbe(probe)
      },
    },
  })
  engine = currentEngine

  try {
    const arrayBuffer = await props.file.arrayBuffer()
    if (token !== sessionToken) return

    const info = await currentEngine.open(arrayBuffer)
    if (token !== sessionToken) return

    bookInfo.value = {
      title: info.title || '',
      author: info.author || '',
      language: info.language || '',
      sectionCount: info.sectionCount || 0,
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
  emit('close')
}

onMounted(() => {
  startReader()
})

onBeforeUnmount(() => {
  unmounted = true
  sessionToken += 1
  window.clearTimeout(stageNoticeTimer)
  stageNoticeTimer = null
  destroyEngine()
})
</script>

<template>
  <div class="reader-shell">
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
        <p class="reader-author">{{ displayAuthor || 'Đọc thử — chưa lưu sách' }}</p>
      </div>

      <span class="reader-badge">Đọc thử</span>
    </header>

    <main class="reader-stage">
      <div ref="viewerEl" class="reader-viewer"></div>

      <div v-if="isLoading" class="reader-overlay" role="status" aria-live="polite">
        <span class="reader-spinner" aria-hidden="true"></span>
        <p class="reader-overlay-title">Đang mở sách…</p>
        <p class="reader-overlay-text">{{ fallbackTitle }}</p>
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

      <p v-if="isReady" class="reader-probe" role="status" aria-live="polite">
        {{ probeLine }}
      </p>
    </main>

    <footer
      class="reader-footer"
      :class="{ 'is-covered': Boolean(selected) }"
      :aria-hidden="selected ? 'true' : undefined"
    >
      <p class="reader-hint">Nhấn giữ vào chữ để chọn từ, câu hoặc đoạn</p>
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
            <button class="selection-action" type="button" @click="handlePlaceholderAction('mark')">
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

          <p v-if="actionNotice" class="selection-notice" role="status" aria-live="polite">
            {{ actionNotice }}
          </p>
        </div>
      </section>
    </Transition>
  </div>
</template>
