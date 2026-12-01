import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  server: {
    // `npm run dev:server` in another terminal → the app talks to the real server
    proxy: {
      '/api': `http://127.0.0.1:${process.env.PORT ?? 8787}`,
      '/mcp': `http://127.0.0.1:${process.env.PORT ?? 8787}`,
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
        theme_color: '#44698F',
        background_color: '#F1F3F2',
        display: 'standalone',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
