<script setup>
import { shallowRef } from 'vue'
import LibraryView from './views/LibraryView.vue'
import ReaderView from './views/ReaderView.vue'
import UpdateBanner from './components/UpdateBanner.vue'

// Chỉ giữ một sách đang mở. Với sách đã lưu, ReaderView tự tải Blob từ Dexie;
// với "Đọc thử không lưu", tệp chỉ nằm trong bộ nhớ.
const openedBook = shallowRef(null)

function openTrialBook(file) {
  if (!file) return
  openedBook.value = { kind: 'trial', file, fileName: file.name || '' }
}

function openSavedBook(book) {
  if (!book?.id) return
  openedBook.value = {
    kind: 'saved',
    id: book.id,
    title: book.title || '',
    author: book.author || '',
    fileName: book.fileName || '',
  }
}

function closeReader() {
  openedBook.value = null
}
</script>

<template>
  <UpdateBanner />
  <ReaderView v-if="openedBook" :book="openedBook" @close="closeReader" />
  <LibraryView v-else @open-trial-book="openTrialBook" @open-saved-book="openSavedBook" />
</template>
