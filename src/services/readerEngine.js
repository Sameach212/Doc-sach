// Cầu nối giữa Vue và epub.js.
// - Giữ book/rendition ngoài hệ thống phản ứng của Vue.
// - Không gọi mạng, không bật allowScriptedContent.
// - Mỗi chương: kiểm tra sandbox, dọn DOM trong bộ nhớ, rồi gắn sự kiện chọn chữ.
// - Bước 5: mở sách tại CFI đã lưu (nếu có) trước khi hiển thị.

import { sanitizeChapterDocument } from '../utils/sanitizeChapter.js'
import { isRangeInsideVisiblePage, normalizeQuote } from '../utils/selection.js'

const ALLOWED_SANDBOX = 'allow-same-origin'
const OPEN_TIMEOUT_MS = 20000
const DISPLAY_TIMEOUT_MS = 20000
const SELECTION_DEBOUNCE_MS = 300
const GESTURE_SETTLE_MS = 80
// Safari trên iOS có thể không chạy event listener bên trong iframe sandbox
// thiếu allow-scripts. Trang cha kiểm tra vùng chọn định kỳ để bù lại.
const SELECTION_POLL_MS = 300
const CFI_PATTERN = /^epubcfi\(.+\)$/

// Giao diện đọc (Bước 6): màu nền và màu chữ đi vào nội dung sách qua cơ chế
// theme của epub.js, nên chương mới lật tới cũng đúng màu.
const READER_THEMES = {
  light: {
    html: { 'background-color': '#fffdf8 !important' },
    body: { 'background-color': '#fffdf8 !important', color: '#1f2a24 !important' },
    a: { color: '#1f4d3a !important' },
  },
  dark: {
    html: { 'background-color': '#1b1e1c !important' },
    body: { 'background-color': '#1b1e1c !important', color: '#ded8cb !important' },
    a: { color: '#9fd0b8 !important' },
  },
}

const FONT_SIZE_MIN = 80
const FONT_SIZE_MAX = 200

function normalizeThemeName(name) {
  return name === 'dark' ? 'dark' : 'light'
}

function fontSizeValue(percent) {
  const value = Number(percent)
  if (!Number.isFinite(value)) return '100%'
  return `${Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(value)))}%`
}

// Chỉ nhận chuỗi có dạng CFI cơ bản; CFI sai định dạng thì bỏ qua, mở từ đầu sách.
function isPlausibleCfi(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 1000 &&
    CFI_PATTERN.test(value)
  )
}

function createReaderError(code, cause) {
  const error = new Error(code)
  error.code = code
  if (cause) error.cause = cause
  return error
}

