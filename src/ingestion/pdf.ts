import { MAX_INGESTION_BYTES, MAX_PDF_PAGES } from '@shared/ingestion/model'

interface PdfTextItemLike {
  str?: string
  transform?: number[]
}

let workerLoaded = false

async function getPdfJs() {
  if (!workerLoaded) {
    // Précharge le worker en mémoire pour fonctionner dans le bundle isolé `ingestion-parser.js`
    // sans résolution de fichier dans l'archive ASAR.
    const workerModule = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
    ;(globalThis as Record<string, unknown>).pdfjsWorker = workerModule
    workerLoaded = true
  }
  return import('pdfjs-dist/legacy/build/pdf.mjs')
}

function reconstructPageText(items: readonly PdfTextItemLike[]): string {
  const lines: string[] = []
  let currentLine = ''
  let lastY: number | null = null

  for (const item of items) {
    const str = item.str ?? ''
    const y =
      Array.isArray(item.transform) && typeof item.transform[5] === 'number'
        ? item.transform[5]
        : null

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
      if (currentLine.trim()) lines.push(currentLine.trim())
      currentLine = str
    } else {
      if (currentLine && str && !currentLine.endsWith(' ') && !str.startsWith(' ')) {
        currentLine += ' '
      }
      currentLine += str
    }
    if (y !== null) lastY = y
  }
  if (currentLine.trim()) lines.push(currentLine.trim())
  return lines.join('\n')
}

/**
 * Extrait le texte d'un PDF dans le processus isolé d'ingestion,
 * sans évaluation dynamique (`isEvalSupported: false`) ni polices système.
 */
export async function parsePdfBytes(
  bytes: Uint8Array,
): Promise<{ pageCount: number; text: string }> {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_INGESTION_BYTES) {
    throw new Error('Fichier PDF hors limites')
  }

  let loadingTask: ReturnType<Awaited<ReturnType<typeof getPdfJs>>['getDocument']> | null = null
  let doc: Awaited<
    ReturnType<Awaited<ReturnType<typeof getPdfJs>>['getDocument']>['promise']
  > | null = null

  try {
    const pdfjs = await getPdfJs()
    loadingTask = pdfjs.getDocument({
      data: new Uint8Array(bytes),
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      verbosity: 0,
    } as Parameters<typeof pdfjs.getDocument>[0])
    doc = await loadingTask.promise

    const pageCount = doc.numPages
    if (pageCount < 1 || pageCount > MAX_PDF_PAGES) {
      throw new Error(`Nombre de pages PDF non supporté (${pageCount})`)
    }

    const pages: string[] = []
    for (let pageNo = 1; pageNo <= pageCount; pageNo++) {
      const page = await doc.getPage(pageNo)
      try {
        const content = await page.getTextContent()
        const text = reconstructPageText(content.items as readonly PdfTextItemLike[])
        if (text) {
          pages.push(pageCount > 1 ? `--- Page ${pageNo} ---\n${text}` : text)
        }
      } finally {
        page.cleanup()
      }
    }
    return { pageCount, text: pages.join('\n\n').trim() }
  } finally {
    await doc?.cleanup().catch(() => {})
    await loadingTask?.destroy().catch(() => {})
  }
}
