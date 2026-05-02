import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
    // Chunk size warning limit (xlsx is large)
    chunkSizeWarningLimit: 800,
  },
  server: {
    port: 5173,
  },
})
