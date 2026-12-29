<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import TranslateTrial from '../components/TranslateTrial.vue'
import {
  deleteBook,
  importBookFile,
  listBooks,
  requestPersistentStorage,
} from '../services/library.js'
import {
  applyBackupImport,
  backupErrorText,
  deliverBackupFile,
  exportBackupData,
  previewBackupImport,
  readBackupFile,
} from '../services/backup.js'
import {
  clearTranslationCache,
  countTranslationCache,
} from '../services/translation/cache.js'
import { loadTranslationSettings, saveTranslationConsent } from '../services/settings.js'

const emit = defineEmits(['open-trial-book', 'open-saved-book'])

const baseUrl = import.meta.env.BASE_URL

const savedFileInput = ref(null)
const trialFileInput = ref(null)
const jsonFileInput = ref(null)

const books = ref([])
const loadingBooks = ref(true)
const importing = ref(false)
const deleting = ref(false)
const pendingDelete = ref(null)
const message = ref({ kind: 'info', text: '' })
let messageTimer = null

// Sao lưu và khôi phục JSON (Bước 9).
const exporting = ref(false)
const exportingBookId = ref('')
const readingBackup = ref(false)
const applyingBackup = ref(false)
// Cài đặt dịch (Bước 10): đồng ý gửi chữ + xóa cache bản dịch.
const translationSettings = ref(loadTranslationSettings())
const translationCacheCount = ref(0)
const clearingTranslationCache = ref(false)
const pendingClearCache = ref(false)

const backupPreview = ref(null)
const backupBusy = computed(() => exporting.value || readingBackup.value || applyingBackup.value)
const backupHasChanges = computed(
  () => (backupPreview.value?.plan?.summary?.totalOperations || 0) > 0,
)
const previewMissingBooks = computed(() => backupPreview.value?.plan?.missingBooks || [])

const IMPORT_ERROR_TEXT = {
  NOT_EPUB: 'Tệp này không phải sách EPUB (cần tệp có đuôi .epub).',
  EMPTY: 'Tệp này rỗng, không có nội dung.',
  READ_FAILED: 'Không đọc được tệp. Hãy thử chọn lại.',
  HASH_FAILED: 'Không kiểm tra được tệp này. Hãy thử lại.',
  EPUB_INVALID: 'Tệp EPUB bị hỏng hoặc không đọc được, nên không thêm vào thư viện.',
  EPUB_TIMEOUT: 'Kiểm tra tệp quá lâu. Tệp có thể bị hỏng. Hãy thử lại.',
  UNSUPPORTED: 'Trình duyệt này thiếu bộ đọc EPUB nội bộ.',
  NO_SPACE: 'Máy không còn đủ chỗ để lưu sách này.',
  SAVE_FAILED: 'Không lưu được sách vào thư viện. Hãy thử lại.',
  UNKNOWN: 'Có lỗi khi thêm sách. Hãy thử lại.',
}

const testBooks = [
  {
    title: 'Bài thử chặn script',
    description: 'Tệp lành tính để kiểm tra script và liên kết nguy hiểm không chạy.',
    href: `${baseUrl}test-books/thu-nghiem-script.epub`,
  },
  {
    title: 'Sách mẫu để chọn chữ',
    description: 'Truyện ngắn 5 chương dùng để thử lật trang và chọn từ, câu, đoạn.',
    href: `${baseUrl}test-books/sach-mau.epub`,
  },
]

function showMessage(text, kind = 'info') {
  message.value = { text, kind }
  window.clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => {
    message.value = { kind: 'info', text: '' }
  }, 8000)
}

function importErrorText(result) {
  return IMPORT_ERROR_TEXT[result?.code] || IMPORT_ERROR_TEXT.UNKNOWN
}

