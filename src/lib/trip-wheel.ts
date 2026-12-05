/**
 * The geometry of the albums wheel: trip names on a half circle at the left
 * edge, each turned to point outward along the circle, the chosen one in the
 * middle and largest. Pure maths, so it can be tested alone; the component
 * only applies what this returns.
 */

/** Height of one name row, in px. */
export const WHEEL_ITEM = 64
/** Radius of the wheel, in px. */
export const WHEEL_RADIUS = 240
/** The turn between two neighbouring names, in radians. */
export const WHEEL_STEP = WHEEL_ITEM / WHEEL_RADIUS
/** Names further than this many rows from the middle are not shown. */
export const WHEEL_VISIBLE = 3.6

export interface WheelPose {
  x: number
  y: number
  /** Radians, clockwise. Names above the middle tilt up to the right. */
  angle: number
  scale: number
  opacity: number
}

/**
 * Where a name sits when it is `offset` rows from the middle (negative above).
 * `y` is relative to where the plain list would put it, so the names follow the
 * circle while the scroll stays a straight list.
 */
export function wheelPose(offset: number): WheelPose {
  const far = Math.abs(offset)
  const angle = offset * WHEEL_STEP
  return {
    x: -WHEEL_RADIUS * (1 - Math.cos(angle)),
    y: WHEEL_RADIUS * Math.sin(angle) - offset * WHEEL_ITEM,
    angle,
    // The chosen name is the biggest; it shrinks quickly as it leaves the middle.
    scale: far < 1 ? 1.9 - far * 0.9 : Math.max(0.6, 1 - (far - 1) * 0.1),
    opacity: far > WHEEL_VISIBLE ? 0 : Math.max(0, 1 - far * 0.22),
  }
}

/** The row nearest the middle for a scroll position, kept inside the list. */
export function wheelIndex(scrollTop: number, count: number): number {
  if (count <= 0) return 0
  return Math.min(count - 1, Math.max(0, Math.round(scrollTop / WHEEL_ITEM)))
}

/** Scroll position that puts row `index` in the middle. */
export const wheelScrollTop = (index: number) => index * WHEEL_ITEM
