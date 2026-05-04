export function getGeminiApiKey(): string {
  const fromVite = import.meta.env.VITE_GEMINI_API_KEY
  if (typeof fromVite === 'string' && fromVite) return fromVite
  if (typeof __GEMINI_API_KEY__ === 'string' && __GEMINI_API_KEY__) return __GEMINI_API_KEY__
  return ''
}

export function getElevenLabsApiKey(): string {
  const fromVite = import.meta.env.VITE_ELEVENLABS_API_KEY
  if (typeof fromVite === 'string' && fromVite) return fromVite
  if (typeof __ELEVENLABS_API_KEY__ === 'string' && __ELEVENLABS_API_KEY__)
    return __ELEVENLABS_API_KEY__
  return ''
}

export function getDefaultElevenLabsVoiceId(): string {
  const fromVite = import.meta.env.VITE_ELEVENLABS_VOICE_ID
  if (typeof fromVite === 'string' && fromVite) return fromVite
  if (typeof __ELEVENLABS_VOICE_ID__ === 'string' && __ELEVENLABS_VOICE_ID__)
    return __ELEVENLABS_VOICE_ID__
  return ''
}
