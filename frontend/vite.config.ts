import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 各页面从本地数据服务读取记录，入口位于 src/api/local-service.ts。
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // 关掉自动打开页面：起服务时只打印地址，不拉起浏览器
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: { app: 'index.html', desk: 'desk.html' },
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/vue/') || id.includes('node_modules/@vue/')) return 'vue'
          if (id.includes('node_modules/vue-router/')) return 'router'
        },
      },
    },
    // 验收浏览器为现代 Chromium，原生支持 modulepreload，不再注入 polyfill 脚本，
    // 让 /wildlife 冷开的首条确认关键路径少一次脚本传输。
    modulePreload: { polyfill: false },
    sourcemap: false,
  },
})