function cleanMetadataValue(value) {
  if (Array.isArray(value)) return cleanMetadataValue(value[0])
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Tạo bộ đọc. Hàm này chạy đồng bộ để Vue luôn có đối tượng để hủy dù đang mở dở.
 *
 * @param {object} options
 * @param {HTMLElement} options.container Phần tử khung đọc
 * @param {(snapshot: object) => void} [options.onSelection] Nhận bản chụp vùng chọn hợp lệ
 * @param {() => void} [options.onCrossPageSelection] Báo vùng chọn vắt qua hai trang
 * @param {(location: object) => void} [options.onRelocated] Báo số trang hiện tại
 */
export function createReaderEngine({ container, callbacks = {} } = {}) {
  const { onSelection, onCrossPageSelection, onRelocated, onHighlightClick } = callbacks

  /** @type {Map<Document, { frame: HTMLIFrameElement | null, cleanup: () => void }>} */
  const bindings = new Map()
  const security = {
    chaptersSanitized: 0,
    removedElements: 0,
    removedHandlers: 0,
    removedUrls: 0,
    iframesChecked: 0,
    sandboxViolations: 0,
  }

  let book = null
  let rendition = null
  let opening = false
  let ready = false
  let destroyed = false
  let currentCfi = ''
  let currentTheme = 'light'

  // Đánh dấu (Bước 7): danh sách annotation đang hiển thị và các CFI đã vẽ.
  let loadedAnnotations = []
  const drawnHighlights = new Set()

  let pollTimer = null

  let resizeObserver = null
  let resizeFallbackBound = false
  let resizeTimer = null
  let lastWidth = 0
  let lastHeight = 0

  function stopObservingContainerSize() {
    if (resizeTimer !== null) {
      window.clearTimeout(resizeTimer)
      resizeTimer = null
    }
    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }
    if (resizeFallbackBound) {
      window.removeEventListener('resize', scheduleContainerResize)
      resizeFallbackBound = false
    }
    lastWidth = 0
    lastHeight = 0
  }

  function applyContainerSize() {
    resizeTimer = null
    if (destroyed || !rendition || !container) return

    const width = Math.floor(container.clientWidth)
    const height = Math.floor(container.clientHeight)
    if (width <= 0 || height <= 0) return
    if (width === lastWidth && height === lastHeight) return

    lastWidth = width
    lastHeight = height
    try {
      // Truyền số pixel rõ ràng: epub.js 0.3.93 tính sai kích thước khi để tự động
      // (lấy theo cửa sổ thay vì khung đọc) và sẽ làm chữ tràn ngang.
      rendition.resize(width, height)
      scheduleLocationRefresh()
      // Xoay máy/đổi kích thước làm chữ xếp lại: vẽ lại highlight từ CFI.
      window.requestAnimationFrame(() => {
        if (destroyed) return
        window.requestAnimationFrame(() => {
          if (destroyed) return
          refreshHighlights()
        })
      })
    } catch (error) {
      console.warn('Không đổi được kích thước khung đọc:', error)
    }
  }

  // epub.js 0.3.93 báo vị trí quá sớm sau khi đổi chương hoặc đổi kích thước:
  // lúc đó iframe mới chưa được nới đủ chiều ngang nên vị trí trả về rỗng.
  // Báo lại sau vài khung hình để số trang và nút Trang trước/sau luôn đúng.
  // Nếu `goToLastPage` được bật (vừa lùi sang chương trước), cuộn tới trang cuối
  // của chương đó trước khi báo vị trí, vì epub.js cũng cuộn quá sớm nên bị kẹt ở trang 1.
  function scheduleLocationRefresh(goToLastPage = false) {
    window.requestAnimationFrame(() => {
      if (destroyed || !rendition) return
      window.requestAnimationFrame(() => {
        if (destroyed || !rendition) return
        if (goToLastPage) {
          try {
            const container = rendition.manager?.container
            if (container) {
              const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth)
              if (maxLeft > 0) container.scrollLeft = maxLeft
            }
          } catch (error) {
            console.warn('Không chuyển được tới trang cuối chương trước:', error)
          }
        }
        try {
          rendition.reportLocation()
        } catch (error) {
          console.warn('Không cập nhật được vị trí đọc:', error)
        }
      })
    })
  }

  function scheduleContainerResize() {
    if (destroyed) return
    if (resizeTimer !== null) window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(applyContainerSize, 120)
  }

  function observeContainerSize() {
    if (!container) return
    lastWidth = Math.floor(container.clientWidth) || 0
    lastHeight = Math.floor(container.clientHeight) || 0

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(scheduleContainerResize)
      resizeObserver.observe(container)
    } else {
      // Dự phòng cho trình duyệt cũ chưa có ResizeObserver.
      resizeFallbackBound = true
      window.addEventListener('resize', scheduleContainerResize)
    }
  }

  function getViews() {
    try {
      const views = rendition?.views?.()
      if (!views) return []
      if (typeof views.all === 'function') return Array.from(views.all())
      return Array.isArray(views) ? Array.from(views) : []
    } catch {
      return []
    }
  }

  function findViewForContents(contents) {
    if (!contents) return null
    const views = getViews()
    return (
      views.find(
        (view) =>
          view &&
          (view.contents === contents ||
            (view.contents?.document && view.contents.document === contents.document)),
      ) || null
    )
  }

  function cleanupAllBindings() {
    for (const entry of Array.from(bindings.values())) {
      try {
        entry.cleanup()
      } catch {
        // Bỏ qua lỗi khi iframe đã bị gỡ khỏi DOM.
      }
    }
    bindings.clear()
  }

  function pruneDetachedBindings() {
    for (const [doc, entry] of Array.from(bindings.entries())) {
      let connected = false
      try {
        connected = Boolean(entry.frame && entry.frame.isConnected)
      } catch {
        connected = false
      }
      if (!connected) {
        try {
          entry.cleanup()
        } catch {
          // Bỏ qua.
        }
        bindings.delete(doc)
      }
    }
  }

  function bindSelection(contents, view) {
    const doc = contents?.document
    const win = doc?.defaultView
    const frame = win?.frameElement || null
    if (!doc || !win) return

    const existing = bindings.get(doc)
    if (existing) existing.cleanup()

    let timer = null
    let lastAcceptedKey = ''
    let crossPageNotified = false
    let cleaned = false

    // Lấy cửa sổ của iframe từ trang cha. Nếu không truy cập được thì dùng lại win.
    function getSelectionWindow() {
      try {
        if (frame && frame.contentWindow) return frame.contentWindow
      } catch {
        // Bỏ qua, thử bằng win bên dưới.
      }
      return win
    }

    function readActiveRange() {
      try {
        const targetWindow = getSelectionWindow()
        const selection = targetWindow.getSelection()
        if (!selection || selection.rangeCount === 0) return { ok: true, current: null }
        const range = selection.getRangeAt(0)
        if (!range || range.collapsed) return { ok: true, current: null }
        return { ok: true, current: { selection, range } }
      } catch {
        return { ok: false, current: null }
      }
    }

    function evaluateSelection(source = 'event') {
      timer = null
      if (cleaned || destroyed) return { state: 'none', source }

      const read = readActiveRange()
      if (!read.ok) return { state: 'unreadable', source }
      const current = read.current
      if (!current) {
        // Người dùng đã bỏ chọn (ví dụ vừa chạm ra ngoài iframe). Không báo về Vue:
        // bản chụp trước đó vẫn phải còn để nút thao tác dùng tiếp.
        lastAcceptedKey = ''
        crossPageNotified = false
        return { state: 'none', source }
      }

      const quote = normalizeQuote(current.selection.toString())
      if (!quote) return { state: 'none', source }

      let cfiRange = ''
      try {
        cfiRange = contents.cfiFromRange(current.range)
      } catch {
        return { state: 'unreadable', source }
      }
      if (typeof cfiRange !== 'string' || !cfiRange) return { state: 'unreadable', source }

      if (!isRangeInsideVisiblePage(contents, current.range, rendition?.manager)) {
        lastAcceptedKey = ''
        if (!crossPageNotified) {
          crossPageNotified = true
          try {
            onCrossPageSelection?.()
          } catch (error) {
            console.error('Không xử lý được thông báo chọn xuyên trang:', error)
          }
        }
        return { state: 'cross-page', quote, source }
      }

      crossPageNotified = false
      const key = `${cfiRange}\u0000${quote}`
      if (key !== lastAcceptedKey) {
        lastAcceptedKey = key

        const snapshot = {
          quote,
          cfiRange,
          spineHref: view?.section?.href || '',
          sectionIndex: view?.section?.index ?? contents.sectionIndex ?? 0,
          createdAt: Date.now(),
        }

        try {
          onSelection?.(snapshot)
        } catch (error) {
          console.error('Không xử lý được vùng chọn:', error)
        }
      }
      return { state: 'selected', quote, source }
    }

    function scheduleEvaluate(delay) {
      if (cleaned || destroyed) return
      if (timer !== null) clearTimeout(timer)
      timer = window.setTimeout(() => evaluateSelection('event'), delay)
    }

    function handleSelectionChange() {
      if (cleaned || destroyed) return
      if (!readActiveRange().current) {
        if (timer !== null) {
          clearTimeout(timer)
          timer = null
        }
        lastAcceptedKey = ''
        crossPageNotified = false
        return
      }
      scheduleEvaluate(SELECTION_DEBOUNCE_MS)
    }

    function handleGestureEnd() {
      scheduleEvaluate(GESTURE_SETTLE_MS)
    }

    function handleKeyUp() {
      scheduleEvaluate(SELECTION_DEBOUNCE_MS)
    }

    // Được trang cha gọi định kỳ; đọc vùng chọn qua iframe.contentWindow.
    function pollSelection() {
      if (cleaned || destroyed) return
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      evaluateSelection('poll')
    }

    function cleanup() {
      if (cleaned) return
      cleaned = true
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      try {
        doc.removeEventListener('selectionchange', handleSelectionChange)
        doc.removeEventListener('mouseup', handleGestureEnd)
        doc.removeEventListener('touchend', handleGestureEnd)
        doc.removeEventListener('pointerup', handleGestureEnd)
        doc.removeEventListener('keyup', handleKeyUp)
        doc.removeEventListener('contextmenu', handleGestureEnd)
      } catch {
        // Tài liệu đã bị hủy.
      }
      try {
        win.removeEventListener('pagehide', cleanup)
      } catch {
        // Cửa sổ iframe đã bị hủy.
      }
      if (bindings.get(doc)?.cleanup === cleanup) bindings.delete(doc)
    }

    doc.addEventListener('selectionchange', handleSelectionChange, { passive: true })
    doc.addEventListener('mouseup', handleGestureEnd, { passive: true })
    doc.addEventListener('touchend', handleGestureEnd, { passive: true })
    doc.addEventListener('pointerup', handleGestureEnd, { passive: true })
    doc.addEventListener('keyup', handleKeyUp, { passive: true })
    doc.addEventListener('contextmenu', handleGestureEnd, { passive: true })

    // Manager mặc định của epub.js không phát sự kiện "removed" khi đổi chương,
    // nên thêm tín hiệu pagehide của chính iframe và dọn theo kiểm tra isConnected.
    try {
      win.addEventListener('pagehide', cleanup, { once: true })
    } catch {
      // Bỏ qua.
    }

    bindings.set(doc, { frame, cleanup, pollSelection })
  }

  function stopSelectionPolling() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer)
      pollTimer = null
    }
  }

  function pollSelections() {
    if (destroyed || !ready) return
    pruneDetachedBindings()

    for (const entry of Array.from(bindings.values())) {
      try {
        entry.pollSelection?.()
      } catch {
        // Lỗi đọc vùng chọn ở một iframe không làm dừng việc dò các iframe khác.
      }
    }
  }

  function startSelectionPolling() {
    stopSelectionPolling()
    if (destroyed || !ready) return
    pollTimer = window.setInterval(pollSelections, SELECTION_POLL_MS)
    pollSelections()
  }

  function handleContent(contents) {
    if (destroyed || !contents?.document) return

    const doc = contents.document
    const frame = doc.defaultView?.frameElement || null

    security.iframesChecked += 1
    if (frame) {
      const tokens = String(frame.getAttribute('sandbox') || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean)
      const isExact = tokens.length === 1 && tokens[0] === ALLOWED_SANDBOX
      if (!isExact) {
        security.sandboxViolations += 1
        // Không bao giờ để iframe tiếp tục với quyền rộng hơn mức cho phép.
        frame.setAttribute('sandbox', ALLOWED_SANDBOX)
      }
    }

    pruneDetachedBindings()

    const stats = sanitizeChapterDocument(doc)
    security.chaptersSanitized += 1
    security.removedElements += stats.removedElements
    security.removedHandlers += stats.removedHandlers
    security.removedUrls += stats.removedUrls

    const view = findViewForContents(contents)
    bindSelection(contents, view)

    if (stats.removedElements > 0) {
      // Thẻ nhúng bị gỡ có thể làm đổi chiều cao cột chữ; nhờ epub.js đo lại.
      window.requestAnimationFrame(() => {
        if (destroyed) return
        const currentView = view || findViewForContents(contents)
        if (currentView?.contents === contents) {
          try {
            currentView.expand()
          } catch {
            // Không ảnh hưởng nội dung đang hiển thị.
          }

          // Sau khi đo lại, cập nhật số trang để chân trang không hiển thị thiếu trang.
          window.requestAnimationFrame(() => {
            if (destroyed || !rendition) return
            if (!findViewForContents(contents)) return
            try {
              rendition.reportLocation()
            } catch {
              // Không ảnh hưởng nội dung đang hiển thị.
            }
          })
        }
      })
    }
  }

  function handleUnloaded(view) {
    const entry = view?.contents?.document ? bindings.get(view.contents.document) : null
    if (entry) entry.cleanup()
    pruneDetachedBindings()
  }

  function handleRelocated(location) {
    if (destroyed) return
    pruneDetachedBindings()

    const start = location?.start || {}
    const displayed = start.displayed || {}
    const page = Number(displayed.page) || 1
    const total = Number(displayed.total) || 1

    if (start.cfi) currentCfi = start.cfi

    try {
      onRelocated?.({
        page,
        total,
        atStart: Boolean(location?.atStart),
        atEnd: Boolean(location?.atEnd),
        index: start.index ?? 0,
        href: start.href || '',
        cfi: start.cfi || '',
      })
    } catch (error) {
      console.error('Không xử lý được vị trí đọc:', error)
    }
  }

  function waitForBookReady(targetBook) {
    return new Promise((resolve, reject) => {
      let settled = false
      const handleOpenFailed = (error) => {
        finish(reject, createReaderError('EPUB_INVALID', error))
      }
      const timer = window.setTimeout(() => {
        finish(reject, createReaderError('EPUB_TIMEOUT'))
      }, OPEN_TIMEOUT_MS)

      function finish(callback, value) {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try {
          targetBook.off('openFailed', handleOpenFailed)
        } catch {
          // Bỏ qua.
        }
        callback(value)
      }

      targetBook.on('openFailed', handleOpenFailed)
      Promise.all([targetBook.opened, targetBook.ready]).then(
        () => finish(resolve),
        (error) => finish(reject, createReaderError('EPUB_INVALID', error)),
      )
    })
  }

  function waitTwoFrames() {
    return new Promise((resolve) => {
      let done = false
      const finish = () => {
        if (done) return
        done = true
        resolve()
      }
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => window.requestAnimationFrame(finish))
      }
      // Dự phòng khi requestAnimationFrame bị hoãn (ví dụ tab đang ẩn).
      window.setTimeout(finish, 150)
    })
  }

  function displayWithGuard(targetRendition, target) {
    return new Promise((resolve, reject) => {
      let settled = false
      const handleError = (error) => {
        finish(reject, createReaderError('EPUB_INVALID', error))
      }
      const timer = window.setTimeout(() => {
        finish(reject, createReaderError('EPUB_TIMEOUT'))
      }, DISPLAY_TIMEOUT_MS)

      function finish(callback, value) {
        if (settled) return
        settled = true
        clearTimeout(timer)
        try {
          targetRendition.off('displayerror', handleError)
          targetRendition.off('loaderror', handleError)
        } catch {
          // Bỏ qua.
        }
        callback(value)
      }

      targetRendition.on('displayerror', handleError)
      targetRendition.on('loaderror', handleError)

      let result
      try {
        result = target === undefined ? targetRendition.display() : targetRendition.display(target)
      } catch (error) {
        finish(reject, createReaderError('EPUB_INVALID', error))
        return
      }
      Promise.resolve(result).then(
        () => finish(resolve),
        (error) => finish(reject, createReaderError('EPUB_INVALID', error)),
      )
    })
  }

  function releaseResources() {
    ready = false
    currentCfi = ''
    loadedAnnotations = []
    drawnHighlights.clear()
    stopSelectionPolling()
    stopObservingContainerSize()
    cleanupAllBindings()

    const currentBook = book
    const currentRendition = rendition
    book = null
    rendition = null

    if (currentRendition) {
      try {
        currentRendition.off('relocated', handleRelocated)
      } catch {
        // Bỏ qua.
      }
      try {
        currentRendition.hooks?.content?.clear?.()
        currentRendition.hooks?.unloaded?.clear?.()
      } catch {
        // Bỏ qua.
      }
      try {
        currentRendition.destroy()
      } catch (error) {
        console.warn('Không dọn được rendition:', error)
      }
    }

    if (currentBook) {
      try {
        // Tránh gọi rendition.destroy() lần hai bên trong book.destroy().
        currentBook.rendition = undefined
      } catch {
        // Bỏ qua.
      }
      try {
        currentBook.destroy()
      } catch (error) {
        console.warn('Không dọn được sách:', error)
      }
    }

    if (container) {
      try {
        container.replaceChildren()
      } catch {
        // Bỏ qua.
      }
    }
  }

  async function open(input, options = {}) {
    if (destroyed) throw createReaderError('EPUB_ABORTED')
    if (opening || ready) throw createReaderError('EPUB_INVALID')
    if (!container || !(input instanceof ArrayBuffer)) throw createReaderError('EPUB_INVALID')

    const ePubFactory = window.ePub
    if (typeof ePubFactory !== 'function' || typeof window.JSZip !== 'function') {
      throw createReaderError('EPUB_UNSUPPORTED')
    }

    opening = true
    try {
      const createdBook = ePubFactory(input)
      book = createdBook
      await waitForBookReady(createdBook)
      if (destroyed) throw createReaderError('EPUB_ABORTED')

      const metadata = createdBook.packaging?.metadata || {}
      const title = cleanMetadataValue(metadata.title)
      const author = cleanMetadataValue(metadata.creator)
      const language = cleanMetadataValue(metadata.language)

      const createdRendition = createdBook.renderTo(container, {
        // Đặt rõ ràng, không chỉ dựa vào mặc định của thư viện.
        allowScriptedContent: false,
        allowPopups: false,
        flow: 'paginated',
        spread: 'none',
        // Tự theo dõi kích thước khung đọc bằng ResizeObserver bên dưới.
        resizeOnOrientationChange: false,
        width: Math.max(1, Math.floor(container.clientWidth)),
        height: Math.max(1, Math.floor(container.clientHeight)),
      })
      rendition = createdRendition

      // Đăng ký và chọn theme, cỡ chữ trước khi hiển thị để chương đầu và các
      // chương sau đều dùng đúng màu, cỡ chữ.
      const themes = createdRendition.themes
      currentTheme = normalizeThemeName(options?.appearance?.theme)
      themes.register('light', READER_THEMES.light)
      themes.register('dark', READER_THEMES.dark)
      themes.select(currentTheme)
      themes.fontSize(fontSizeValue(options?.appearance?.fontSize))

      createdRendition.hooks.content.register(handleContent)
      createdRendition.hooks.unloaded.register(handleUnloaded)
      createdRendition.on('relocated', handleRelocated)
      createdRendition.on('markClicked', (cfiRange, data) => {
        if (destroyed) return
        try {
          onHighlightClick?.({ cfiRange, data })
        } catch (error) {
          console.error('Không xử lý được chạm đánh dấu:', error)
        }
      })
      observeContainerSize()

      // Khôi phục vị trí đã lưu trước. CFI sai hoặc không còn dùng được thì mở từ đầu.
      let restored = false
      const startCfi = typeof options?.startCfi === 'string' ? options.startCfi.trim() : ''
      if (startCfi && isPlausibleCfi(startCfi)) {
        try {
          await displayWithGuard(createdRendition, startCfi)
          restored = true
        } catch (error) {
          if (destroyed) throw error
          console.warn('Không khôi phục được vị trí đã lưu, mở sách từ đầu:', error)
        }
      }
      if (restored) {
        // epub.js 0.3.93: lần display(CFI) đầu tiên (khi view chưa có bố cục) chỉ mở
        // đúng chương. Gọi lại lần hai lúc view đã có để chuyển đúng trang trong chương.
        await waitTwoFrames()
        if (!destroyed) {
          try {
            await displayWithGuard(createdRendition, startCfi)
          } catch (error) {
            if (destroyed) throw error
            console.warn('Không chuyển được tới đúng trang đã lưu:', error)
          }
        }
      } else {
        await displayWithGuard(createdRendition)
      }
      if (destroyed) throw createReaderError('EPUB_ABORTED')

      scheduleLocationRefresh()
      ready = true
      startSelectionPolling()
      return {
        title,
        author,
        language,
        sectionCount: createdBook.spine?.length || 0,
        restored,
      }
    } catch (error) {
      if (error?.code) throw error
      throw createReaderError('EPUB_INVALID', error)
    } finally {
      opening = false
      if (destroyed || !ready) releaseResources()
    }
  }

  function clearNativeSelection() {
    for (const view of getViews()) {
      try {
        const win = view?.contents?.window || view?.contents?.document?.defaultView
        const selection = win?.getSelection?.()
        if (selection && selection.rangeCount > 0) selection.removeAllRanges()
      } catch {
        // Bỏ qua iframe đã bị hủy.
      }
    }
  }

  async function next() {
    if (destroyed || !ready || !rendition) return
    pruneDetachedBindings()
    await rendition.next()
    if (!destroyed) scheduleLocationRefresh()
    pruneDetachedBindings()
  }

  async function prev() {
    if (destroyed || !ready || !rendition) return
    pruneDetachedBindings()
    const startLocation = rendition.location?.start
    // Đang ở trang đầu của một chương không phải chương đầu: lùi sẽ sang chương trước.
    const crossesChapter = Boolean(
      startLocation && startLocation.index > 0 && (startLocation.displayed?.page || 1) <= 1,
    )
    await rendition.prev()
    if (!destroyed) scheduleLocationRefresh(crossesChapter)
    pruneDetachedBindings()
  }

  function setTheme(name) {
    if (destroyed || !rendition) return false
    const normalized = normalizeThemeName(name)
    currentTheme = normalized
    try {
      rendition.themes.select(normalized)
      refreshHighlights()
      return true
    } catch (error) {
      console.warn('Không đổi được màu nền sách:', error)
      return false
    }
  }

  // Đổi cỡ chữ: giữ lại đoạn đang đọc, đưa đoạn đó về đầu trang sau khi xếp lại chữ.
  async function setFontSize(percent) {
    if (destroyed || !rendition || !ready) return false
    const anchorCfi = currentCfi

    try {
      rendition.themes.fontSize(fontSizeValue(percent))
    } catch (error) {
      console.warn('Không đổi được cỡ chữ:', error)
      return false
    }

    // Chờ epub.js xếp lại chữ theo cỡ mới rồi mới đặt lại vị trí.
    await waitTwoFrames()
    await new Promise((resolve) => window.setTimeout(resolve, 80))
    if (destroyed || !rendition) return false

    if (anchorCfi && isPlausibleCfi(anchorCfi)) {
      try {
        await displayWithGuard(rendition, anchorCfi)
      } catch (error) {
        if (destroyed) return false
        console.warn('Không giữ được đúng vị trí sau khi đổi cỡ chữ:', error)
      }
    }
    if (destroyed) return false
    scheduleLocationRefresh()
    // Chữ đã xếp lại: gỡ overlay cũ và vẽ lại từ CFI để highlight không lệch.
    window.requestAnimationFrame(() => {
      if (destroyed) return
      window.requestAnimationFrame(() => {
        if (destroyed) return
        refreshHighlights()
      })
    })
    return true
  }

  const HIGHLIGHT_FILL = {
    yellow: '#FFE066',
    green: '#A8E6A1',
    blue: '#A5D8FF',
    pink: '#FFC2D9',
  }

  function highlightStyles(color) {
    const fill = HIGHLIGHT_FILL[color] || HIGHLIGHT_FILL.yellow
    const isDark = currentTheme === 'dark'
    return {
      fill,
      'fill-opacity': isDark ? '0.3' : '0.45',
      'mix-blend-mode': isDark ? 'screen' : 'multiply',
    }
  }

  function drawHighlight(item) {
    if (destroyed || !rendition || !ready) return
    if (!item || typeof item.cfiRange !== 'string' || !isPlausibleCfi(item.cfiRange)) return
    if (drawnHighlights.has(item.cfiRange)) return
    try {
      rendition.annotations.highlight(
        item.cfiRange,
        {
          cfiRange: item.cfiRange,
          quote: item.quote || '',
          color: item.color || 'yellow',
          note: item.note || null,
          spineHref: item.spineHref || '',
        },
        null,
        'epubjs-hl',
        highlightStyles(item.color || 'yellow'),
      )
      drawnHighlights.add(item.cfiRange)
    } catch (error) {
      console.warn('Không vẽ được đánh dấu:', error)
    }
  }

  function loadAnnotations(list) {
    loadedAnnotations = Array.isArray(list) ? list.slice() : []
    if (destroyed || !ready || !rendition) return
    for (const item of loadedAnnotations) drawHighlight(item)
  }

  function addHighlight(item) {
    if (!item || typeof item.cfiRange !== 'string' || !item.cfiRange) return false
    const index = loadedAnnotations.findIndex((entry) => entry.cfiRange === item.cfiRange)
    if (index >= 0) loadedAnnotations[index] = { ...loadedAnnotations[index], ...item }
    else loadedAnnotations.push(item)
    if (!destroyed && ready) drawHighlight(item)
    return true
  }

  function updateHighlightColor(cfiRange, color) {
    if (!cfiRange) return
    try {
      rendition?.annotations?.remove(cfiRange, 'highlight')
    } catch {
      // Bỏ qua.
    }
    drawnHighlights.delete(cfiRange)
    const item = loadedAnnotations.find((entry) => entry.cfiRange === cfiRange)
    if (item) item.color = color
    const toDraw = item || { cfiRange, color, quote: '' }
    if (!destroyed && ready) drawHighlight(toDraw)
  }

  function removeHighlight(cfiRange) {
    if (!cfiRange) return
    try {
      rendition?.annotations?.remove(cfiRange, 'highlight')
    } catch {
      // Bỏ qua.
    }
    drawnHighlights.delete(cfiRange)
    loadedAnnotations = loadedAnnotations.filter((entry) => entry.cfiRange !== cfiRange)
  }

  function clearHighlights() {
    for (const cfiRange of Array.from(drawnHighlights)) {
      try {
        rendition?.annotations?.remove(cfiRange, 'highlight')
      } catch {
        // Bỏ qua.
      }
    }
    drawnHighlights.clear()
    loadedAnnotations = []
  }

  function refreshHighlights() {
    if (destroyed || !ready || !rendition) return
    for (const cfiRange of Array.from(drawnHighlights)) {
      try {
        rendition.annotations.remove(cfiRange, 'highlight')
      } catch {
        // Bỏ qua.
      }
    }
    drawnHighlights.clear()
    for (const item of loadedAnnotations) drawHighlight(item)
  }

  function destroy() {
    if (destroyed) return
    destroyed = true
    ready = false
    stopSelectionPolling()
    cleanupAllBindings()
    // Nếu đang mở dở, open() sẽ tự dọn trong finally sau khi tác vụ nền kết thúc.
    if (!opening) releaseResources()
  }

  function getSecurityReport() {
    return {
      ...security,
      openBindings: bindings.size,
      ready,
    }
  }

  return {
    open,
    next,
    prev,
    setTheme,
    setFontSize,
    loadAnnotations,
    addHighlight,
    updateHighlightColor,
    removeHighlight,
    refreshHighlights,
    clearHighlights,
    clearNativeSelection,
    destroy,
    getSecurityReport,
  }
}
