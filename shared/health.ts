import { z } from 'zod'

export const healthResponse = z.object({
  ok: z.boolean(),
  version: z.string(),
  db: z.enum(['up', 'down']),
  /** Only when the database is down: the kind of error, never its text (which can name hosts). */
  reason: z.string().optional(),
  time: z.string(),
})
export type HealthResponse = z.infer<typeof healthResponse>
