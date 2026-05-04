import { FFmpeg } from '@ffmpeg/ffmpeg'
import { toBlobURL } from '@ffmpeg/util'

const CORE_VER = '0.12.9'

let ffmpegInstance: FFmpeg | null = null
let loadPromise: Promise<FFmpeg> | null = null

export async function getLoadedFfmpeg(onStatus?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance?.loaded) return ffmpegInstance
  if (loadPromise) return loadPromise

  const ffmpeg = new FFmpeg()
  const base = `https://unpkg.com/@ffmpeg/core@${CORE_VER}/dist/esm`

  loadPromise = (async () => {
    try {
      onStatus?.('Loading FFmpeg (~25MB, first MP4 export only)…')
      await ffmpeg.load({
        coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
      })
      ffmpegInstance = ffmpeg
      return ffmpeg
    } finally {
      loadPromise = null
    }
  })()

  return loadPromise
}
