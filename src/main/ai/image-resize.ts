/**
 * Réduction progressive d'une image dépassant la limite des API IA (5 Mo) via Electron `nativeImage`.
 */
export const MAX_IMAGE_FOR_AI_BYTES = 5 * 1024 * 1024

export interface DecodedImage {
  isEmpty(): boolean
  getSize(): { width: number; height: number }
  resize(options: { width: number }): DecodedImage
  toJPEG(quality: number): Buffer
}

export type ImageDecoder = (bytes: Buffer) => Promise<DecodedImage> | DecodedImage

async function defaultImageDecoder(bytes: Buffer): Promise<DecodedImage> {
  const { nativeImage } = await import('electron')
  return nativeImage.createFromBuffer(bytes)
}

/**
 * Parse une data URL d'image et, si elle dépasse `maxBytes`, tente de la compresser en JPEG
 * puis de la redimensionner progressivement pour rester sous la limite.
 */
export async function fitImageDataUrlForAi(
  dataUrl: string,
  maxBytes: number = MAX_IMAGE_FOR_AI_BYTES,
  decode: ImageDecoder = defaultImageDecoder,
): Promise<{ mimeType: string; data: string } | null> {
  const match = /^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl)
  if (!match?.[1] || !match[2]) return null

  const rawBytes = Buffer.from(match[2], 'base64')
  if (rawBytes.byteLength === 0) return null
  if (rawBytes.byteLength <= maxBytes) {
    return { mimeType: match[1].toLowerCase(), data: match[2] }
  }

  let image: DecodedImage
  try {
    image = await decode(rawBytes)
  } catch {
    return null
  }
  if (image.isEmpty()) return null

  for (const quality of [85, 70]) {
    const jpeg = image.toJPEG(quality)
    if (jpeg.byteLength > 0 && jpeg.byteLength <= maxBytes) {
      return { mimeType: 'image/jpeg', data: jpeg.toString('base64') }
    }
  }

  const { width } = image.getSize()
  if (width <= 0) return null

  for (const scale of [0.75, 0.5, 0.35, 0.25]) {
    const resized = image.resize({ width: Math.max(1, Math.round(width * scale)) })
    for (const quality of [80, 65]) {
      const jpeg = resized.toJPEG(quality)
      if (jpeg.byteLength > 0 && jpeg.byteLength <= maxBytes) {
        return { mimeType: 'image/jpeg', data: jpeg.toString('base64') }
      }
    }
  }

  return null
}
