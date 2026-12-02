import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  server: {
    // `npm run dev:server` in another terminal → the app talks to the real server
    proxy: {
      // Keep the browser's Host header: the server's same-host CSRF check compares it with Origin,
      // and the string shorthand rewrites it (changeOrigin), which blocked every write in dev.
      '/api': { target: `http://127.0.0.1:${process.env.PORT ?? 8787}`, changeOrigin: false },
      '/mcp': { target: `http://127.0.0.1:${process.env.PORT ?? 8787}`, changeOrigin: false },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: {
        // The self-hosted fonts are precached with the app, so the installed PWA looks right offline.
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        navigateFallbackDenylist: [/^\/api\//, /^\/mcp/], importScripts: ['notification-click.js'],
      },
      manifest: {
        name: 'ADHDial',
        short_name: 'ADHDial',
        description: 'Dial in. A calm task, project and second-brain app built for ADHD minds.',
        theme_color: '#56658C',
        background_color: '#E9EDF5',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        // Share text or a link from any app → it lands in Brain Dump (see src/lib/capture.ts).
        share_target: { action: '/share', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
        // Long-press the app icon.
        shortcuts: [
          { name: 'Brain dump', short_name: 'Dump', description: 'Catch a thought', url: '/?go=dump', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }] },
          { name: 'Start focus', short_name: 'Focus', description: 'Start a focus block', url: '/?go=focus', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }] },
          { name: 'Today', short_name: 'Today', url: '/#/today', icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }] },
        ],
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
