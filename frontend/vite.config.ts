import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

const envDir = fileURLToPath(new URL('..', import.meta.url))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, '')

  return {
    envDir,
    plugins: [vue(), vueDevTools()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      // Mesma origem em desenvolvimento: o cookie de refresh é SameSite=Strict
      // e a API não habilita CORS.
      proxy: {
        '/api': {
          target: env.API_PROXY_TARGET || `http://localhost:${env.PORT || 3000}`,
        },
      },
    },
  }
})
