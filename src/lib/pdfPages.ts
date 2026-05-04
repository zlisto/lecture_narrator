import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

const DEFAULT_SCALE = 2

function dataUrlFromCanvas(canvas: HTMLCanvasElement): string {
  return canvas.toDataURL('image/png')
}

export async function renderPdfFileToPngDataUrls(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<string[]> {
  const buf = await file.arrayBuffer()
  const doc = await getDocument({ data: buf }).promise
  const n = doc.numPages
  const urls: string[] = []

  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p)
    const viewport = page.getViewport({ scale: DEFAULT_SCALE })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    urls.push(dataUrlFromCanvas(canvas))
    onProgress?.(p, n)
  }

  return urls
}
