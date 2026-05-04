# AI Lecture Narrator

Browser app that turns a **PDF deck** into a narrated **MP4 lecture**: each page becomes a slide image, **Gemini** writes descriptions and spoken narration from your style instructions, then **Gemini TTS** or **ElevenLabs** synthesizes voice clips. **FFmpeg.wasm** muxes each slide with its audio and concatenates everything into one downloadable **H.264/AAC** file.

## What it does

1. **Upload a PDF** — pages render to PNGs in the browser (via PDF.js).
2. **Describe slides** — Gemini Vision summarizes what’s on each slide (text, figures, layout).
3. **Generate narration** — Gemini writes the script for each slide using your **speaking style** and prior context so the lecture flows.
4. **Text-to-speech** — Choose **Gemini TTS** (prebuilt voices) or **ElevenLabs** (e.g. `eleven_v3`). Preview or regenerate audio per slide, or batch **Generate all slide audio**.
5. **Create video** — Builds an MP4 by looping each slide image for the duration of that slide’s audio, then joining segments (faster than real-time screen capture).

All of this runs **client-side** except API calls to Google and ElevenLabs.

## Requirements

- **Node.js** 20+ (recommended) and npm
- A **modern desktop browser** (Chromium or Firefox work well; heavy use of WebAssembly for FFmpeg)

## Install and run

```bash
git clone https://github.com/zlisto/lecture_narrator.git
cd lecture_narrator
npm install
```

Create a **`.env`** file in the project root (same folder as `package.json`). You can start from the template:

```bash
cp .env.example .env
```

Then fill in the keys below and start the dev server:

```bash
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`).

### Production build

```bash
npm run build
npm run preview   # optional: serve the contents of dist/
```

### Lint

```bash
npm run lint
```

## API keys and environment variables

Secrets are **not** committed; `.env` is gitignored.

| Variable | Required for | Notes |
|----------|----------------|-------|
| **`GEMINI_API_KEY`** or **`VITE_GEMINI_API_KEY`** | Slide descriptions, narration text, **Gemini TTS** | Get a key from [Google AI Studio](https://aistudio.google.com/apikey). Either name works: Vite injects both via `define` in `vite.config.ts`. |
| **`ELEVENLABS_API_KEY`** or **`VITE_ELEVENLABS_API_KEY`** | **ElevenLabs** voice synthesis only | From your [ElevenLabs](https://elevenlabs.io/) account. |
| **`ELEVENLABS_VOICE_ID`** or **`VITE_ELEVENLABS_VOICE_ID`** | Optional | Default voice when the ElevenLabs provider is selected. If unset, the first voice in the alphabetically sorted list is used after voices load. |

You need **at least a Gemini key** for vision + scripting. For speech you can use **either** Gemini TTS **or** ElevenLabs, depending on the toggle in the app.

**Optional:** `vite.config.ts` also merges env from the **parent directory** (`../`) so a single `.env` next to a monorepo folder can supply `GEMINI_API_KEY` without the `VITE_` prefix. For a normal clone, putting variables in `lecture_narrator/.env` is enough.

## First-time video export

The **Create video** step downloads the FFmpeg WebAssembly core (on the order of tens of MB) the first time. Subsequent runs reuse the cached worker.

## Tech stack

- React + TypeScript + [Vite](https://vitejs.dev/)
- [@google/genai](https://www.npmjs.com/package/@google/genai) for Gemini
- [pdfjs-dist](https://mozilla.github.io/pdf.js/) for PDF rendering
- [@ffmpeg/ffmpeg](https://github.com/ffmpegwasm/ffmpeg.wasm) for in-browser muxing/encoding

## License

Use and modify per your course or project policy; add a `LICENSE` file if you need an explicit OSS license.
