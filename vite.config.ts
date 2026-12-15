import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  envDir: false,
  build: {
    emptyOutDir: false,
    rolldownOptions: {
      output: { codeSplitting: { groups: [
        { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
        { name: 'wallet', test: /node_modules\/(wagmi|viem|@wagmi|@tanstack)\// },
      ] } },
    },
  },
})