function formatSize(bytes) {
  const value = Number(bytes) || 0
  if (value < 1024) return `${value} byte`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

function formatDate(timestamp) {
  const date = new Date(Number(timestamp) || 0)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

async function refreshBooks() {
  try {
    books.value = await listBooks()
  } catch (error) {
    console.error('Không đọc được thư viện:', error)
    showMessage('Không đọc được thư viện trên máy này. Hãy tải lại app.', 'error')
  } finally {
    loadingBooks.value = false
  }
}

function openSavedPicker() {
  if (importing.value) return
  savedFileInput.value?.click()
}

function openTrialPicker() {
  trialFileInput.value?.click()
}

async function handleSavedFileChange(event) {
  const file = event.target.files?.[0]
  // Xóa lựa chọn cũ để lần sau chọn lại đúng tệp đó vẫn nhận sự kiện change.
  event.target.value = ''
  if (!file || importing.value) return

  importing.value = true
  showMessage(`Đang kiểm tra “${file.name}”…`, 'info')
  try {
    const result = await importBookFile(file)
    if (result.ok) {
      await refreshBooks()
      showMessage(`Đã thêm “${result.book.title}” vào thư viện.`, 'success')
    } else if (result.code === 'DUPLICATE') {
      const title = result.book?.title || file.name
      showMessage(`Sách này đã có trong thư viện: “${title}”. Không thêm bản trùng.`, 'info')
    } else {
      console.warn('Không thêm được sách:', result.code, result.cause)
      showMessage(importErrorText(result), 'error')
    }
  } catch (error) {
    console.error('Lỗi khi thêm sách:', error)
    showMessage(IMPORT_ERROR_TEXT.UNKNOWN, 'error')
  } finally {
    importing.value = false
  }
}

function handleTrialFileChange(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (file) emit('open-trial-book', file)
}

async function exportBackup(book = null) {
  if (exporting.value || readingBackup.value || applyingBackup.value) return
  exporting.value = true
  exportingBookId.value = book?.id || ''
  try {
    const { json, fileName, counts } = await exportBackupData(book?.id || null)
    const result = await deliverBackupFile(json, fileName)
    if (result.method === 'cancelled') {
      showMessage('Đã hủy chia sẻ bản sao lưu.', 'info')
    } else if (result.method === 'share') {
      showMessage(
        `Đã mở chia sẻ “${fileName}” (${counts.annotations} đánh dấu/ghi chú).`,
        'success',
      )
    } else {
      showMessage(
        `Đã tải bản sao lưu “${fileName}” (${counts.annotations} đánh dấu/ghi chú).`,
        'success',
      )
    }
  } catch (error) {
    console.warn('Không xuất được bản sao lưu:', error?.code || error)
    showMessage(backupErrorText(error), 'error')
  } finally {
    exporting.value = false
    exportingBookId.value = ''
  }
}

function exportAllBackup() {
  return exportBackup(null)
}

function exportBookBackup(book) {
  return exportBackup(book)
}

function openBackupPicker() {
  if (backupBusy.value || importing.value) return
  jsonFileInput.value?.click()
}

async function handleBackupFileChange(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || backupBusy.value) return
  readingBackup.value = true
  try {
    const parsed = await readBackupFile(file)
    const plan = await previewBackupImport(parsed)
    backupPreview.value = { fileName: file.name, plan }
  } catch (error) {
    console.warn('Không đọc được bản sao lưu:', error?.code || error)
    showMessage(backupErrorText(error), 'error')
  } finally {
    readingBackup.value = false
  }
}

function cancelBackupPreview() {
  if (applyingBackup.value) return
  backupPreview.value = null
}

async function confirmBackupImport() {
  const preview = backupPreview.value
  if (!preview || applyingBackup.value || !backupHasChanges.value) return
  applyingBackup.value = true
  try {
    const result = await applyBackupImport(preview.plan)
    const missing = previewMissingBooks.value.length
    const invalid =
      (preview.plan.summary?.invalidAnnotations || 0) + (preview.plan.summary?.invalidBooks || 0)
    backupPreview.value = null
    await refreshBooks()
    let text = `Đã nhập bản sao lưu: thêm mới ${result.added}, cập nhật ${result.updated}`
    if (result.skipped) text += `, bỏ qua ${result.skipped}`
    text += ' bản ghi.'
    if (missing > 0) {
      text += ` Còn ${missing} sách chưa có trên máy này: hãy thêm đúng tệp EPUB rồi nhập lại.`
    }
    if (invalid > 0) text += ` Đã bỏ qua ${invalid} bản ghi lỗi trong tệp.`
    showMessage(text, 'success')
  } catch (error) {
    console.error('Không nhập được bản sao lưu:', error)
    showMessage('Không nhập được bản sao lưu. Dữ liệu cũ vẫn giữ nguyên. Hãy thử lại.', 'error')
  } finally {
    applyingBackup.value = false
  }
}

async function refreshTranslationCacheCount() {
  translationCacheCount.value = await countTranslationCache()
}

function toggleTranslationConsent() {
  const next = !translationSettings.value.consent
  saveTranslationConsent(next)
  translationSettings.value = { ...translationSettings.value, consent: next }
  showMessage(
    next
      ? 'Đã cho phép gửi chữ khi bấm Dịch. Chữ chỉ được gửi khi bạn bấm nút dịch.'
      : 'Đã tắt gửi chữ ra dịch vụ ngoài. Khi bấm Dịch, app sẽ không gửi chữ đi cho tới khi bạn đồng ý lại.',
    'info',
  )
}

function askClearTranslationCache() {
  if (clearingTranslationCache.value) return
  pendingClearCache.value = true
}

function cancelClearTranslationCache() {
  if (clearingTranslationCache.value) return
  pendingClearCache.value = false
}

async function confirmClearTranslationCache() {
  if (clearingTranslationCache.value) return
  clearingTranslationCache.value = true
  try {
    const cleared = await clearTranslationCache()
    await refreshTranslationCacheCount()
    showMessage(
      cleared > 0
        ? `Đã xóa cache dịch (${cleared} phần).`
        : 'Cache dịch đang trống, không có gì để xóa.',
      'success',
    )
  } catch (error) {
    console.warn('Không xóa được cache dịch:', error)
    showMessage('Không xóa được cache dịch. Hãy thử lại.', 'error')
  } finally {
    clearingTranslationCache.value = false
    pendingClearCache.value = false
  }
}

function openSavedBook(book) {
  if (importing.value || deleting.value) return
  emit('open-saved-book', book)
}

function bookLine(book) {
  const author = book.author || 'Không rõ tác giả'
  const size = formatSize(book.size)
  const when = book.lastOpenedAt
    ? `Đọc gần nhất ${formatDate(book.lastOpenedAt)}`
    : `Thêm ngày ${formatDate(book.addedAt)}`
  return `${author} • ${size} • ${when}`
}

function askDelete(book) {
  if (deleting.value) return
  pendingDelete.value = book
}

function cancelDelete() {
  if (deleting.value) return
  pendingDelete.value = null
}

async function confirmDelete() {
  const book = pendingDelete.value
  if (!book || deleting.value) return
  deleting.value = true
  try {
    await deleteBook(book.id)
    pendingDelete.value = null
    await refreshBooks()
    showMessage(`Đã xóa “${book.title}” khỏi thư viện.`, 'success')
  } catch (error) {
    console.error('Không xóa được sách:', error)
    showMessage('Không xóa được sách. Hãy thử lại.', 'error')
  } finally {
    deleting.value = false
  }
}

onMounted(() => {
  refreshBooks()
  requestPersistentStorage()
  refreshTranslationCacheCount()
})

onBeforeUnmount(() => {
  window.clearTimeout(messageTimer)
})
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <div class="header-inner">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <path
                d="M12 6.5C9.8 5 6.8 4.5 4 5v12.5c2.8-.5 5.8 0 8 1.5 2.2-1.5 5.2-2 8-1.5V5c-2.8-.5-5.8 0-8 1.5Z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linejoin="round"
              />
              <path
                d="M12 6.5V19"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <div class="brand-text">
            <p class="eyebrow">Thư viện cá nhân</p>
            <h1>Tủ Sách</h1>
          </div>
        </div>
        <span class="preview-pill">v1</span>
      </div>
    </header>

    <main class="library">
      <input
        ref="savedFileInput"
        class="visually-hidden"
        type="file"
        accept=".epub,application/epub+zip,application/octet-stream"
        tabindex="-1"
        aria-hidden="true"
        @change="handleSavedFileChange"
      />
      <input
        ref="trialFileInput"
        class="visually-hidden"
        type="file"
        accept=".epub,application/epub+zip,application/octet-stream"
        tabindex="-1"
        aria-hidden="true"
        @change="handleTrialFileChange"
      />
      <input
        ref="jsonFileInput"
        class="visually-hidden"
        type="file"
        accept=".json,application/json,text/plain"
        tabindex="-1"
        aria-hidden="true"
        @change="handleBackupFileChange"
      />

      <Transition name="notice">
        <p
          v-if="message.text"
          class="notice library-notice"
          :class="`is-${message.kind}`"
          role="status"
        >
          {{ message.text }}
        </p>
      </Transition>

      <p v-if="loadingBooks" class="library-status" role="status">Đang mở thư viện…</p>

      <section
        v-else-if="books.length === 0"
        class="empty-card"
        aria-labelledby="empty-title"
      >
        <div class="empty-art" aria-hidden="true">
          <svg viewBox="0 0 260 170" focusable="false">
            <circle cx="130" cy="78" r="66" fill="#dce9df" />
            <circle cx="196" cy="38" r="7" fill="#e0a84f" opacity=".85" />
            <path
              d="M42 44l3 8 8 3-8 3-3 8-3-8-8-3 8-3 3-8Z"
              fill="#e0a84f"
              opacity=".9"
            />
            <path
              d="M216 92l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z"
              fill="#2f6b52"
              opacity=".55"
            />
            <ellipse cx="130" cy="132" rx="64" ry="6" fill="#1f4d3a" opacity=".12" />
            <rect x="34" y="132" width="192" height="10" rx="5" fill="#d8b98c" />
            <rect x="46" y="142" width="168" height="4" rx="2" fill="#1f4d3a" opacity=".12" />
            <path
              d="M130 52c-16-10-38-13-62-9v76c24-4 46-1 62 9V52Z"
              fill="#fffdf8"
              stroke="#1f4d3a"
              stroke-width="3"
              stroke-linejoin="round"
            />
            <path
              d="M130 52c16-10 38-13 62-9v76c-24-4-46-1-62 9V52Z"
              fill="#fffdf8"
              stroke="#1f4d3a"
              stroke-width="3"
              stroke-linejoin="round"
            />
            <path
              d="M130 52v76"
              fill="none"
              stroke="#1f4d3a"
              stroke-width="3"
              stroke-linecap="round"
            />
            <path
              d="M82 66c12-1 23 1 32 5M82 82c12-1 23 1 32 5M82 98c12-1 23 1 32 5"
              fill="none"
              stroke="#9db8a8"
              stroke-width="4"
              stroke-linecap="round"
            />
            <path
              d="M178 66c-12-1-23 1-32 5M178 82c-12-1-23 1-32 5M178 98c-12-1-23 1-32 5"
              fill="none"
              stroke="#9db8a8"
              stroke-width="4"
              stroke-linecap="round"
            />
            <path d="M158 48h16v32l-8-7-8 7V48Z" fill="#e0a84f" />
          </svg>
        </div>

        <p class="kicker">Đọc EPUB ngay trên máy này</p>
        <h2 id="empty-title">Thư viện của bạn đang trống</h2>
        <p class="empty-copy">
          Chọn tệp EPUB trong ứng dụng Files để thêm sách. Sách được lưu ngay trên máy này;
          vuốt tắt app rồi mở lại vẫn còn đủ.
        </p>

        <div class="library-actions">
          <button
            class="primary-button"
            type="button"
            :disabled="importing"
            @click="openSavedPicker"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              <path
                d="M10 4v12M4 10h12"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            {{ importing ? 'Đang kiểm tra…' : 'Thêm sách' }}
          </button>
          <button class="text-button" type="button" @click="openTrialPicker">
            Đọc thử không lưu
          </button>
        </div>
      </section>

      <section v-else class="book-library" aria-labelledby="books-title">
        <div class="book-library-head">
          <div>
            <p class="kicker">Lưu trên máy này</p>
            <h2 id="books-title">Sách của bạn ({{ books.length }})</h2>
          </div>
          <button
            class="add-button"
            type="button"
            :disabled="importing"
            @click="openSavedPicker"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              <path
                d="M10 4v12M4 10h12"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            {{ importing ? 'Đang kiểm tra…' : 'Thêm sách' }}
          </button>
        </div>

        <ul class="book-list">
          <li v-for="book in books" :key="book.id" class="book-item">
            <button
              class="book-open"
              type="button"
              :aria-label="`Đọc sách ${book.title}`"
              @click="openSavedBook(book)"
            >
              <span class="book-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false">
                  <path
                    d="M12 6.5C9.8 5 6.8 4.5 4 5v12.5c2.8-.5 5.8 0 8 1.5 2.2-1.5 5.2-2 8-1.5V5c-2.8-.5-5.8 0-8 1.5Z"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <path
                    d="M12 6.5V19"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                  />
                </svg>
              </span>
              <span class="book-info">
                <strong>{{ book.title }}</strong>
                <small>{{ bookLine(book) }}</small>
              </span>
            </button>
            <button
              class="book-export"
              type="button"
              :disabled="exporting"
              :aria-label="`Xuất dữ liệu sách ${book.title}`"
              @click="exportBookBackup(book)"
            >
              {{ exporting && exportingBookId === book.id ? '…' : 'Xuất' }}
            </button>
            <button
              class="book-delete"
              type="button"
              :aria-label="`Xóa sách ${book.title}`"
              @click="askDelete(book)"
            >
              Xóa
            </button>
          </li>
        </ul>

        <p class="book-library-note">
          Chạm vào một sách để mở đọc. Vị trí đang đọc được lưu ngay trên máy này.
          Chưa có sách nào được tải lên mạng.
        </p>
      </section>

      <section class="backup-card" aria-labelledby="backup-title">
        <div class="backup-head">
          <p class="kicker">Sao lưu &amp; khôi phục</p>
          <h2 id="backup-title">Giữ ghi chú và đánh dấu an toàn</h2>
          <p class="backup-copy">
            Xuất tệp JSON để lưu vào Files hoặc iCloud. Tệp chỉ chứa đánh dấu và ghi chú,
            không chứa sách, vị trí đọc hay bản dịch.
          </p>
        </div>
        <div class="backup-actions">
          <button
            class="primary-button"
            type="button"
            :disabled="backupBusy || importing"
            @click="exportAllBackup"
          >
            {{ exporting && !exportingBookId ? 'Đang xuất…' : 'Xuất tất cả (.json)' }}
          </button>
          <button
            class="text-button"
            type="button"
            :disabled="backupBusy || importing"
            @click="openBackupPicker"
          >
            {{ readingBackup ? 'Đang đọc tệp…' : 'Nhập từ JSON' }}
          </button>
        </div>
        <p class="backup-note">
          Nhập tệp là bổ sung hoặc cập nhật đánh dấu theo sách và vị trí; không tự xóa đánh dấu
          đang có. Tệp JSON chỉ nằm trên máy này cho tới khi bạn tự chia sẻ hoặc lưu đi.
        </p>
      </section>

      <section class="backup-card translation-settings-card" aria-labelledby="translation-settings-title">
        <div class="backup-head">
          <p class="kicker">Cài đặt dịch</p>
          <h2 id="translation-settings-title">Dịch Anh ↔ Việt khi đọc</h2>
          <p class="backup-copy">
            Khi bạn bấm “Dịch” trong lúc đọc, đúng phần chữ cần dịch sẽ được gửi tới Google
            Translate (điểm truy cập công khai không chính thức) và MyMemory. Không tự gửi khi
            đang đọc. Bản dịch đã xong được lưu cache trên máy này.
          </p>
        </div>

        <div class="settings-row">
          <div class="settings-row-text">
            <strong>Cho phép gửi chữ để dịch</strong>
            <small>
              {{
                translationSettings.consent
                  ? 'Đang bật — chỉ gửi khi bạn bấm “Dịch”.'
                  : 'Đang tắt — bấm “Dịch” sẽ không gửi chữ ra ngoài.'
              }}
            </small>
          </div>
          <button
            class="settings-toggle"
            type="button"
            role="switch"
            :aria-checked="translationSettings.consent"
            :class="{ 'is-on': translationSettings.consent }"
            aria-label="Cho phép gửi chữ để dịch"
            @click="toggleTranslationConsent"
          >
            <span class="settings-toggle-knob" aria-hidden="true"></span>
            <span class="settings-toggle-text" aria-hidden="true">
              {{ translationSettings.consent ? 'Bật' : 'Tắt' }}
            </span>
          </button>
        </div>

        <div class="settings-cache-row">
          <p class="settings-cache-text">
            Cache dịch trên máy: <strong>{{ translationCacheCount }} phần</strong>.
          </p>
          <button
            class="text-button settings-clear-cache"
            type="button"
            :disabled="clearingTranslationCache"
            @click="askClearTranslationCache"
          >
            {{ clearingTranslationCache ? 'Đang xóa…' : 'Xóa cache dịch' }}
          </button>
        </div>
      </section>

      <section class="test-books" aria-labelledby="test-books-title">
        <div class="test-books-heading">
          <p class="kicker">Tệp thử có sẵn</p>
          <h2 id="test-books-title">Tải về Files rồi thêm vào thư viện</h2>
        </div>

        <ul class="test-book-list">
          <li v-for="book in testBooks" :key="book.href">
            <a class="test-book-link" :href="book.href" :download="book.href.split('/').pop()">
              <span class="test-book-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" focusable="false">
                  <path
                    d="M12 6.5C9.8 5 6.8 4.5 4 5v12.5c2.8-.5 5.8 0 8 1.5 2.2-1.5 5.2-2 8-1.5V5c-2.8-.5-5.8 0-8 1.5Z"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linejoin="round"
                  />
                  <path
                    d="M12 6.5V19"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                  />
                </svg>
              </span>
              <span class="test-book-text">
                <strong>{{ book.title }}</strong>
                <small>{{ book.description }}</small>
              </span>
              <span class="test-book-action">Tải .epub</span>
            </a>
          </li>
        </ul>

        <p class="test-books-note">
          Hai tệp này do dự án tự tạo, hoàn toàn vô hại. Bấm “Thêm sách” để lưu vào thư viện,
          hoặc “Đọc thử không lưu” để đọc tạm.
        </p>
      </section>

      <TranslateTrial />

      <p class="privacy-note">
        <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <rect
            x="3.2"
            y="7"
            width="9.6"
            height="6.8"
            rx="2"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
          />
          <path
            d="M5.4 7V5.4a2.6 2.6 0 0 1 5.2 0V7"
            fill="none"
            stroke="currentColor"
            stroke-width="1.4"
            stroke-linecap="round"
          />
        </svg>
        Sách của bạn chỉ nằm trên thiết bị này, không được tải lên máy chủ.
      </p>
    </main>

    <div
      v-if="pendingDelete"
      class="confirm-backdrop"
      role="presentation"
      @click.self="cancelDelete"
    >
      <div
        class="confirm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
      >
        <h2 id="confirm-title" class="confirm-title">Xóa sách này?</h2>
        <p class="confirm-text">
          “{{ pendingDelete.title }}” sẽ bị xóa khỏi thư viện. Vị trí đọc, đánh dấu và ghi chú
          của sách cũng bị xóa.
        </p>
        <div class="confirm-actions">
          <button
            class="confirm-cancel"
            type="button"
            :disabled="deleting"
            @click="cancelDelete"
          >
            Hủy
          </button>
          <button
            class="confirm-delete"
            type="button"
            :disabled="deleting"
            @click="confirmDelete"
          >
            {{ deleting ? 'Đang xóa…' : 'Xóa sách' }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="pendingClearCache"
      class="confirm-backdrop"
      role="presentation"
      @click.self="cancelClearTranslationCache"
    >
      <div
        class="confirm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="clear-cache-title"
      >
        <h2 id="clear-cache-title" class="confirm-title">Xóa cache dịch?</h2>
        <p class="confirm-text">
          Toàn bộ bản dịch đã lưu trên máy ({{ translationCacheCount }} phần) sẽ bị xóa. Sách,
          vị trí đọc, đánh dấu và ghi chú không bị ảnh hưởng.
        </p>
        <div class="confirm-actions">
          <button
            class="confirm-cancel"
            type="button"
            :disabled="clearingTranslationCache"
            @click="cancelClearTranslationCache"
          >
            Hủy
          </button>
          <button
            class="confirm-delete"
            type="button"
            :disabled="clearingTranslationCache"
            @click="confirmClearTranslationCache"
          >
            {{ clearingTranslationCache ? 'Đang xóa…' : 'Xóa cache' }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="backupPreview"
      class="confirm-backdrop backup-backdrop"
      role="presentation"
      @click.self="cancelBackupPreview"
    >
      <div
        class="confirm-card backup-preview-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="backup-preview-title"
      >
        <h2 id="backup-preview-title" class="confirm-title">Nhập bản sao lưu?</h2>
        <p class="backup-file-name">{{ backupPreview.fileName }}</p>
        <div class="backup-preview-body">
          <ul class="backup-summary">
            <li>
              <span>Sách khớp trong thư viện</span>
              <strong>{{ backupPreview.plan.summary.matchedBookCount }}</strong>
            </li>
            <li>
              <span>Thêm mới</span>
              <strong>{{ backupPreview.plan.summary.added }}</strong>
            </li>
            <li>
              <span>Cập nhật (bản mới hơn)</span>
              <strong>{{ backupPreview.plan.summary.updated }}</strong>
            </li>
            <li>
              <span>Bỏ qua (đã có bản mới hơn hoặc bằng)</span>
              <strong>{{ backupPreview.plan.summary.skipped }}</strong>
            </li>
            <li v-if="backupPreview.plan.summary.invalidAnnotations > 0">
              <span>Bản ghi lỗi bị bỏ qua</span>
              <strong>{{ backupPreview.plan.summary.invalidAnnotations }}</strong>
            </li>
            <li v-if="backupPreview.plan.summary.invalidBooks > 0">
              <span>Sách lỗi trong tệp bị bỏ qua</span>
              <strong>{{ backupPreview.plan.summary.invalidBooks }}</strong>
            </li>
          </ul>

          <div v-if="previewMissingBooks.length" class="backup-missing">
            <p class="backup-missing-title">
              Sách chưa có trên máy này ({{ previewMissingBooks.length }}) — sẽ không nhập:
            </p>
            <ul>
              <li
                v-for="(item, index) in previewMissingBooks.slice(0, 20)"
                :key="item.fingerprint + '-' + index"
              >
                <strong>{{ item.title }}</strong>
                <small v-if="item.fileName"> ({{ item.fileName }})</small>
                <small> — {{ item.annotationCount }} đánh dấu/ghi chú</small>
              </li>
            </ul>
            <p v-if="previewMissingBooks.length > 20" class="backup-more">
              … và {{ previewMissingBooks.length - 20 }} sách khác.
            </p>
            <p class="backup-hint">
              Thêm đúng tệp EPUB còn thiếu vào thư viện rồi chọn nhập lại tệp JSON này.
            </p>
          </div>

          <p v-if="!backupHasChanges" class="backup-hint">
            Không có bản ghi mới hay mới hơn để nhập.
          </p>
          <p v-else class="backup-hint">
            Nhập là bổ sung/cập nhật: không xóa đánh dấu đang có và không đổi vị trí đọc hay bản
            dịch. Chỉ ghi sau khi bấm “Nhập vào thư viện”.
          </p>
        </div>
        <div class="confirm-actions">
          <button
            class="confirm-cancel"
            type="button"
            :disabled="applyingBackup"
            @click="cancelBackupPreview"
          >
            Hủy
          </button>
          <button
            class="confirm-import"
            type="button"
            :disabled="applyingBackup || !backupHasChanges"
            @click="confirmBackupImport"
          >
            {{ applyingBackup ? 'Đang nhập…' : 'Nhập vào thư viện' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
