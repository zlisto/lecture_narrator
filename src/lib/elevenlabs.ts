export type ElevenVoice = { voice_id: string; name: string }

/** Eleven v3 (Expressive); see https://elevenlabs.io/docs/overview/models */
export const ELEVENLABS_TTS_MODEL_ID = 'eleven_v3'

export async function fetchElevenLabsVoices(apiKey: string): Promise<ElevenVoice[]> {
  const r = await fetch('https://api.elevenlabs.io/v1/voices', {
    headers: { 'xi-api-key': apiKey },
  })
  if (!r.ok) throw new Error(`Could not list voices (${r.status})`)
  const j = (await r.json()) as { voices?: { voice_id: string; name: string }[] }
  const voices = (j.voices ?? []).map((v) => ({ voice_id: v.voice_id, name: v.name }))
  voices.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  return voices
}

export async function elevenLabsTextToSpeech(
  apiKey: string,
  voiceId: string,
  text: string,
): Promise<Blob> {
  const r = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text,
        model_id: ELEVENLABS_TTS_MODEL_ID,
      }),
    },
  )
  if (!r.ok) {
    const err = await r.text()
    throw new Error(`ElevenLabs TTS failed (${r.status}): ${err.slice(0, 200)}`)
  }
  return r.blob()
}
