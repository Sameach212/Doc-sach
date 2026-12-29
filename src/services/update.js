// Ghi dữ liệu đang chờ (vị trí đọc, ghi chú...) trước khi tải lại để cập nhật phiên bản (Bước 11).
const flushHandlers = new Set()

export function registerFlushHandler(handler) {
  if (typeof handler !== 'function') return () => {}
  flushHandlers.add(handler)
  return () => flushHandlers.delete(handler)
}

export async function flushBeforeUpdate() {
  const tasks = []
  for (const handler of flushHandlers) {
    try {
      tasks.push(Promise.resolve(handler()))
    } catch (error) {
      console.warn('Không hoàn tất được thao tác trước khi cập nhật:', error)
    }
  }
  await Promise.allSettled(tasks)
}
