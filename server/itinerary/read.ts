import { MongoServerError } from 'mongodb'
import {
  checkReading,
  itineraryPrompt,
  modelReply,
  redactItineraryText,
  type ItineraryReading,
  type ReadItineraryInput,
} from '../../shared/itinerary-read.js'
import { todayIst } from '../../shared/time.js'
import { aiUsage } from '../collections.js'
import { env } from '../env.js'
import { ApiError } from '../errors.js'

/**
 * Reads an itinerary with Gemini's free tier (spec 0026). The key stays here, on the server. The text is cleaned
 * of personal lines again (never trust the phone), each person and the whole app have a daily cap so the shared
 * free quota lasts, and the answer is checked against the text before it is returned. The text is never logged.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'
const TIMEOUT_MS = 40_000

const keys = (userId: string, day: string) => ({ user: `user:${userId}:${day}`, all: `all:${day}` })

/** Takes one read from a counter; false when the cap is already reached. */
async function take(id: string, cap: number): Promise<boolean> {
  const expiresAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
  try {
    await aiUsage.updateOne(
      { _id: id, count: { $lt: cap } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true },
    )
    return true
  } catch (e) {
    // The counter exists and is at its cap, so the upsert tried to make a second one.
    if (e instanceof MongoServerError && e.code === 11000) return false
    throw e
  }
}

const give = (id: string) => aiUsage.updateOne({ _id: id }, { $inc: { count: -1 } }).catch(() => undefined)

export async function readItinerary(userId: string, input: ReadItineraryInput): Promise<ItineraryReading> {
  const apiKey = env.GEMINI_API_KEY
  if (!apiKey) throw new ApiError('unavailable', "Reading an itinerary isn't set up yet")

  const text = redactItineraryText(input.text)
  if (text.length < 20) throw new ApiError('validation_error', 'There is no itinerary text to read', { text: 'Empty' })

  const id = keys(userId, todayIst())
  if (!(await take(id.user, env.AI_READS_PER_USER_DAY))) {
    throw new ApiError(
      'rate_limited',
      `You've used your ${env.AI_READS_PER_USER_DAY} itinerary reads for today. Try again tomorrow.`,
    )
  }
  if (!(await take(id.all, env.AI_READS_PER_DAY))) {
    await give(id.user)
    throw new ApiError('rate_limited', "Today's itinerary reading is used up for everyone. Try again tomorrow.")
  }
  const refund = async () => {
    await give(id.user)
    await give(id.all)
  }

  // Gemini answers 503 when it is busy, usually for a moment: try again a couple of times before giving up.
  const send = () =>
    fetch(`${ENDPOINT}/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: itineraryPrompt(input, text) }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 32768 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  let res: Response
  try {
    res = await send()
    for (let retry = 0; retry < 2 && res.status === 503; retry++) {
      await new Promise((resolve) => setTimeout(resolve, 1500 * (retry + 1)))
      res = await send()
    }
  } catch {
    await refund()
    throw new ApiError('unavailable', "Couldn't reach the reader. Check your connection and try again.")
  }

  if (!res.ok) {
    await refund()
    console.error(JSON.stringify({ level: 'error', msg: 'itinerary reader failed', status: res.status }))
    if (res.status === 429) {
      throw new ApiError('rate_limited', "The reader's free limit is used up for now. Try again later or tomorrow.")
    }
    throw new ApiError(
      'unavailable',
      res.status === 503
        ? 'The reader is busy right now. Try again in a minute.'
        : "The reader isn't available right now. Try again later.",
    )
  }

  let reply: ReturnType<typeof modelReply.safeParse>
  try {
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
    reply = modelReply.safeParse(JSON.parse(body.candidates?.[0]?.content?.parts?.[0]?.text ?? ''))
  } catch {
    await refund()
    throw new ApiError('unavailable', "Couldn't make sense of this itinerary. Try again.")
  }
  if (!reply.success) {
    await refund()
    throw new ApiError('unavailable', "Couldn't make sense of this itinerary. Try again.")
  }
  return checkReading(reply.data, text, input)
}
