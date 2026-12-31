import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

/**
 * Copies MediaPipe Vision WASM assets into dist/mediapipe/wasm on build
 * and serves them from /mediapipe/wasm during dev so Netlify hosts them same-origin.
 */
function mediaPipeWasmPlugin(): Plugin {
  const rootDir = import.meta.dirname
  const wasmSrcDir = path.resolve(
    rootDir,
    'node_modules/@mediapipe/tasks-vision/wasm'
  )

  return {
    name: 'copy-mediapipe-wasm',
    configureServer(server) {
      server.middlewares.use('/mediapipe/wasm', (req, res, next) => {
        const cleanFile = path.basename((req.url || '').split('?')[0])
        if (!cleanFile) return next()
        const fullPath = path.join(wasmSrcDir, cleanFile)
        if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
          return next()
        }
        if (cleanFile.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm')
        } else if (cleanFile.endsWith('.js')) {
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
        }
        fs.createReadStream(fullPath).pipe(res)
      })
    },
    closeBundle() {
      if (!fs.existsSync(wasmSrcDir)) return
      const outDir = path.resolve(rootDir, 'dist/mediapipe/wasm')
      fs.mkdirSync(outDir, { recursive: true })
      for (const file of fs.readdirSync(wasmSrcDir)) {
        if (file.endsWith('.wasm') || file.endsWith('.js')) {
          fs.copyFileSync(path.join(wasmSrcDir, file), path.join(outDir, file))
        }
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [tailwindcss(), react(), mediaPipeWasmPlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
      '/outputs': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
