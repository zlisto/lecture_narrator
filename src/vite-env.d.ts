/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GEMINI_API_KEY?: string
  readonly VITE_ELEVENLABS_API_KEY?: string
  readonly VITE_ELEVENLABS_VOICE_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare const __GEMINI_API_KEY__: string
declare const __ELEVENLABS_API_KEY__: string
declare const __ELEVENLABS_VOICE_ID__: string
