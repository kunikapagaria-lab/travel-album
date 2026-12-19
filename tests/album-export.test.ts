import { describe, expect, it } from 'vitest'
import { buildPart, ExportError, type ExportPlan } from '../src/lib/export-build.js'
import { planParts, type ExportPhoto } from '../src/lib/export-rules.js'

/** Spec 0017: building a part from plain values, with the stored images read through a fake reader. */

const MB = 1024 * 1024

function photo(id: string, over: Partial<ExportPhoto> = {}): ExportPhoto {
  return {
    id,
    day: '2026-03-12',
    itemId: null,
    bookingId: null,
    width: 100,
    height: 100,
    takenAt: null,
    addedAt: '2026-12-01T10:00:00.000Z',
    caption: '',
    favorite: false,
    sortKey: Number(id),
    fileName: `IMG_${id}.HEIC`,
    ...over,
  }
}

function planOf(photos: ExportPhoto[], sizes = new Map<string, number>(), limit?: number): ExportPlan {
  const album = { tripName: 'Rome: 2026', startDay: '2026-03-10', endDay: '2026-03-20', coverPhotoId: null }
  return {
    userId: 'u1',
    tripId: 't1',
    album,
    photos,
    parts: planParts(photos, sizes, album.startDay, album.endDay, limit),
  }
}

/** Reads the file names out of a ZIP's central directory. */
async function namesIn(blob: Blob): Promise<string[]> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  let eocd = bytes.length - 22
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--
  expect(eocd).toBeGreaterThanOrEqual(0)
  const count = view.getUint16(eocd + 10, true)
  let at = view.getUint32(eocd + 16, true)
  const names: string[] = []
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50)
    const n = view.getUint16(at + 28, true)
    const extra = view.getUint16(at + 30, true)
    const comment = view.getUint16(at + 32, true)
    names.push(new TextDecoder().decode(bytes.slice(at + 46, at + 46 + n)))
    at += 46 + n + extra + comment
  }
  return names
}

const image = (text: string) => new Blob([text], { type: 'image/jpeg' })

describe('buildPart', () => {
  it('builds one ZIP with day folders, the photos and the three text files (AC-4 to AC-8)', async () => {
    const plan = planOf([photo('1'), photo('2'), photo('3', { day: null })])
    const progress: number[] = []
    const built = await buildPart(plan, plan.parts[0]!, {
      read: async (id) => image(`image ${id}`),
      onProgress: (done) => progress.push(done),
    })
    expect(built.fileName).toBe('Rome 2026 album.zip')
    expect(built.skipped).toEqual([])
    expect((await namesIn(built.blob)).sort()).toEqual(
      [
        'Rome 2026/Day 03 - 2026-03-12/001_IMG_1.jpg',
        'Rome 2026/Day 03 - 2026-03-12/002_IMG_2.jpg',
        'Rome 2026/Other photos/001_IMG_3.jpg',
        'Rome 2026/index.html',
        'Rome 2026/captions.txt',
        'Rome 2026/manifest.json',
      ].sort(),
    )
    expect(progress).toEqual([0, 1, 2, 3])
  })

  it('copies the stored image bytes untouched', async () => {
    const plan = planOf([photo('1')])
    const built = await buildPart(plan, plan.parts[0]!, { read: async () => image('exact-bytes-123') })
    const text = new TextDecoder('latin1').decode(new Uint8Array(await built.blob.arrayBuffer()))
    expect(text).toContain('exact-bytes-123')
  })

  it('leaves out a photo whose image cannot be read, names it, and lists it nowhere (AC-17)', async () => {
    const plan = planOf([photo('1'), photo('2', { caption: 'gone' })])
    const built = await buildPart(plan, plan.parts[0]!, { read: async (id) => (id === '2' ? null : image('x')) })
    expect(built.skipped).toEqual(['IMG_2.HEIC'])
    const names = await namesIn(built.blob)
    expect(names).not.toContain('Rome 2026/Day 03 - 2026-03-12/002_IMG_2.jpg')
    const raw = new TextDecoder().decode(new Uint8Array(await built.blob.arrayBuffer()))
    expect(raw).not.toContain('"caption": "gone"')
  })

  it('stops with nothing built when cancelled (AC-13, AC-18)', async () => {
    const plan = planOf([photo('1'), photo('2')])
    const controller = new AbortController()
    await expect(
      buildPart(plan, plan.parts[0]!, {
        signal: controller.signal,
        read: async () => {
          controller.abort()
          return image('x')
        },
      }),
    ).rejects.toMatchObject({ kind: 'cancelled' })
  })

  it('reports a failure while reading as one error with no file (AC-18)', async () => {
    const plan = planOf([photo('1')])
    const error = await buildPart(plan, plan.parts[0]!, {
      read: async () => {
        throw new RangeError('Array buffer allocation failed')
      },
    }).catch((e) => e)
    expect(error).toBeInstanceOf(ExportError)
    expect(error.kind).toBe('room')
  })

  it('names the parts and puts the part number in the text files (AC-11)', async () => {
    const two = [photo('1'), photo('2', { day: '2026-03-13' })]
    const plan = planOf(
      two,
      new Map([
        ['1', 400 * MB],
        ['2', 400 * MB],
      ]),
      500 * MB,
    )
    expect(plan.parts).toHaveLength(2)
    const built = await buildPart(plan, plan.parts[1]!, { read: async () => image('x') })
    expect(built.fileName).toBe('Rome 2026 album part 2 of 2.zip')
    const names = await namesIn(built.blob)
    expect(names).toContain('Rome 2026/index part 2.html')
    expect(names).toContain('Rome 2026/captions part 2.txt')
    expect(names).toContain('Rome 2026/manifest part 2.json')
    expect(names).toContain('Rome 2026/Day 04 - 2026-03-13/001_IMG_2.jpg')
  })
})
