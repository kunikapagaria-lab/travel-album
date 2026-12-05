/**
 * Going back from a trip to the deck plays the card's opening in reverse. The
 * trip page notes which trip it is leaving; the deck picks that up as it appears.
 */

/** If the deck has not appeared by then, the note is dropped. */
const KEEP_MS = 3000

let leaving: string | null = null
let timer: number | undefined

export const returningTrip = () => leaving

export function noteReturn(tripId: string) {
  leaving = tripId
  window.clearTimeout(timer)
  timer = window.setTimeout(clearReturn, KEEP_MS)
}

export function clearReturn() {
  leaving = null
  window.clearTimeout(timer)
}
