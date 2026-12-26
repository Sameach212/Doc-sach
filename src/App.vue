<script setup>
import { shallowRef } from 'vue'
import LibraryView from './views/LibraryView.vue'
import ReaderView from './views/ReaderView.vue'

// Chỉ giữ tệp đang đọc tạm trong bộ nhớ. Bước 2 chưa lưu sách vào IndexedDB.
const openedFile = shallowRef(null)

function openBook(file) {
  openedFile.value = file
}

function closeReader() {
  openedFile.value = null
}
</script>

<template>
  <ReaderView v-if="openedFile" :file="openedFile" @close="closeReader" />
  <LibraryView v-else @open-book="openBook" />
</template>
