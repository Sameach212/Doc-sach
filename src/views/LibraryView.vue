<script setup>
import { onBeforeUnmount, ref } from 'vue'

const showNotice = ref(false)
let noticeTimer

function handleAddBook() {
  showNotice.value = true
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    showNotice.value = false
  }, 4500)
}

onBeforeUnmount(() => {
  window.clearTimeout(noticeTimer)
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
        <span class="preview-pill">Bản xem trước</span>
      </div>
    </header>

    <main class="library">
      <section class="empty-card" aria-labelledby="empty-title">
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

        <p class="kicker">Thư viện đang trống</p>
        <h2 id="empty-title">Mang cuốn sách đầu tiên của bạn vào đây</h2>
        <p class="empty-copy">
          Sách EPUB bạn thêm sẽ nằm gọn trên chiếc iPhone này. Phiên bản hiện tại mới là khung
          giao diện; tính năng thêm sách sẽ được bật ở bước sau.
        </p>

        <button class="primary-button" type="button" @click="handleAddBook">
          <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path
              d="M10 4v12M4 10h12"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            />
          </svg>
          Thêm sách
        </button>

        <Transition name="notice">
          <p v-if="showNotice" class="notice" role="status">
            Tính năng thêm sách sẽ được bật ở Bước 4.
          </p>
        </Transition>
      </section>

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
        Sách của bạn sẽ chỉ nằm trên thiết bị này.
      </p>
    </main>
  </div>
</template>
