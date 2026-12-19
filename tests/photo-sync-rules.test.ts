import { describe, expect, it } from 'vitest'
import {
  backoffMs,
  backupLabel,
  gbText,
  isFull,
  nextWake,
  pickRunnable,
  quotaSummary,
  type RuleRow,
  spaceLeft,
  usageWarning,
  waitingText,
} from '../src/lib/photo-sync-rules.js'

const GB = 1024 ** 3
const row = (over: Partial<RuleRow> & { id?: string }): RuleRow & { id: string } => ({
  id: over.id ?? 'r',
  seq: 1,
  photoId: 'p',
  tripId: 't',
  kind: 'upload',
  nextTry: 0,
  blocked: false,
  ...over,
})

describe('backoffMs (AC-3)', () => {
  it('grows and stops at 5 minutes', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([2000, 4000, 8000, 16000])
    expect(backoffMs(20)).toBe(5 * 60_000)
    expect(backoffMs(0)).toBe(2000)
  })
})

describe('pickRunnable (AC-3)', () => {
  const none = new Set<string>()
  it('runs one photo in order: its upload before its edit', () => {
    const rows = [row({ id: 'e', seq: 2, photoId: 'a', kind: 'patch' }), row({ id: 'u', seq: 1, photoId: 'a' })]
    expect(pickRunnable(rows, 0, none, new Map()).map((r) => r.id)).toEqual(['u'])
  })
  it('a change waiting on a retry holds back the ones behind it', () => {
    const rows = [row({ id: 'u', seq: 1, photoId: 'a', nextTry: 100 }), row({ id: 'e', seq: 2, photoId: 'a', kind: 'patch' })]
    expect(pickRunnable(rows, 50, none, new Map())).toEqual([])
    expect(pickRunnable(rows, 100, none, new Map()).map((r) => r.id)).toEqual(['u'])
  })
  it('skips photos already being sent and blocked uploads', () => {
    const rows = [row({ id: 'a', photoId: 'a' }), row({ id: 'b', photoId: 'b', blocked: true }), row({ id: 'c', photoId: 'c' })]
    expect(pickRunnable(rows, 0, new Set(['a']), new Map()).map((r) => r.id)).toEqual(['c'])
  })
  it('sends edits and deletes first, then uploads of the newest trip first', () => {
    const rows = [
      row({ id: 'old', seq: 1, photoId: 'o', tripId: 'old' }),
      row({ id: 'new', seq: 2, photoId: 'n', tripId: 'new' }),
      row({ id: 'del', seq: 3, photoId: 'd', kind: 'delete' }),
    ]
    const rank = new Map([
      ['old', 1],
      ['new', 2],
    ])
    expect(pickRunnable(rows, 0, none, rank).map((r) => r.id)).toEqual(['del', 'new', 'old'])
  })
})

describe('nextWake', () => {
  it('is the soonest future retry that is not blocked', () => {
    const rows = [row({ nextTry: 500 }), row({ id: 'b', nextTry: 300 }), row({ id: 'c', nextTry: 100, blocked: true }), row({ id: 'd', nextTry: 10 })]
    expect(nextWake(rows, 50)).toBe(300)
    expect(nextWake([], 0)).toBeNull()
  })
})

describe('space (AC-11 to AC-15)', () => {
  const usage = (bytes: number) => ({ bytes, cap: 3 * GB, warnAt: 2.4 * GB })
  it('counts what is waiting here against the room left', () => {
    expect(spaceLeft(usage(2 * GB), 0.5 * GB)).toBe(0.5 * GB)
    expect(spaceLeft(null, 100)).toBeNull()
  })
  it('is full at or past zero; unknown never blocks', () => {
    expect(isFull(0)).toBe(true)
    expect(isFull(-5)).toBe(true)
    expect(isFull(1)).toBe(false)
    expect(isFull(null)).toBe(false)
  })
  it('warns from 80% with the plain wording, and not below', () => {
    expect(usageWarning(usage(2.39 * GB))).toBeNull()
    expect(usageWarning(usage(2.4 * GB))).toBe("You've used 2.4 GB of 3 GB")
    expect(usageWarning(null)).toBeNull()
  })
  it('writes sizes in GB', () => {
    expect(gbText(3 * GB)).toBe('3 GB')
    expect(gbText(12.4 * GB)).toBe('12 GB')
  })
})

describe('wording', () => {
  it('counts waiting photos', () => {
    expect(waitingText(1)).toBe('1 waiting to upload')
    expect(waitingText(12)).toBe('12 waiting to upload')
  })
  it('says what happened to one photo (AC-3, AC-15)', () => {
    expect(backupLabel({ sync: 'ready' })).toBe('Backed up')
    expect(backupLabel({})).toBe('Waiting to upload')
    expect(backupLabel({ sync: 'local', syncError: 'quota' })).toBe('Not backed up, cloud space full')
    expect(backupLabel({ syncError: 'rejected' })).toBe('Not backed up')
  })
  it('summarises a batch stopped by the limit (AC-13)', () => {
    expect(quotaSummary(3, 4)).toBe('Your cloud space is full. Added 3, 4 not added.')
  })
})
