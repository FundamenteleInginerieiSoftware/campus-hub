import { describe, expect, it } from 'vitest'
import { parseSseChunk, type LiveEvent } from './live.ts'

describe('parseSseChunk', () => {
  it('parses a normal notification event frame', () => {
    const payload: LiveEvent = {
      type: 'NOTIFICATION',
      title: 'Booking moved',
      message: 'Your Rigol DS1054Z #1 booking was moved to #2.',
      at: '2026-12-06T10:15:00',
    }
    const chunk = `event: notification\ndata: ${JSON.stringify(payload)}\n\n`

    const result = parseSseChunk(chunk)

    expect(result.events).toEqual([payload])
    expect(result.rest).toBe('')
  })

  it('buffers an incomplete frame split across two network chunks and parses it once completed', () => {
    const payload: LiveEvent = {
      type: 'NOTIFICATION',
      title: 'Admin message',
      message: 'Please return the oscilloscope by 18:00.',
      at: '2026-12-06T12:00:00',
    }
    const full = `event: notification\ndata: ${JSON.stringify(payload)}\n\n`
    const splitAt = Math.floor(full.length / 2)

    const first = parseSseChunk(full.slice(0, splitAt))
    expect(first.events).toEqual([])
    expect(first.rest).toBe(full.slice(0, splitAt))

    const second = parseSseChunk(first.rest + full.slice(splitAt))
    expect(second.events).toEqual([payload])
    expect(second.rest).toBe('')
  })

  it('ignores SSE comment lines such as :connected', () => {
    const result = parseSseChunk(':connected\n\n: some server comment\n\n')

    expect(result.events).toEqual([])
    expect(result.rest).toBe('')
  })

  it('ignores :hb heartbeat frames even when interleaved with a real notification', () => {
    const payload: LiveEvent = {
      type: 'NOTIFICATION',
      title: 'Equipment reassigned',
      message: 'Moved to a same-model substitute.',
      at: '2026-12-06T14:30:00',
    }
    const chunk = `:hb\n\nevent: notification\ndata: ${JSON.stringify(payload)}\r\n\r\n:hb\n\n`

    const result = parseSseChunk(chunk)

    expect(result.events).toEqual([payload])
    expect(result.rest).toBe('')
  })

  it('skips malformed JSON frames without breaking subsequent valid frames', () => {
    const valid: LiveEvent = {
      type: 'NOTIFICATION',
      title: 'Valid event',
      message: 'Delivered cleanly.',
      at: '2026-12-06T15:00:00',
    }
    const chunk = `data: {not-json}\n\ndata: ${JSON.stringify(valid)}\n\n`

    const result = parseSseChunk(chunk)

    expect(result.events).toEqual([valid])
    expect(result.rest).toBe('')
  })
})
