<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import { flushBeforeUpdate } from '../services/update.js'

// Thông báo cập nhật phiên bản (hỏi trước) và trạng thái mạng (Bước 11).
const needRefresh = ref(false)
const offlineReady = ref(false)
const isOffline = ref(typeof navigator !== 'undefined' && navigator.onLine === false)
const updating = ref(false)
const updateError = ref('')

let updateSW = null
let offlineReadyTimer = null

const showOfflineReady = computed(() => offlineReady.value && !needRefresh.value)

function applyUpdate() {
  if (updating.value || !updateSW) return
  updating.value = true
  updateError.value = ''
  // Lưu vị trí/ghi chú đang chờ trước rồi mới tải lại.
  flushBeforeUpdate().finally(() => {
    try {
      updateSW(true)
    } catch (error) {
      console.warn('Không tải lại được trang:', error)
      updating.value = false
      updateError.value = 'Không tải lại được trang. Hãy đóng rồi mở lại app để cập nhật.'
    }
  })
}

function deferUpdate() {
  if (updating.value) return
  needRefresh.value = false
}

function handleOnline() {
  isOffline.value = false
}

function handleOffline() {
  isOffline.value = true
  offlineReady.value = false
}

onMounted(() => {
  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

  try {
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        needRefresh.value = true
      },
      onOfflineReady() {
        offlineReady.value = true
        window.clearTimeout(offlineReadyTimer)
        offlineReadyTimer = window.setTimeout(() => {
          offlineReady.value = false
        }, 8000)
      },
      onRegisterError(error) {
        console.warn('Không đăng ký được chế độ offline:', error)
      },
    })
  } catch (error) {
    console.warn('Không đăng ký được chế độ offline:', error)
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('online', handleOnline)
  window.removeEventListener('offline', handleOffline)
  window.clearTimeout(offlineReadyTimer)
})
</script>

<template>
  <div class="update-layer">
    <div v-if="needRefresh" class="update-banner" role="alertdialog" aria-live="polite">
      <p class="update-banner-text">
        <strong>Có phiên bản mới của Tủ Sách.</strong>
        <span v-if="updateError" class="update-banner-error">{{ updateError }}</span>
        <span v-else>Cập nhật xong sẽ quay lại trang đang đọc, dữ liệu vẫn còn nguyên.</span>
      </p>
      <div class="update-banner-actions">
        <button class="update-btn update-btn-primary" type="button" :disabled="updating" @click="applyUpdate">
          {{ updating ? 'Đang cập nhật…' : 'Cập nhật ngay' }}
        </button>
        <button class="update-btn" type="button" :disabled="updating" @click="deferUpdate">Để sau</button>
      </div>
    </div>
    <div v-else-if="showOfflineReady" class="update-banner update-banner-soft" role="status" aria-live="polite">
      <p class="update-banner-text">Đã sẵn sàng đọc offline. Lần sau không cần mạng vẫn mở được sách đã lưu.</p>
    </div>
    <div v-if="isOffline" class="offline-banner" role="status" aria-live="polite">
      Đang offline — vẫn đọc được sách đã lưu. Dịch phần chưa lưu sẽ cần mạng.
    </div>
  </div>
</template>
