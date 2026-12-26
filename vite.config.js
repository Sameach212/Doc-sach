import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// GitHub Pages đặt site dưới /<tên-repo>/. Riêng repo dạng <tài-khoản>.github.io thì ở gốc.
// Khi chạy local (npm run dev / npm run preview), base là "/".
function resolveBase() {
  if (process.env.GITHUB_ACTIONS !== 'true') return '/'

  const repo = process.env.GITHUB_REPOSITORY?.split('/')[1]
  if (!repo || repo.endsWith('.github.io')) return '/'

  return `/${repo}/`
}

export default defineConfig({
  base: resolveBase(),
  plugins: [vue()],
})
