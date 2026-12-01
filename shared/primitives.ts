import { z } from 'zod'

/** Text caps from spec 0002. */
export const CAPS = {
  name: 120,
  short: 60,
  listText: 200,
  fileName: 200,
  address: 300,
  notes: 5000,
  categoryName: 40,
  section: 40,
  caption: 500,
} as const

/** App record ID: a UUID made on the device (UUIDv7 recommended, spec 0001). */
export const uuid = z.uuid()

/** Better Auth user ID, always handled as a string (spec 0002, conventions). */
export const userId = z.string().min(1).max(64)

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** A calendar day in India time, `YYYY-MM-DD`, and a real date. */
export const day = z
  .string()
  .regex(DAY_RE, 'must be a day in YYYY-MM-DD form')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
  }, 'must be a real date')

const MOMENT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** An exact moment as `Date.prototype.toISOString()` output, so string order is time order. */
export const moment = z
  .string()
  .regex(MOMENT_RE, 'must be a UTC ISO time like 2026-12-20T03:30:00.000Z')
  .refine((s) => !Number.isNaN(Date.parse(s)), 'must be a real time')

export const text = (max: number) => z.string().max(max)
export const requiredText = (max: number) => z.string().trim().min(1).max(max)

/** A place. Only `name` is ever public. Maps opens by pin if set, else by searching name and address. */
export const place = z
  .object({
    name: requiredText(CAPS.name),
    address: text(CAPS.address).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    mapsUrl: z.url().optional(),
  })
  .refine((p) => (p.lat === undefined) === (p.lng === undefined), {
    message: 'lat and lng must both be set or both be empty',
    path: ['lat'],
  })
export type Place = z.infer<typeof place>

/** Fields every shared record carries. Set by the server. */
export const authorship = {
  createdAt: moment,
  updatedAt: moment,
  createdBy: userId,
  updatedBy: userId,
}
