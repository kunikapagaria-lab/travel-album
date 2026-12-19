import { describe, expect, it } from 'vitest'
import {
  attachChoices,
  checkPick,
  choosePhotoDay,
  cleanCaption,
  defaultCover,
  endSortKey,
  groupSections,
  isDuplicate,
  jpgName,
  keyBetween,
  linkAfterMove,
  modifiedDay,
  newSortKey,
  parseExifDate,
  renumbered,
  storageLine,
  summaryText,
  wallTime,
  type BatchResult,
  type LinkOption,
} from '../src/lib/album-rules.js'

interface TestPhoto {
  id: string
  day: string | null
  sortKey: number
  favorite: boolean
  [k: string]: unknown
}

const photo = (id: string, over: Partial<TestPhoto> = {}): TestPhoto => ({
  id,
  userId: 'u1',
  tripId: 't1',
  day: '2026-03-02',
  itemId: null,
  bookingId: null,
  width: 10,
  height: 10,
  takenAt: null,
  addedAt: '2026-03-02T00:00:00.000Z',
  caption: '',
  favorite: false,
  sortKey: 1,
  fileName: `${id}.jpg`,
  fileSize: 100,
  fileModified: 1,
  ...over,
})

describe('day choice (AC-9)', () => {
  it('uses the context day before the date taken', () => {
    expect(choosePhotoDay({ contextDay: '2026-03-05', takenAt: '2026-03-02T10:00:00', fileModified: 0 })).toBe(
      '2026-03-05',
    )
  })
  it('reads the date taken as written', () => {
    expect(choosePhotoDay({ contextDay: null, takenAt: '2026-03-02T23:50:00', fileModified: 0 })).toBe('2026-03-02')
  })
  it('falls back to the file date, then to no day', () => {
    const ms = new Date(2026, 2, 9, 12, 0, 0).getTime()
    expect(choosePhotoDay({ contextDay: null, takenAt: null, fileModified: ms })).toBe('2026-03-09')
    expect(choosePhotoDay({ contextDay: null, takenAt: null, fileModified: 0 })).toBeNull()
    expect(modifiedDay(Number.NaN)).toBeNull()
  })
  it('reads the date inside a photo', () => {
    expect(parseExifDate('2026:03:02 10:15:00')).toBe('2026-03-02T10:15:00')
    expect(parseExifDate('2026-03-02T10:15:00.000')).toBe('2026-03-02T10:15:00')
    expect(parseExifDate('0000:00:00 00:00:00')).toBeNull()
    expect(parseExifDate('2026:13:02 10:15:00')).toBeNull()
    expect(parseExifDate(undefined)).toBeNull()
    expect(parseExifDate(new Date(2026, 0, 5, 7, 8, 9))).toBe('2026-01-05T07:08:09')
  })
  it('writes a clock without a zone', () => {
    expect(wallTime(new Date(2026, 0, 5, 7, 8, 9))).toBe('2026-01-05T07:08:09')
    expect(wallTime(new Date('nope'))).toBeNull()
  })
})

describe('order (AC-4, AC-17)', () => {
  it('orders by the time taken, undated photos by add time', () => {
    const taken = newSortKey('2026-03-02T10:00:00', 0, 0)
    const added = newSortKey(null, Date.parse('2026-12-02T00:00:00Z'), 3)
    expect(taken).toBeLessThan(added)
    expect(newSortKey(null, 5000, 2)).toBe(5002)
  })
  it('puts a moved photo at the end of the day', () => {
    expect(endSortKey([10, 50, 20], 0)).toBe(1050)
    expect(endSortKey([], 77)).toBe(77)
  })
  it('finds a number between neighbours and asks to renumber when the gap is gone', () => {
    expect(keyBetween(10, 20)).toEqual({ key: 15, renumber: false })
    expect(keyBetween(null, 20)).toEqual({ key: -980, renumber: false })
    expect(keyBetween(20, null)).toEqual({ key: 1020, renumber: false })
    expect(keyBetween(20, 20.5).renumber).toBe(true)
    expect(keyBetween(null, null).renumber).toBe(false)
  })
  it('renumbers in steps of 1000', () => {
    const m = renumbered([photo('b', { sortKey: 5 }), photo('a', { sortKey: 5 }), photo('c', { sortKey: 1 })])
    expect([m.get('c'), m.get('a'), m.get('b')]).toEqual([1000, 2000, 3000])
  })
})

