import { describe, expect, it } from 'vitest'
import { BOOKING_NOT_FOUND, FILE_ID_TAKEN, TRIP_NOT_FOUND } from '../shared/errors.js'
import {
  FILE_STUCK_TRIES,
  filesWaitingText,
  nextFileWake,
  outcomeOf,
  pickNextFile,
  signOutBody,
  type FileRuleRow,
} from '../src/lib/file-outbox-rules.js'
import { backoffMs } from '../src/lib/photo-sync-rules.js'

const row = (id: string, over: Partial<FileRuleRow> = {}): FileRuleRow => ({
  id,
  tripId: 't1',
  createdAt: 1,
  state: 'waiting',
  nextTry: 0,
  ...over,
})

describe('pickNextFile', () => {
  it('takes the oldest due file', () => {
    const rows = [row('b', { createdAt: 2 }), row('a', { createdAt: 1 })]
    expect(pickNextFile(rows, 100, new Set(), false)?.id).toBe('a')
  })
  it('holds a file while its trip still has changes waiting', () => {
    const rows = [row('a'), row('b', { tripId: 't2', createdAt: 2 })]
    expect(pickNextFile(rows, 100, new Set(['t1']), false)?.id).toBe('b')
    expect(pickNextFile([row('a')], 100, new Set(['t1']), false)).toBeNull()
  })
  it('skips failed files and files not yet due', () => {
    expect(pickNextFile([row('a', { state: 'failed' }), row('b', { nextTry: 500 })], 100, new Set(), false)).toBeNull()
  })
  it('sends one at a time', () => {
    expect(pickNextFile([row('a')], 100, new Set(), true)).toBeNull()
  })
})

describe('nextFileWake', () => {
  it('is the soonest retry time, or null', () => {
    expect(nextFileWake([row('a', { nextTry: 900 }), row('b', { nextTry: 400 })], 100)).toBe(400)
    expect(nextFileWake([row('a')], 100)).toBeNull()
    expect(nextFileWake([row('a', { state: 'failed', nextTry: 900 })], 100)).toBeNull()
  })
})

describe('outcomeOf', () => {
  it('retries with a growing wait when there is no signal', () => {
    expect(outcomeOf({ network: true }, 1, 1000)).toEqual({ kind: 'retry', nextTry: 1000 + backoffMs(1) })
    expect(outcomeOf({ network: true }, 3, 1000)).toEqual({ kind: 'retry', nextTry: 1000 + backoffMs(3) })
  })
  it('stops after too many tries and shows why', () => {
    expect(outcomeOf({ network: true }, FILE_STUCK_TRIES, 0).kind).toBe('failed')
    expect(outcomeOf({ network: false, status: 503, message: 'Down' }, FILE_STUCK_TRIES, 0)).toEqual({
      kind: 'failed',
      message: 'Down',
    })
  })
  it('retries a server error', () => {
    expect(outcomeOf({ network: false, status: 500 }, 1, 0).kind).toBe('retry')
    expect(outcomeOf({ network: false, status: 429 }, 1, 0).kind).toBe('retry')
  })
  it('counts a file id the server already holds as done', () => {
    expect(outcomeOf({ network: false, status: 409, message: FILE_ID_TAKEN }, 1, 0)).toEqual({ kind: 'done' })
  })
  it('drops a file whose booking or trip is gone', () => {
    expect(outcomeOf({ network: false, status: 404, message: BOOKING_NOT_FOUND }, 1, 0).kind).toBe('drop')
    expect(outcomeOf({ network: false, status: 404, message: TRIP_NOT_FOUND }, 1, 0).kind).toBe('drop')
    expect(outcomeOf({ network: false, status: 403, message: 'No' }, 1, 0).kind).toBe('drop')
  })
  it('fails at once on a refusal that waiting cannot fix', () => {
    expect(outcomeOf({ network: false, status: 409, message: 'Too many files' }, 1, 0)).toEqual({
      kind: 'failed',
      message: 'Too many files',
    })
    expect(outcomeOf({ network: false, status: 400, message: 'Too big' }, 1, 0).kind).toBe('failed')
  })
})

describe('texts', () => {
  it('counts files', () => {
    expect(filesWaitingText(1)).toBe('1 file waiting')
    expect(filesWaitingText(3)).toBe('3 files waiting')
  })
  it('warns about changes and files on sign out', () => {
    expect(signOutBody(0, 0)).not.toMatch(/lost/)
    expect(signOutBody(1, 0)).toMatch(/^1 change hasn't reached/)
    expect(signOutBody(0, 2)).toMatch(/^2 files haven't reached/)
    expect(signOutBody(2, 1)).toMatch(/^2 changes and 1 file haven't reached/)
  })
})
