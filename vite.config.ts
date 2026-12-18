import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'
import { vertexLlmPlugin } from './server/vertexLlmPlugin.ts'
import { premiumScriptsPlugin } from './server/premiumScriptsPlugin.ts'

export default defineConfig({
  plugins: [vertexLlmPlugin(), premiumScriptsPlugin(), react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    // Standalone BaNCS Calculation Engine (Java Spring Boot, context-path /bancs-calc) runs on :8081
    // (or on a remote BaNCS server via VITE_CALCULATION_API_URL).
    // The Illustrations backend (FastAPI) runs on :8000. SSE passes through the proxy unbuffered.
    proxy: {
      '/bancs-calc': {
        target: process.env.VITE_CALCULATION_PROXY_TARGET || 'http://127.0.0.1:8081',
        changeOrigin: true,
      },
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
})
