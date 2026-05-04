import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { ProgressTrack } from './components/ProgressTrack'
import { SlideAudioPreview } from './components/SlideAudioPreview'
import { GEMINI_MULTIMODAL_MODEL, GEMINI_VOICE_NAMES } from './lib/constants'
import {
  describeSlideWithGemini,
  geminiTextToSpeech,
  narrateSlideWithGemini,
  requireGeminiClient,
} from './lib/gemini'
import {
  elevenLabsTextToSpeech,
  fetchElevenLabsVoices,
  type ElevenVoice,
} from './lib/elevenlabs'
import { renderPdfFileToPngDataUrls } from './lib/pdfPages'
import { buildLectureMp4FromSlides } from './lib/lectureMp4Ffmpeg'
import {
  getDefaultElevenLabsVoiceId,
  getElevenLabsApiKey,
  getGeminiApiKey,
} from './lib/env'

type Slide = {
  image: string
  description: string
  narration: string
}

type Busy =
  | 'idle'
  | 'pdf'
  | 'describe'
  | 'narrate'
  | 'tts'
  | 'tts_slide'
  | 'transcode'

type MainTab = 'narration' | 'video'

function lectureMp4DownloadFilename(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `lecture-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}.mp4`
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const exportVideoUrlRef = useRef<string | null>(null)
  const [lectureDetails, setLectureDetails] = useState('')
  const [speakingStyle, setSpeakingStyle] = useState('')
  const [slides, setSlides] = useState<Slide[]>([])
  const [pdfName, setPdfName] = useState<string | null>(null)

  const [slideAudioBlobs, setSlideAudioBlobs] = useState<(Blob | null)[]>([])

  const [busy, setBusy] = useState<Busy>('idle')
  const [ttsBusySlideIndex, setTtsBusySlideIndex] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [progressNote, setProgressNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [exportVideoUrl, setExportVideoUrl] = useState<string | null>(null)
  const [exportVideoDownloadName, setExportVideoDownloadName] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<MainTab>('narration')

  const [dragOver, setDragOver] = useState(false)

  const geminiConfigured = Boolean(getGeminiApiKey())
  const elevenConfigured = Boolean(getElevenLabsApiKey())

  const [ttsProvider, setTtsProvider] = useState<'gemini' | 'elevenlabs'>('gemini')
  const [geminiVoice, setGeminiVoice] = useState('Kore')
  const [elevenVoices, setElevenVoices] = useState<ElevenVoice[]>([])
  const [elevenVoiceId, setElevenVoiceId] = useState(() => getDefaultElevenLabsVoiceId())

  useEffect(() => {
    if (!elevenConfigured || ttsProvider !== 'elevenlabs') return
    let cancelled = false
    void (async () => {
      try {
        const v = await fetchElevenLabsVoices(getElevenLabsApiKey())
        if (cancelled) return
        setElevenVoices(v)
        if (!getDefaultElevenLabsVoiceId() && v[0]) setElevenVoiceId(v[0].voice_id)
      } catch {
        /* dropdown stays empty */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [elevenConfigured, ttsProvider])

  const invalidateAllSlideAudio = useCallback(() => {
    setSlideAudioBlobs((prev) => prev.map(() => null))
  }, [])

  const revokeExportVideoUrl = useCallback(() => {
    if (exportVideoUrlRef.current) {
      URL.revokeObjectURL(exportVideoUrlRef.current)
      exportVideoUrlRef.current = null
    }
    setExportVideoUrl(null)
    setExportVideoDownloadName(null)
  }, [])

  const resetProject = useCallback(() => {
    revokeExportVideoUrl()
    setSlides([])
    setSlideAudioBlobs([])
    setPdfName(null)
    setProgress(0)
    setProgressNote('')
    setError(null)
  }, [revokeExportVideoUrl])

  const assertTtsConfig = (): string | null => {
    if (ttsProvider === 'gemini' && !geminiConfigured) {
      return 'Gemini TTS needs GEMINI_API_KEY.'
    }
    if (ttsProvider === 'elevenlabs' && !elevenConfigured) {
      return 'ElevenLabs needs ELEVENLABS_API_KEY.'
    }
    if (ttsProvider === 'elevenlabs' && !elevenVoiceId) {
      return 'Pick an ElevenLabs voice.'
    }
    return null
  }

  const synthesizeBlobForText = async (text: string): Promise<Blob> => {
    if (ttsProvider === 'gemini') {
      const ai = requireGeminiClient()
      return geminiTextToSpeech(ai, text, geminiVoice)
    }
    return elevenLabsTextToSpeech(getElevenLabsApiKey(), elevenVoiceId, text)
  }

  const runSynthesizeOne = async (slideIndex: number) => {
    const ttsErr = assertTtsConfig()
    if (ttsErr) {
      setError(ttsErr)
      return
    }
    const snap = slides[slideIndex]
    if (!snap?.narration.trim()) {
      setError('Add narration text for this slide first.')
      return
    }
    setError(null)
    setBusy('tts_slide')
    setTtsBusySlideIndex(slideIndex)
    try {
      const blob = await synthesizeBlobForText(snap.narration.trim())
      setSlideAudioBlobs((prev) => {
        const next = [...prev]
        while (next.length < slides.length) next.push(null)
        next[slideIndex] = blob
        return next
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'TTS failed for this slide.')
    } finally {
      setBusy('idle')
      setTtsBusySlideIndex(null)
    }
  }

  const runSynthesizeAll = async () => {
    const ttsErr = assertTtsConfig()
    if (ttsErr) {
      setError(ttsErr)
      return
    }
    const snapshot = slides
    const narr = snapshot.map((s) => s.narration.trim())
    if (snapshot.length === 0 || narr.some((t) => !t)) {
      setError('Each slide needs narration before synthesizing audio.')
      return
    }
    setError(null)
    setBusy('tts')
    const n = snapshot.length
    try {
      for (let i = 0; i < n; i++) {
        setProgressNote(
          `${ttsProvider === 'gemini' ? 'Gemini TTS' : 'ElevenLabs'}: slide ${i + 1} / ${n}`,
        )
        setProgress(((i + 0.2) / n) * 100)
        const blob = await synthesizeBlobForText(narr[i])
        setSlideAudioBlobs((prev) => {
          const next = [...prev]
          while (next.length < n) next.push(null)
          next[i] = blob
          return next
        })
        setProgress(((i + 1) / n) * 100)
      }
      setProgressNote(
        'Audio ready — preview clips, then open the Create video tab to build the MP4.',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Batch TTS failed.')
    } finally {
      setBusy('idle')
    }
  }

  const onPdfChosen = async (file: File | undefined) => {
    if (!file || file.type !== 'application/pdf') {
      setError('Please drop a PDF file.')
      return
    }
    setError(null)
    setBusy('pdf')
    setProgressNote('Rasterizing PDF pages…')
    setProgress(5)
    setPdfName(file.name)
    try {
      const urls = await renderPdfFileToPngDataUrls(file, (done, total) => {
        setProgress(5 + (done / total) * 25)
        setProgressNote(`Rendering page ${done} / ${total}…`)
      })
      setSlides(urls.map((image) => ({ image, description: '', narration: '' })))
      setSlideAudioBlobs(urls.map(() => null))
      setProgress(100)
      setProgressNote(`${urls.length} slide(s) ready. Run AI description next.`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read PDF.')
      resetProject()
    } finally {
      setBusy('idle')
    }
  }

  const runDescribe = async () => {
    if (!geminiConfigured) {
      setError('Add GEMINI_API_KEY to hw7/.env')
      return
    }
    if (slides.length === 0) {
      setError('Load a PDF first.')
      return
    }
    setError(null)
    setBusy('describe')
    const ai = requireGeminiClient()
    const n = slides.length
    const descAcc: string[] = []
    try {
      for (let i = 0; i < n; i++) {
        setProgressNote(`Gemini (${GEMINI_MULTIMODAL_MODEL}): slide ${i + 1} / ${n}`)
        setProgress(((i + 0.35) / n) * 100)
        const text = await describeSlideWithGemini(ai, {
          lectureDetails,
          previousDescriptions: descAcc.slice(),
          slideIndex: i,
          imageDataUrl: slides[i].image,
        })
        descAcc.push(text)
        setSlides((prev) => {
          const next = [...prev]
          next[i] = { ...next[i], description: text }
          return next
        })
        setProgress(((i + 1) / n) * 100)
      }
      setProgressNote('All slide descriptions complete. Add speaking style, then generate narration.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Description step failed.')
    } finally {
      setBusy('idle')
    }
  }

  const runNarrate = async () => {
    if (!geminiConfigured) {
      setError('Add GEMINI_API_KEY to hw7/.env')
      return
    }
    if (slides.length === 0) return
    const descs = slides.map((s) => s.description.trim())
    if (descs.some((d) => !d)) {
      setError('Every slide needs a description first.')
      return
    }
    setError(null)
    setBusy('narrate')
    const ai = requireGeminiClient()
    const n = slides.length
    const acc: string[] = []
    try {
      for (let i = 0; i < n; i++) {
        setProgressNote(`Narration: slide ${i + 1} / ${n}`)
        setProgress(((i + 0.35) / n) * 100)
        const text = await narrateSlideWithGemini(ai, {
          speakingStyle,
          allSlideDescriptions: descs,
          previousNarrations: acc.slice(),
          currentSlideDescription: descs[i],
          slideIndex: i,
          imageDataUrl: slides[i].image,
        })
        acc.push(text)
        setSlides((prev) => {
          const next = [...prev]
          next[i] = { ...next[i], narration: text }
          return next
        })
        setProgress(((i + 1) / n) * 100)
      }
      setSlideAudioBlobs((b) => b.map(() => null))
      setProgressNote(
        'Narration ready — edit text, generate slide audio, then use the Create video tab.',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Narration step failed.')
    } finally {
      setBusy('idle')
    }
  }

  const runVideo = async () => {
    const snapshot = slides
    const narr = snapshot.map((s) => s.narration.trim())
    if (snapshot.length === 0 || narr.some((t) => !t)) {
      setError('Each slide needs narration text before creating video.')
      return
    }
    if (
      slideAudioBlobs.length !== snapshot.length ||
      slideAudioBlobs.some((b) => !b)
    ) {
      setError('Generate audio for every slide first (on the Create narration tab).')
      return
    }

    revokeExportVideoUrl()
    setActiveTab('video')
    setError(null)
    setProgress(0)
    setProgressNote('Loading FFmpeg if needed, then assembling MP4 from slides + audio…')

    try {
      const segments = snapshot.map((s, i) => ({
        imageDataUrl: s.image,
        audioBlob: slideAudioBlobs[i]!,
      }))

      setBusy('transcode')
      const mp4 = await buildLectureMp4FromSlides(segments, {
        onStatus: (msg) => setProgressNote(msg),
        onProgress: (r) => setProgress(r * 100),
      })

      setProgress(100)
      setProgressNote('MP4 ready — play below.')

      const url = URL.createObjectURL(mp4)
      exportVideoUrlRef.current = url
      setExportVideoUrl(url)
      setExportVideoDownloadName(lectureMp4DownloadFilename())
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Video export failed.'
      setError(msg)
      revokeExportVideoUrl()
    } finally {
      setBusy('idle')
    }
  }

  const describeDone = slides.length > 0 && slides.every((s) => s.description.trim())
  const narrationDone = slides.length > 0 && slides.every((s) => s.narration.trim())
  const allAudioReady =
    narrationDone &&
    slideAudioBlobs.length === slides.length &&
    slideAudioBlobs.every((b) => b != null)

  const isBusy = busy !== 'idle'
  const blockNarrationEdit = busy === 'narrate'

  return (
    <div className="app-root">
      <header className="app-header">
        <div className="app-title">
          <h1>AI Lecture Narrator</h1>
          <span>
            PDF slide images, Gemini descriptions and narration, then TTS. Finish on the{' '}
            <strong>Create video</strong> tab stitches slide PNGs + audio in FFmpeg.wasm (
            <strong>much faster than real-time playback</strong>), outputs <strong>MP4</strong>, and
            lets you play or download.
          </span>
        </div>
        <div className="tts-toolbar">
          <div>
            <label htmlFor="tts">Speech engine</label>
            <div className="toggle" id="tts">
              <button
                type="button"
                className={ttsProvider === 'gemini' ? 'active' : ''}
                onClick={() => {
                  setTtsProvider('gemini')
                  invalidateAllSlideAudio()
                }}
              >
                Gemini TTS
              </button>
              <button
                type="button"
                className={ttsProvider === 'elevenlabs' ? 'active' : ''}
                onClick={() => {
                  setTtsProvider('elevenlabs')
                  invalidateAllSlideAudio()
                }}
              >
                ElevenLabs
              </button>
            </div>
          </div>
          {ttsProvider === 'gemini' ? (
            <div>
              <label htmlFor="gv">Gemini voice</label>
              <select
                id="gv"
                className="select-mini"
                value={geminiVoice}
                onChange={(e) => {
                  setGeminiVoice(e.target.value)
                  invalidateAllSlideAudio()
                }}
              >
                {GEMINI_VOICE_NAMES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label htmlFor="ev">ElevenLabs voice</label>
              <select
                id="ev"
                className="select-mini"
                value={elevenVoiceId}
                onChange={(e) => {
                  setElevenVoiceId(e.target.value)
                  invalidateAllSlideAudio()
                }}
                disabled={!elevenVoices.length}
              >
                {!elevenVoices.length ? (
                  <option value={elevenVoiceId || ''}>
                    {elevenVoiceId || 'Set API key + reload'}
                  </option>
                ) : (
                  elevenVoices.map((v) => (
                    <option key={v.voice_id} value={v.voice_id}>
                      {v.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
          <div className={`key-hint ${geminiConfigured ? 'ok' : 'bad'}`}>
            Gemini key: {geminiConfigured ? 'loaded' : 'missing'}
          </div>
          <div className={`key-hint ${elevenConfigured ? 'ok' : 'bad'}`}>
            ElevenLabs key: {elevenConfigured ? 'loaded' : 'missing'}
          </div>
        </div>
      </header>

      <nav className="app-tabs" aria-label="Main workflow">
        <button
          type="button"
          className={`app-tab ${activeTab === 'narration' ? 'active' : ''}`}
          onClick={() => setActiveTab('narration')}
        >
          Create narration
        </button>
        <button
          type="button"
          className={`app-tab ${activeTab === 'video' ? 'active' : ''}`}
          onClick={() => setActiveTab('video')}
        >
          Create video
        </button>
      </nav>

      {error ? <div className="error-banner">{error}</div> : null}

      <ProgressTrack value={progress} label={progressNote} />

      {activeTab === 'narration' ? (
        <>
      <div className="grid-inputs">
        <div className="panel">
          <h3>Lecture details</h3>
          <textarea
            className="textarea"
            placeholder="Topic, learning goals, jargon to use or avoid, audience level…"
            value={lectureDetails}
            onChange={(e) => setLectureDetails(e.target.value)}
            disabled={isBusy}
          />
        </div>
        <div className="panel">
          <h3>Slides (PDF)</h3>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            hidden
            onChange={(e) => void onPdfChosen(e.target.files?.[0])}
          />
          <div
            className={`dropzone ${dragOver ? 'drag' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click()
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              void onPdfChosen(e.dataTransfer.files[0])
            }}
          >
            {pdfName ? (
              <>
                <strong>{pdfName}</strong>
                <p>
                  {slides.length} page(s). Click or drop another PDF to replace (clears
                  descriptions).
                </p>
              </>
            ) : (
              <>
                <strong>Drop PDF here</strong> or click to browse
                <p style={{ marginTop: '0.5rem', fontSize: '0.88rem', opacity: 0.75 }}>
                  Each page becomes a PNG for vision models.
                </p>
              </>
            )}
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={isBusy || slides.length === 0}
              onClick={() => void runDescribe()}
            >
              Describe slides with Gemini
            </button>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: '1.25rem' }}>
        <h3>Speaking style (for narration)</h3>
        <textarea
          className="textarea"
          placeholder="Your tone, energy, sample sentences, how you greet the class, course name, preferred first-person voice…"
          value={speakingStyle}
          onChange={(e) => setSpeakingStyle(e.target.value)}
          disabled={isBusy}
        />
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={isBusy || !describeDone}
            onClick={() => void runNarrate()}
          >
            Generate narration (all slides)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isBusy}
            onClick={() => {
              resetProject()
              setLectureDetails('')
              setSpeakingStyle('')
            }}
          >
            Reset project
          </button>
        </div>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-primary"
            disabled={isBusy || !narrationDone}
            onClick={() => void runSynthesizeAll()}
          >
            Generate all slide audio
          </button>
        </div>
      </div>

      {slides.length > 0 ? (
        <section className="slides-section">
          <h2>Slides workspace</h2>
          <p style={{ marginBottom: '1rem', opacity: 0.8 }}>
            Descriptions stream in as Gemini finishes each page. Narration boxes unlock after you run
            generation — they stay editable. Use <strong>Generate all slide audio</strong> to create
            clips you can preview. Use <strong>Regenerate this clip</strong> to tweak TTS. When
            everything sounds right, open the <strong>Create video</strong> tab to build the MP4.
            Text models use <code>{GEMINI_MULTIMODAL_MODEL}</code>.
          </p>
          {slides.map((s, i) => (
            <article
              key={`${i}-${s.image.slice(0, 24)}`}
              className="slide-card"
              style={{ animationDelay: `${Math.min(i, 12) * 42}ms` }}
            >
              <div className="thumb">
                <span className="badge">Slide {i + 1}</span>
                <img src={s.image} alt={`Slide ${i + 1}`} />
              </div>
              <div>
                <div className="field-label">Slide description (AI + editable)</div>
                {!s.description && busy === 'describe' ? (
                  <p className="slide-pending">Waiting for model…</p>
                ) : (
                  <textarea
                    className="textarea"
                    value={s.description}
                    onChange={(e) =>
                      setSlides((prev) => {
                        const next = [...prev]
                        next[i] = { ...next[i], description: e.target.value }
                        return next
                      })
                    }
                    disabled={busy === 'describe'}
                  />
                )}
              </div>
              <div className="narration-stack">
                <div className="field-label">Narration (spoken script)</div>
                {!s.narration && busy === 'narrate' ? (
                  <p className="slide-pending">Drafting narration…</p>
                ) : (
                  <textarea
                    className="textarea"
                    value={s.narration}
                    onChange={(e) => {
                      const v = e.target.value
                      setSlides((prev) => {
                        const next = [...prev]
                        next[i] = { ...next[i], narration: v }
                        return next
                      })
                      setSlideAudioBlobs((prev) => {
                        const next = [...prev]
                        if (next[i]) next[i] = null
                        return next
                      })
                    }}
                    disabled={blockNarrationEdit}
                    placeholder={
                      describeDone
                        ? 'Narration appears here — edit freely.'
                        : 'Generate descriptions first.'
                    }
                  />
                )}
                <SlideAudioPreview
                  audioBlob={slideAudioBlobs[i] ?? null}
                  narrationText={s.narration}
                  disableActions={isBusy}
                  isRegenerating={busy === 'tts_slide' && ttsBusySlideIndex === i}
                  onRegenerate={() => void runSynthesizeOne(i)}
                />
              </div>
            </article>
          ))}
        </section>
      ) : null}
        </>
      ) : (
        <section className="video-workspace">
          <div className="panel video-tab-card">
            <h2>Create video</h2>
            <p className="video-tab-lede">
              FFmpeg muxes each still slide with its audio clip, then joins them—typically{' '}
              <strong>much faster</strong> than playing the lecture once. First run downloads the
              ~25MB wasm core.
            </p>
            <ul className="video-readiness" aria-label="Readiness checklist">
              <li className={slides.length > 0 ? 'met' : ''}>
                Slides loaded: {slides.length > 0 ? slides.length : '—'}
              </li>
              <li className={narrationDone ? 'met' : ''}>Descriptions &amp; narrations complete</li>
              <li className={allAudioReady ? 'met' : ''}>All slide audio synthesized</li>
            </ul>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={isBusy || !allAudioReady}
                onClick={() => void runVideo()}
              >
                Build lecture video (MP4)
              </button>
            </div>
          </div>

          {exportVideoUrl ? (
            <div className="video-export-panel panel">
              <h3>Your lecture MP4</h3>
              <p className="video-export-hint">Play here or download the file. Dismiss clears the player from this page.</p>
              <video
                className="video-export-player"
                src={exportVideoUrl}
                controls
                playsInline
              />
              <div className="btn-row">
                <a
                  className="btn btn-secondary"
                  href={exportVideoUrl}
                  download={exportVideoDownloadName ?? 'lecture.mp4'}
                >
                  Download MP4
                </a>
                <button type="button" className="btn btn-secondary" onClick={revokeExportVideoUrl}>
                  Dismiss player
                </button>
              </div>
            </div>
          ) : null}
        </section>
      )}
    </div>
  )
}
