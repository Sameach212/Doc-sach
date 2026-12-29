import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages đặt site dưới /<tên-repo>/. Riêng repo dạng <tài-khoản>.github.io thì ở gốc.
// Khi chạy local (npm run dev / npm run preview), base là "/".
function resolveBase() {
  if (process.env.GITHUB_ACTIONS !== 'true') return '/'

  const repo = process.env.GITHUB_REPOSITORY?.split('/')[1]
  if (!repo || repo.endsWith('.github.io')) return '/'

  return `/${repo}/`
}

export default defineConfig(() => {
  const base = resolveBase()

  return {
    base,
    plugins: [
      vue(),
      // PWA (Bước 11): precache vỏ app và thư viện tĩnh, cập nhật kiểu hỏi trước.
      // Không cache sách, Blob, IndexedDB hay API dịch (không thêm runtimeCaching).
      VitePWA({
        registerType: 'prompt',
        // Tự đăng ký trong UpdateBanner.vue bằng virtual:pwa-register.
        injectRegister: null,
        // Dùng manifest có sẵn ở public/manifest.webmanifest.
        manifest: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
          // Chỉ là tệp thử, không cần offline.
          globIgnores: ['test-books/**'],
          navigateFallback: `${base}index.html`,
          cleanupOutdatedCaches: true,
          skipWaiting: false,
          clientsClaim: false,
          runtimeCaching: [],
        },
        devOptions: { enabled: false },
      }),
    ],
  }
})
