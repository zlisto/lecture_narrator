import { fetchFile } from '@ffmpeg/util'
import { getLoadedFfmpeg } from './webmToMp4'

function audioExt(blob: Blob): string {
  const t = blob.type.toLowerCase()
  if (t.includes('wav')) return 'wav'
  if (t.includes('mpeg') || t.includes('mp3')) return 'mp3'
  if (t.includes('mp4') || t.includes('m4a')) return 'm4a'
  return 'mp3'
}

async function dataUrlToBytes(dataUrl: string): Promise<Uint8Array> {
  const res = await fetch(dataUrl)
  return new Uint8Array(await res.arrayBuffer())
}

function blobFromFfmpegData(data: Uint8Array | string): Blob {
  if (typeof data === 'string') {
    throw new Error('Unexpected text output from FFmpeg.')
  }
  const copy = new Uint8Array(data.length)
  copy.set(data)
  return new Blob([copy], { type: 'video/mp4' })
}

/** Mux still images + audio per slide, then concat — much faster than real-time screen capture. */
export async function buildLectureMp4FromSlides(
  segments: { imageDataUrl: string; audioBlob: Blob }[],
  options?: {
    onStatus?: (msg: string) => void
    onProgress?: (ratio: number) => void
  },
): Promise<Blob> {
  const n = segments.length
  if (n === 0) throw new Error('No segments')

  const ffmpeg = await getLoadedFfmpeg(options?.onStatus)
  const status = options?.onStatus
  const onProgress = options?.onProgress

  const padScale =
    'scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black'

  const encodePart = async (i: number, ext: string) => {
    const h264 = [
      '-loop',
      '1',
      '-i',
      `s${i}.png`,
      '-i',
      `a${i}.${ext}`,
      '-vf',
      padScale,
      '-r',
      '30',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-tune',
      'stillimage',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-shortest',
      '-movflags',
      '+faststart',
      `p${i}.mp4`,
    ]
    let code = await ffmpeg.exec(h264)
    if (code !== 0) {
      status?.(`Slide ${i + 1}: trying MPEG-4 video…`)
      await ffmpeg.deleteFile(`p${i}.mp4`).catch(() => {})
      code = await ffmpeg.exec([
        '-loop',
        '1',
        '-i',
        `s${i}.png`,
        '-i',
        `a${i}.${ext}`,
        '-vf',
        padScale,
        '-r',
        '30',
        '-c:v',
        'mpeg4',
        '-q:v',
        '4',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-shortest',
        '-movflags',
        '+faststart',
        `p${i}.mp4`,
      ])
    }
    if (code !== 0) {
      throw new Error(`Could not encode slide ${i + 1} to video.`)
    }
  }

  try {
    for (let i = 0; i < n; i++) {
      status?.(`Muxing slide ${i + 1} of ${n} (image + audio)…`)
      onProgress?.(((i + 0.08) / n) * 0.9)

      const ext = audioExt(segments[i].audioBlob)
      await ffmpeg.writeFile(`s${i}.png`, await dataUrlToBytes(segments[i].imageDataUrl))
      await ffmpeg.writeFile(`a${i}.${ext}`, await fetchFile(segments[i].audioBlob))

      await encodePart(i, ext)

      onProgress?.(((i + 1) / n) * 0.9)

      await ffmpeg.deleteFile(`s${i}.png`).catch(() => {})
      await ffmpeg.deleteFile(`a${i}.${ext}`).catch(() => {})
    }

    status?.('Concatenating slides into one MP4…')
    onProgress?.(0.92)
    const list = segments.map((_, i) => `file 'p${i}.mp4'`).join('\n')
    await ffmpeg.writeFile('concat.txt', new TextEncoder().encode(list))

    let code = await ffmpeg.exec([
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      'concat.txt',
      '-c',
      'copy',
      'lecture.mp4',
    ])
    if (code !== 0) {
      status?.('Joining streams (re-encode)…')
      await ffmpeg.deleteFile('lecture.mp4').catch(() => {})
      code = await ffmpeg.exec([
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        'concat.txt',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        'lecture.mp4',
      ])
    }
    if (code !== 0) {
      await ffmpeg.deleteFile('lecture.mp4').catch(() => {})
      code = await ffmpeg.exec([
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        'concat.txt',
        '-c:v',
        'mpeg4',
        '-q:v',
        '4',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        'lecture.mp4',
      ])
    }
    if (code !== 0) {
      throw new Error('Could not merge slide videos.')
    }

    const data = await ffmpeg.readFile('lecture.mp4')
    const blob = blobFromFfmpegData(data)

    for (let i = 0; i < n; i++) {
      await ffmpeg.deleteFile(`p${i}.mp4`).catch(() => {})
    }
    await ffmpeg.deleteFile('concat.txt').catch(() => {})
    await ffmpeg.deleteFile('lecture.mp4').catch(() => {})

    onProgress?.(1)
    return blob
  } catch (e) {
    for (let i = 0; i < n; i++) {
      await ffmpeg.deleteFile(`s${i}.png`).catch(() => {})
      await ffmpeg.deleteFile(`p${i}.mp4`).catch(() => {})
      for (const ext of ['wav', 'mp3', 'm4a'] as const) {
        await ffmpeg.deleteFile(`a${i}.${ext}`).catch(() => {})
      }
    }
    await ffmpeg.deleteFile('concat.txt').catch(() => {})
    await ffmpeg.deleteFile('lecture.mp4').catch(() => {})
    throw e
  }
}
