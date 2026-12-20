import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        strictExecutionOrder: true,
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'supabase-vendor', test: /node_modules[\\/]@supabase[\\/]/, priority: 20 },
            { name: 'icons-vendor', test: /node_modules[\\/]lucide-react[\\/]/, priority: 15 },
            { name: 'vendor', test: /node_modules[\\/]/, minSize: 30000, maxSize: 240000, priority: 5 },
          ],
        },
      },
    },
  },
})
