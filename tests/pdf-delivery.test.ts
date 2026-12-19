import { describe, expect, it, vi } from 'vitest'
import { deliverPdf, type DeliveryEnv } from '../src/lib/pdf-delivery.js'

const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })

function env(over: Partial<DeliveryEnv> = {}): DeliveryEnv & { save: ReturnType<typeof vi.fn> } {
  return { save: vi.fn(), ...over } as DeliveryEnv & { save: ReturnType<typeof vi.fn> }
}

describe('AC-12: delivering the PDF', () => {
  it('opens the share sheet with a PDF file named from the trip when the device can share files', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const e = env({ canShare: () => true, share })
    expect(await deliverPdf(blob, 'kerala-trip-itinerary.pdf', e)).toBe('shared')
    const file = share.mock.calls[0]![0].files[0] as File
    expect(file.name).toBe('kerala-trip-itinerary.pdf')
    expect(file.type).toBe('application/pdf')
    expect(e.save).not.toHaveBeenCalled()
  })

  it('downloads when the browser cannot share files', async () => {
    const e = env({ canShare: () => false, share: vi.fn() })
    expect(await deliverPdf(blob, 'a.pdf', e)).toBe('saved')
    expect(e.save).toHaveBeenCalledWith(blob, 'a.pdf')
    const none = env()
    expect(await deliverPdf(blob, 'a.pdf', none)).toBe('saved')
    expect(none.save).toHaveBeenCalledOnce()
  })

  it('treats closing the share sheet as no error and does not download', async () => {
    const e = env({ canShare: () => true, share: vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError')) })
    expect(await deliverPdf(blob, 'a.pdf', e)).toBe('cancelled')
    expect(e.save).not.toHaveBeenCalled()
  })

  it('downloads instead when the sheet refuses, so the file is never lost', async () => {
    const e = env({
      canShare: () => true,
      share: vi.fn().mockRejectedValue(new DOMException('too late', 'NotAllowedError')),
    })
    expect(await deliverPdf(blob, 'a.pdf', e)).toBe('saved')
    expect(e.save).toHaveBeenCalledOnce()
  })

  it('downloads when asking if it can share throws', async () => {
    const e = env({
      canShare: () => {
        throw new Error('nope')
      },
      share: vi.fn(),
    })
    expect(await deliverPdf(blob, 'a.pdf', e)).toBe('saved')
  })
})
