import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  build: {
    manifest: true,
    rollupOptions: {
      onwarn(warning, warn) {
        // A successful build with this cycle can still crash when an editor route opens.
        if (warning.code === 'CIRCULAR_CHUNK' && warning.ids?.includes('drawing-tools')) {
          throw new Error(warning.message)
        }
        warn(warning)
      },
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (/node_modules\/(konva|react-konva|react-reconciler)\//.test(id)) return 'drawing-runtime'
          // These shared helpers are static dependencies of brushes and the store.
          // Leaving them in lazy UI chunks makes those chunks read uninitialized exports.
          if (/pages\/sketches\/(tools|utils|brushes|objects|layers)\//.test(id) ||
              /\/sketches\/editor\/(fabricStorage|decorativeStuds|illustrationScene)\.js$/.test(id) ||
              id.endsWith('/sketches/useFashionEditorStore.js')) return 'drawing-tools'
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
