// So sánh hai CFI range để biết có giao nhau không (Bước 7 sửa lỗi chồng màu).

function getCfiConstructor() {
  if (typeof window === 'undefined') return null
  const CFI = window?.ePub?.CFI
  return typeof CFI === 'function' ? CFI : null
}

// Chuyển một CFI range thành hai điểm đầu/cuối. Trả về null nếu không đọc được.
export function parseCfiRange(cfiRange) {
  const CFI = getCfiConstructor()
  if (!CFI || typeof cfiRange !== 'string' || !cfiRange) return null
  try {
    const cfi = new CFI(cfiRange)
    if (!cfi || typeof cfi.spinePos !== 'number') return null
    if (!cfi.range) {
      return { spinePos: cfi.spinePos, start: cfi, end: cfi }
    }
    const startCfi = new CFI(cfi.toString())
    startCfi.collapse(true)
    const endCfi = new CFI(cfi.toString())
    endCfi.collapse(false)
    return { spinePos: cfi.spinePos, start: startCfi, end: endCfi }
  } catch {
    return null
  }
}

// Hai range giao nhau khi cùng chương và không có range nào nằm hoàn toàn trước range kia.
export function cfiRangesOverlap(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  if (a === b) return true
  const CFI = getCfiConstructor()
  if (!CFI) return false
  const pa = parseCfiRange(a)
  const pb = parseCfiRange(b)
  if (!pa || !pb) return false
  if (pa.spinePos !== pb.spinePos) return false
  const compare = CFI.prototype.compare
  // endA > startB  và  endB > startA  thì giao nhau.
  const endAGreaterStartB = compare(pa.end, pb.start) > 0
  const endBGreaterStartA = compare(pb.end, pa.start) > 0
  return endAGreaterStartB && endBGreaterStartA
}