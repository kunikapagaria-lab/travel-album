import { z } from 'zod'

export const healthResponse = z.object({
  ok: z.boolean(),
  version: z.string(),
  db: z.enum(['up', 'down']),
  time: z.string(),
})
export type HealthResponse = z.infer<typeof healthResponse>
