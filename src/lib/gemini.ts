import { GoogleGenAI } from '@google/genai'
import { GEMINI_MULTIMODAL_MODEL, GEMINI_TTS_MODEL } from './constants'
import { getGeminiApiKey } from './env'

export function requireGeminiClient(): GoogleGenAI {
  const key = getGeminiApiKey()
  if (!key) throw new Error('Add GEMINI_API_KEY to hw7/.env (parent folder).')
  return new GoogleGenAI({ apiKey: key })
}

export function dataUrlToInlinePart(dataUrl: string) {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!m) throw new Error('Bad image data URL')
  return { inlineData: { mimeType: m[1], data: m[2] } }
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Gemini TTS returns raw PCM s16le; browsers need a WAV (RIFF) wrapper for `<audio>`. */
const GEMINI_TTS_SAMPLE_RATE = 24_000
const GEMINI_TTS_CHANNELS = 1
const GEMINI_TTS_BITS_PER_SAMPLE = 16

function isRiffWav(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  )
}

function pcmS16leToWavBlob(pcm: Uint8Array): Blob {
  const numChannels = GEMINI_TTS_CHANNELS
  const sampleRate = GEMINI_TTS_SAMPLE_RATE
  const bitsPerSample = GEMINI_TTS_BITS_PER_SAMPLE
  const blockAlign = (numChannels * bitsPerSample) / 8
  const byteRate = sampleRate * blockAlign
  const dataSize = pcm.length
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  let o = 0
  const w4 = (s: string) => {
    for (let i = 0; i < 4; i++) view.setUint8(o + i, s.charCodeAt(i))
    o += 4
  }
  w4('RIFF')
  view.setUint32(o, 36 + dataSize, true)
  o += 4
  w4('WAVE')
  w4('fmt ')
  view.setUint32(o, 16, true)
  o += 4
  view.setUint16(o, 1, true)
  o += 2
  view.setUint16(o, numChannels, true)
  o += 2
  view.setUint32(o, sampleRate, true)
  o += 4
  view.setUint32(o, byteRate, true)
  o += 4
  view.setUint16(o, blockAlign, true)
  o += 2
  view.setUint16(o, bitsPerSample, true)
  o += 2
  w4('data')
  view.setUint32(o, dataSize, true)
  o += 4
  new Uint8Array(buffer, 44).set(pcm)
  return new Blob([buffer], { type: 'audio/wav' })
}

function ttsBytesToPlayableAudioBlob(bytes: Uint8Array): Blob {
  if (isRiffWav(bytes)) {
    const copy = new Uint8Array(bytes.length)
    copy.set(bytes)
    return new Blob([copy], { type: 'audio/wav' })
  }
  return pcmS16leToWavBlob(bytes)
}

export async function describeSlideWithGemini(
  ai: GoogleGenAI,
  params: {
    lectureDetails: string
    previousDescriptions: string[]
    slideIndex: number
    imageDataUrl: string
  },
): Promise<string> {
  const { lectureDetails, previousDescriptions, slideIndex, imageDataUrl } = params
  const prev =
    previousDescriptions.length === 0
      ? '(none yet)'
      : previousDescriptions.map((t, i) => `Slide ${i + 1}: ${t}`).join('\n\n')

  const prompt = `You are analyzing lecture slides for accessibility and narration planning.

Lecture context (from the instructor):
${lectureDetails || '(none provided)'}

Descriptions of prior slides (for coherence only):
${prev}

TASK: For slide ${slideIndex + 1} ONLY, describe THIS slide image including:
- Readable text (titles, bullets, labels, equations)
- Figures, charts, photos, or diagrams and what they show
- Brief layout notes if useful (e.g. side-by-side comparison)

Be precise. Do not invent content not visible. If text is illegible, say so.`

  const imagePart = dataUrlToInlinePart(imageDataUrl)

  const res = await ai.models.generateContent({
    model: GEMINI_MULTIMODAL_MODEL,
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }, imagePart],
      },
    ],
  })

  const text = res.text?.trim()
  if (!text) throw new Error('Empty description from Gemini')
  return text
}

export async function narrateSlideWithGemini(
  ai: GoogleGenAI,
  params: {
    speakingStyle: string
    allSlideDescriptions: string[]
    previousNarrations: string[]
    currentSlideDescription: string
    slideIndex: number
    imageDataUrl: string
  },
): Promise<string> {
  const {
    speakingStyle,
    allSlideDescriptions,
    previousNarrations,
    currentSlideDescription,
    slideIndex,
    imageDataUrl,
  } = params

  const allDesc = allSlideDescriptions
    .map((t, i) => `Slide ${i + 1}: ${t}`)
    .join('\n\n')

  const prevNar =
    previousNarrations.length === 0
      ? '(none yet)'
      : previousNarrations
          .map((t, i) => `After slide ${i + 1} the narration was: ${t}`)
          .join('\n\n')

  const prompt = `You write spoken lecture narration for ONE slide at a time.

Speaking style / persona (follow closely—tone, pacing, how formal, sample phrases, instructor name, course, audience):
${speakingStyle || '(clear, engaging university lecture)'}

All slide descriptions:
${allDesc}

Narration already spoken on earlier slides (avoid repetition; transition smoothly):
${prevNar}

This slide's written description:
${currentSlideDescription}

TASK: Output ONLY the narration script for slide ${slideIndex + 1} as the instructor would speak it while this slide is on screen. Plain spoken words only—no markdown, no "Here is the narration:" preamble.`

  const imagePart = dataUrlToInlinePart(imageDataUrl)

  const res = await ai.models.generateContent({
    model: GEMINI_MULTIMODAL_MODEL,
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }, imagePart],
      },
    ],
  })

  const text = res.text?.trim()
  if (!text) throw new Error('Empty narration from Gemini')
  return text
}

export async function geminiTextToSpeech(
  ai: GoogleGenAI,
  text: string,
  voiceName: string,
): Promise<Blob> {
  const response = await ai.models.generateContent({
    model: GEMINI_TTS_MODEL,
    contents: [{ role: 'user', parts: [{ text }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  })

  const parts = response.candidates?.[0]?.content?.parts ?? []
  for (const part of parts) {
    const id = part.inlineData
    if (id?.data) {
      const bytes = base64ToBytes(id.data)
      const copy = new Uint8Array(bytes.length)
      copy.set(bytes)
      return ttsBytesToPlayableAudioBlob(copy)
    }
  }
  throw new Error('No audio from Gemini TTS')
}
