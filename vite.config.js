import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
  },
  build: {
    outDir: 'out',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000,
  },
})
