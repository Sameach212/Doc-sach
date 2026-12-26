/**
 * Tính SHA-256 của toàn bộ byte, trả chuỗi hex chữ thường.
 * Dùng Web Crypto (`crypto.subtle`), chỉ có trong ngữ cảnh bảo mật (https, localhost).
 *
 * @param {ArrayBuffer} buffer
 * @returns {Promise<string>}
 */
export async function sha256Hex(buffer) {
  if (!(buffer instanceof ArrayBuffer)) {
    throw new TypeError('sha256Hex cần ArrayBuffer')
  }
  const subtle = globalThis.crypto?.subtle
  if (!subtle?.digest) {
    throw new Error('Trình duyệt không hỗ trợ SHA-256')
  }

  const digest = await subtle.digest('SHA-256', buffer)
  const bytes = new Uint8Array(digest)
  let hex = ''
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}
