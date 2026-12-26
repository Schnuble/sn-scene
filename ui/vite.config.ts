import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  plugins: [tailwindcss()],
  build: {
    outDir: '../web',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app.js',
        assetFileNames: asset => asset.names[0]?.endsWith('.woff2') ? 'assets/[name][extname]' : 'assets/app[extname]',
      },
    },
  },
})
