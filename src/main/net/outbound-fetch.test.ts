import { describe, expect, it, vi } from 'vitest'

const fetchMock = vi.hoisted(() =>
  vi.fn(async () => (await Promise.resolve(), new Response('ok', { status: 200 }))),
)

vi.mock('electron', () => ({
  session: {
    fromPartition: vi.fn(() => ({ fetch: fetchMock })),
  },
}))

import { outboundFetch } from './outbound-fetch'

describe('outboundFetch', () => {
  it('délègue à session.fromPartition("outbound-http").fetch', async () => {
    const res = await outboundFetch(new URL('https://example.test/api'))
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledWith('https://example.test/api', undefined)

    await outboundFetch('https://example.test/v2')
    expect(fetchMock).toHaveBeenCalledWith('https://example.test/v2', undefined)
  })
})
