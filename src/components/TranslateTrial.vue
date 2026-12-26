<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { getProvider } from '../services/translation/providers.js'
import { translateWithProvider } from '../services/translation/index.js'
import { TRANSLATION_SEND_LIMIT_BYTES, utf8ByteLength } from '../utils/sentence.js'

// Ô thử tạm cho Bước 3: chỉ gửi chữ khi người dùng bấm nút, chưa lưu cache.
const inputText = ref('')
const direction = ref('en-vi')
const formNotice = ref('')
const runs = ref([])
const runningId = ref(null)

let runSeq = 0
let activeController = null

const directionOptions = [
  { value: 'en-vi', label: 'Anh → Việt', sourceLang: 'en', targetLang: 'vi' },
  { value: 'vi-en', label: 'Việt → Anh', sourceLang: 'vi', targetLang: 'en' },
]

const activeDirection = computed(
  () => directionOptions.find((option) => option.value === direction.value) || directionOptions[0],
)
const trimmedInput = computed(() => inputText.value.trim())
const inputChars = computed(() => trimmedInput.value.length)
const inputBytes = computed(() => utf8ByteLength(trimmedInput.value))
const isRunning = computed(() => runningId.value !== null)

function formatDuration(ms) {
  const value = Number(ms) || 0
  if (value < 1000) return `${value} ms`
  return `${(value / 1000).toFixed(2).replace('.', ',')} giây`
}

function statusLabel(run) {
  if (run.status === 'running') return run.progressText || 'Đang dịch…'
  if (run.status === 'done') return `Xong • ${formatDuration(run.durationMs)}`
  if (run.result?.error?.code === 'CANCELLED') {
    return `Đã hủy • ${formatDuration(run.durationMs)}`
  }
  return `Lỗi • ${formatDuration(run.durationMs)}`
}

function chunkNote(run) {
  const result = run.result
  if (!result || !result.totalCount) return ''
  const parts = []
  if (result.totalCount > 1) {
    parts.push(
      `Đã chia theo câu thành ${result.totalCount} phần, mỗi phần dưới ${TRANSLATION_SEND_LIMIT_BYTES} byte ` +
        `(phần lớn nhất ${result.maxChunkBytes} byte), gửi lần lượt.`,
    )
  } else {
    parts.push(
      `Gửi 1 phần, ${result.maxChunkBytes} byte (dưới ${TRANSLATION_SEND_LIMIT_BYTES} byte).`,
    )
  }
  if (result.error && result.completedCount > 0 && result.missingCount > 0) {
    parts.push(
      `Đã dịch xong ${result.completedCount}/${result.totalCount} phần; còn thiếu ${result.missingCount} phần.`,
    )
  }
  return parts.join(' ')
}

async function runProvider(providerId) {
  const text = trimmedInput.value
  if (!text) {
    formNotice.value = 'Hãy nhập hoặc dán đoạn chữ cần dịch.'
    return
  }
  if (isRunning.value) return
  const provider = getProvider(providerId)
  if (!provider) return
  formNotice.value = ''

  const directionInfo = activeDirection.value
  const id = (runSeq += 1)
  runs.value.unshift({
    id,
    providerId: provider.id,
    providerLabel: provider.label,
    directionLabel: directionInfo.label,
    status: 'running',
    progressText: 'Đang chuẩn bị…',
    durationMs: 0,
    result: null,
  })
  runningId.value = id
  const controller = new AbortController()
  activeController = controller

  const updateRun = (patch) => {
    const run = runs.value.find((item) => item.id === id)
    if (run) Object.assign(run, patch)
  }

  try {
    const result = await translateWithProvider({
      text,
      sourceLang: directionInfo.sourceLang,
      targetLang: directionInfo.targetLang,
      providerId: provider.id,
      signal: controller.signal,
      onProgress({ done, total }) {
        updateRun({
          progressText:
            total > 1 ? `Đang dịch phần ${Math.min(done + 1, total)}/${total}…` : 'Đang dịch…',
        })
      },
    })
    updateRun({
      status: result.error ? 'error' : 'done',
      progressText: '',
      durationMs: result.durationMs,
      result,
    })
  } catch (error) {
    updateRun({
      status: 'error',
      progressText: '',
      result: {
        totalCount: 0,
        completedCount: 0,
        missingCount: 0,
        maxChunkBytes: 0,
        translatedText: '',
        error: {
          code: error?.code || 'UNKNOWN',
          label: error?.label || 'Lỗi',
          message: error?.message || 'Không chạy được nguồn dịch này.',
          detail: error?.detail || '',
        },
      },
    })
  } finally {
    if (runningId.value === id) {
      runningId.value = null
      activeController = null
    }
  }
}

