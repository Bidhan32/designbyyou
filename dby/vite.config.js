import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  build: {
    manifest: true,
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (/node_modules\/(konva|react-konva|react-reconciler)\//.test(id)) return 'drawing-runtime'
          if (/pages\/sketches\/(tools|utils|brushes|objects|layers)\//.test(id) ||
              id.endsWith('/sketches/editor/fabricStorage.js') || id.endsWith('/sketches/useFashionEditorStore.js')) return 'drawing-tools'
        },
      },
    },
  },
  plugins: [
    {
      name: 'public-homepage',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url?.split('?')[0] === '/') req.url = '/home.html';
          next();
        });
      },
    },
    react(),
     tailwindcss()
  ],
})
