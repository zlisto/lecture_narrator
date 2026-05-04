import path from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// Load API keys from parent hw7/.env (GEMINI_API_KEY, etc.) without requiring VITE_ prefix.
export default defineConfig(({ mode }) => {
  const parent = path.resolve(__dirname, '..')
  const env = {
    ...loadEnv(mode, parent, ''),
    ...loadEnv(mode, __dirname, ''),
  }
  return {
    envDir: path.resolve(__dirname),
    define: {
      __GEMINI_API_KEY__: JSON.stringify(
        env.GEMINI_API_KEY ?? env.VITE_GEMINI_API_KEY ?? '',
      ),
      __ELEVENLABS_API_KEY__: JSON.stringify(
        env.ELEVENLABS_API_KEY ?? env.VITE_ELEVENLABS_API_KEY ?? '',
      ),
      __ELEVENLABS_VOICE_ID__: JSON.stringify(
        env.ELEVENLABS_VOICE_ID ?? env.VITE_ELEVENLABS_VOICE_ID ?? '',
      ),
    },
    plugins: [react()],
  }
})
