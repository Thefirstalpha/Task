import { describe, expect, it } from 'vitest'
import { fitImageDataUrlForAi, type DecodedImage } from './image-resize'

function fakeImage(width: number, sizesByWidthAndQuality: Record<string, number>): DecodedImage {
  return {
    isEmpty: () => false,
    getSize: () => ({ width, height: Math.round(width * 0.75) }),
    resize: ({ width: nextWidth }) => fakeImage(nextWidth, sizesByWidthAndQuality),
    toJPEG: (quality) => Buffer.alloc(sizesByWidthAndQuality[`${width}:${quality}`] ?? 50_000, 1),
  }
}

describe('fitImageDataUrlForAi', () => {
  it('conserve intacte une image déjà sous la limite', async () => {
    const payload = Buffer.alloc(128, 7).toString('base64')
    const res = await fitImageDataUrlForAi(`data:image/png;base64,${payload}`, 1024)
    expect(res).toEqual({ mimeType: 'image/png', data: payload })
  })

  it('compresse en JPEG quand l’image dépasse la limite', async () => {
    const payload = Buffer.alloc(2000, 7).toString('base64')
    const res = await fitImageDataUrlForAi(`data:image/png;base64,${payload}`, 1024, () =>
      fakeImage(1000, { '1000:85': 800 }),
    )
    expect(res?.mimeType).toBe('image/jpeg')
    expect(Buffer.from(res?.data ?? '', 'base64').byteLength).toBe(800)
  })

  it('redimensionne progressivement si la compression JPEG seule ne suffit pas', async () => {
    const payload = Buffer.alloc(2000, 7).toString('base64')
    const res = await fitImageDataUrlForAi(`data:image/png;base64,${payload}`, 1024, () =>
      fakeImage(1000, {
        '1000:85': 1500,
        '1000:70': 1300,
        '750:80': 1200,
        '750:65': 900,
      }),
    )
    expect(res?.mimeType).toBe('image/jpeg')
    expect(Buffer.from(res?.data ?? '', 'base64').byteLength).toBe(900)
  })

  it('retourne null si l’image reste trop lourde ou est invalide', async () => {
    expect(await fitImageDataUrlForAi('not-a-data-url', 1024)).toBeNull()
    const payload = Buffer.alloc(2000, 7).toString('base64')
    const res = await fitImageDataUrlForAi(`data:image/png;base64,${payload}`, 1024, () =>
      fakeImage(1000, {
        '1000:85': 5000,
        '1000:70': 5000,
        '750:80': 5000,
        '750:65': 5000,
        '500:80': 5000,
        '500:65': 5000,
        '350:80': 5000,
        '350:65': 5000,
        '250:80': 5000,
        '250:65': 5000,
      }),
    )
    expect(res).toBeNull()
  })
})
