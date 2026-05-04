/** Vision + scripting model (Gemini 3 family). Override if your key uses a different id. */
export const GEMINI_MULTIMODAL_MODEL = 'gemini-3-flash-preview'

/** TTS model for Gemini native speech output */
export const GEMINI_TTS_MODEL = 'gemini-3.1-flash-tts-preview'

/** Prebuilt Gemini TTS voices (see Google speech generation docs) */
export const GEMINI_VOICE_NAMES = [
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Leda',
  'Orus',
  'Aoede',
  'Callirrhoe',
  'Autonoe',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Erinome',
  'Algenib',
  'Rasalgethi',
  'Laomedeia',
  'Achernar',
  'Alnilam',
  'Schedar',
  'Gacrux',
  'Pulcherrima',
  'Achird',
  'Zubenelgenubi',
  'Vindemiatrix',
  'Sadachbia',
  'Sadaltager',
  'Sulafat',
] as const