function cancelRun() {
  activeController?.abort()
}

onBeforeUnmount(() => {
  activeController?.abort()
  activeController = null
})
</script>

<template>
  <section class="translate-trial" aria-labelledby="translate-trial-title">
    <div class="translate-card">
      <div class="translate-heading">
        <p class="kicker">Dịch thử — Bước 3</p>
        <h2 id="translate-trial-title">Gọi thử Google và MyMemory</h2>
      </div>

      <p class="translate-consent">
        Đây là ô thử tạm trước khi làm giao diện dịch ở Bước 10. Chỉ khi bạn bấm nút, đoạn chữ
        trong ô mới được gửi tới dịch vụ đã chọn: Google Translate (điểm truy cập công khai không
        chính thức) hoặc MyMemory.
      </p>

      <label class="translate-label" for="translate-trial-input">Đoạn chữ cần dịch</label>
      <textarea
        id="translate-trial-input"
        v-model="inputText"
        class="translate-input"
        rows="5"
        spellcheck="false"
        placeholder="Nhập hoặc dán một câu, một đoạn tiếng Anh hoặc tiếng Việt…"
      ></textarea>
      <p class="translate-meta">
        {{ inputChars }} ký tự • {{ inputBytes }} byte UTF-8
        <template v-if="inputBytes >= TRANSLATION_SEND_LIMIT_BYTES">
          • Đoạn dài sẽ được chia theo câu, mỗi lần gửi dưới {{ TRANSLATION_SEND_LIMIT_BYTES }} byte.
        </template>
      </p>

      <p class="translate-label">Chiều dịch</p>
      <div class="translate-directions" role="group" aria-label="Chiều dịch">
        <button
          v-for="option in directionOptions"
          :key="option.value"
          class="translate-direction"
          :class="{ 'is-active': direction === option.value }"
          type="button"
          :aria-pressed="direction === option.value"
          :disabled="isRunning"
          @click="direction = option.value"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="translate-buttons">
        <button
          class="translate-button"
          type="button"
          :disabled="isRunning"
          @click="runProvider('google')"
        >
          Thử Google
        </button>
        <button
          class="translate-button"
          type="button"
          :disabled="isRunning"
          @click="runProvider('mymemory')"
        >
          Thử MyMemory
        </button>
      </div>

      <button v-if="isRunning" class="translate-cancel" type="button" @click="cancelRun">
        Hủy yêu cầu
      </button>

      <p v-if="formNotice" class="translate-notice" role="status">{{ formNotice }}</p>

      <div v-if="runs.length" class="translate-runs" aria-live="polite">
        <article
          v-for="run in runs"
          :key="run.id"
          class="translate-run"
          :class="`is-${run.status}`"
        >
          <header class="translate-run-head">
            <div>
              <p class="translate-run-source">Nguồn: {{ run.providerLabel }}</p>
              <p class="translate-run-meta">
                {{ run.directionLabel }}
                <template v-if="run.result && run.result.totalCount">
                  • {{ run.result.totalCount }} phần • lớn nhất {{ run.result.maxChunkBytes }} byte
                </template>
              </p>
            </div>
            <span class="translate-run-status">{{ statusLabel(run) }}</span>
          </header>

          <p v-if="run.status === 'running'" class="translate-run-note">{{ run.progressText }}</p>

          <template v-else>
            <p v-if="run.result?.translatedText" class="translate-run-output">
              {{ run.result.translatedText }}
            </p>

            <div v-if="run.result?.error" class="translate-run-error" role="alert">
              <strong>Lỗi: {{ run.result.error.label }}</strong>
              <span>{{ run.result.error.message }}</span>
              <small v-if="run.result.error.detail">Dịch vụ trả lời: {{ run.result.error.detail }}</small>
            </div>

            <p v-if="chunkNote(run)" class="translate-run-note">{{ chunkNote(run) }}</p>
          </template>
        </article>
      </div>
    </div>
  </section>
</template>
