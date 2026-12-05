import { describe, expect, it } from 'vitest'
import { wheelIndex, wheelPose, wheelScrollTop, WHEEL_ITEM, WHEEL_VISIBLE } from '../src/lib/trip-wheel.js'

describe('trip wheel geometry', () => {
  it('puts the chosen name in the middle, biggest and fully visible', () => {
    const p = wheelPose(0)
    expect(p.x).toBeCloseTo(0)
    expect(p.y).toBeCloseTo(0)
    expect(p.angle).toBe(0)
    expect(p.opacity).toBe(1)
    expect(p.scale).toBeGreaterThan(wheelPose(1).scale)
  })
  it('curves names away from the middle, mirrored above and below, tilting outward', () => {
    const up = wheelPose(-2)
    const down = wheelPose(2)
    expect(up.x).toBeCloseTo(down.x)
    expect(up.y).toBeCloseTo(-down.y)
    expect(up.x).toBeLessThan(0)
    expect(up.angle).toBeLessThan(0)
    expect(down.angle).toBeGreaterThan(0)
  })
  it('hides names too far from the middle', () => {
    expect(wheelPose(WHEEL_VISIBLE + 0.1).opacity).toBe(0)
    expect(wheelPose(-(WHEEL_VISIBLE + 0.1)).opacity).toBe(0)
  })
  it('maps scroll position to a row, kept inside the list', () => {
    expect(wheelIndex(0, 3)).toBe(0)
    expect(wheelIndex(WHEEL_ITEM * 1.4, 3)).toBe(1)
    expect(wheelIndex(WHEEL_ITEM * 10, 3)).toBe(2)
    expect(wheelIndex(100, 0)).toBe(0)
    expect(wheelScrollTop(2)).toBe(WHEEL_ITEM * 2)
  })
})
