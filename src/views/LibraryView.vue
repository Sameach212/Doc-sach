<script setup>
import { onBeforeUnmount, ref } from 'vue'
import TranslateTrial from '../components/TranslateTrial.vue'

const emit = defineEmits(['open-book'])

const fileInput = ref(null)
const showNotice = ref(false)
let noticeTimer

const baseUrl = import.meta.env.BASE_URL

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

function openFilePicker() {
  fileInput.value?.click()
}

function handleFileChange(event) {
  const file = event.target.files?.[0]
  // Xóa lựa chọn cũ để lần sau chọn lại đúng tệp đó vẫn nhận sự kiện change.
  event.target.value = ''
  if (file) emit('open-book', file)
}

function handleAddBook() {
  showNotice.value = true
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    showNotice.value = false
  }, 5000)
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
        <span class="preview-pill">Bước 3</span>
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

        <p class="kicker">Đọc EPUB ngay trên máy này</p>
        <h2 id="empty-title">Đọc thử một cuốn sách</h2>
        <p class="empty-copy">
          Chọn một tệp EPUB trong ứng dụng Files để mở toàn màn hình, lật trang và thử chọn chữ.
          Ở Bước 2, sách chỉ được đọc tạm, chưa lưu vào thư viện và không gửi đi đâu cả.
        </p>

        <input
          ref="fileInput"
          class="visually-hidden"
          type="file"
          accept=".epub,application/epub+zip"
          tabindex="-1"
          aria-hidden="true"
          @change="handleFileChange"
        />

        <div class="library-actions">
          <button class="primary-button" type="button" @click="openFilePicker">
            <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
              <path
                d="M10 4v12M4 10h12"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
            Đọc thử EPUB
          </button>
          <button class="text-button" type="button" @click="handleAddBook">
            Thêm sách vào thư viện
          </button>
        </div>

        <Transition name="notice">
          <p v-if="showNotice" class="notice" role="status">
            Thư viện thật và nút “Thêm sách” sẽ hoạt động ở Bước 4. Hiện tại bạn hãy dùng “Đọc
            thử EPUB”.
          </p>
        </Transition>
      </section>

      <section class="test-books" aria-labelledby="test-books-title">
        <div class="test-books-heading">
          <p class="kicker">Tệp thử có sẵn</p>
          <h2 id="test-books-title">Tải về Files rồi chọn để đọc thử</h2>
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
          Hai tệp này do dự án tự tạo, hoàn toàn vô hại. Sau khi tải về, bấm “Đọc thử EPUB” và
          chọn tệp trong Files.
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
  </div>
</template>
