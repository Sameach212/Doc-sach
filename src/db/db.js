import Dexie from 'dexie'

// Một cơ sở dữ liệu dùng chung cho cả app (mục 4.1 trong PLAN.md).
// `blob` là Blob gốc của tệp EPUB, không chuyển base64.
export const db = new Dexie('tu-sach')

db.version(1).stores({
  books: 'id, &fingerprint, addedAt, lastOpenedAt',
  progress: 'bookId',
  annotations: 'id, bookId',
  translations: 'key, createdAt',
})

export default db