describe('duplicates and limits (AC-8, AC-12)', () => {
  const file = { fileName: 'a.jpg', fileSize: 10, fileModified: 5 }
  it('needs the same name, size and modified time', () => {
    expect(isDuplicate([file], { ...file })).toBe(true)
    expect(isDuplicate([file], { ...file, fileSize: 11 })).toBe(false)
    expect(isDuplicate([file], { ...file, fileModified: 6 })).toBe(false)
  })
  it('refuses a pick over 100', () => {
    expect(checkPick(100).ok).toBe(true)
    expect(checkPick(101)).toEqual({ ok: false, message: 'Pick up to 100 photos at a time' })
  })
  it('trims and limits a caption', () => {
    expect(cleanCaption('  hi  ')).toBe('hi')
    expect(cleanCaption('x'.repeat(600))).toHaveLength(500)
  })
})

describe('sections (AC-3, AC-26)', () => {
  const ps = [
    photo('a', { day: '2026-03-01', sortKey: 2 }),
    photo('b', { day: '2026-03-01', sortKey: 1, favorite: true }),
    photo('c', { day: '2026-02-20' }),
    photo('d', { day: null }),
    photo('e', { day: '2026-03-03' }),
  ]
  it('lists every trip day, with outside photos on top', () => {
    const s = groupSections(ps, '2026-03-01', '2026-03-03')
    expect(s.outside.map((p) => p.id).sort()).toEqual(['c', 'd'])
    expect(s.days.map((d) => d.number)).toEqual([1, 2, 3])
    expect(s.days[0]!.photos.map((p) => p.id)).toEqual(['b', 'a'])
    expect(s.days[1]!.photos).toEqual([])
  })
  it('keeps only favorites and hides empty days with the chip on', () => {
    const s = groupSections(ps, '2026-03-01', '2026-03-03', true)
    expect(s.days.map((d) => d.day)).toEqual(['2026-03-01'])
    expect(s.outside).toEqual([])
  })
  it('shows photos outside the dates when the trip dates shrink', () => {
    expect(groupSections(ps, '2026-03-01', '2026-03-01').outside.map((p) => p.id)).toContain('e')
  })
})

describe('attach (AC-16)', () => {
  const opts: LinkOption[] = [
    { kind: 'item', id: 'i1', title: 'Fort', startDay: '2026-03-01', endDay: null },
    { kind: 'booking', id: 'b1', title: 'Hotel', startDay: '2026-03-01', endDay: '2026-03-04' },
    { kind: 'item', id: 'i2', title: 'Someday', startDay: null, endDay: null },
  ]
  it('offers what covers the photo day', () => {
    expect(attachChoices(opts, '2026-03-03').map((o) => o.id)).toEqual(['b1'])
    expect(attachChoices(opts, '2026-03-01').map((o) => o.id)).toEqual(['i1', 'b1'])
    expect(attachChoices(opts, null)).toEqual([])
  })
  it('drops the link when the new day is not covered', () => {
    const link = { itemId: 'i1', bookingId: null }
    expect(linkAfterMove(link, opts, '2026-03-01')).toEqual(link)
    expect(linkAfterMove(link, opts, '2026-03-02')).toEqual({ itemId: null, bookingId: null })
    expect(linkAfterMove({ itemId: null, bookingId: 'b1' }, opts, '2026-03-04').bookingId).toBe('b1')
  })
})

describe('cover, names and text', () => {
  it('picks the first favorite, else the first photo', () => {
    expect(defaultCover([photo('a', { sortKey: 1 }), photo('b', { sortKey: 2, favorite: true })])?.id).toBe('b')
    expect(defaultCover([photo('a', { sortKey: 2 }), photo('b', { sortKey: 1 })])?.id).toBe('b')
    expect(defaultCover([])).toBeNull()
  })
  it('names a copy with .jpg', () => {
    expect(jpgName('IMG_001.HEIC')).toBe('IMG_001.jpg')
    expect(jpgName('.png')).toBe('photo.jpg')
  })
  it('words the storage line (AC-13)', () => {
    const gb = 1024 ** 3
    expect(storageLine({ count: 124, used: 86 * 1024 ** 2, quota: 4 * gb, persisted: true })).toEqual({
      size: '124 photos on this device, 86 MB of about 4.0 GB used',
      protection: 'Storage is protected',
    })
    expect(storageLine({ count: 1, used: null, quota: null, persisted: false })).toEqual({
      size: '1 photo on this device',
      protection: 'Not protected: your browser may clear it',
    })
    expect(storageLine({ count: 0, used: null, quota: null, persisted: null }).protection).toBeNull()
  })
  it('words the summaries (AC-11, AC-14)', () => {
    const base: BatchResult = {
      added: 38,
      duplicates: 2,
      unreadable: [
        { name: 'x', reason: 'r' },
        { name: 'y', reason: 'r' },
      ],
      notAdded: 0,
      stoppedFull: false,
      stoppedByUser: false,
    }
    expect(summaryText(base)).toBe("Added 38, skipped 2 duplicates, 2 couldn't be read")
    expect(summaryText({ ...base, added: 12, notAdded: 28, stoppedFull: true })).toBe(
      'Storage is full. Added 12, 28 not added.',
    )
  })
})
