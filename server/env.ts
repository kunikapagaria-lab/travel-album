import { z } from 'zod'

/**
 * Server configuration, validated once at startup.
 * Add each variable here only when the feature that needs it is built
 * (Better Auth, Google, R2 come with their features).
 * Secrets live only here, never in VITE_ variables.
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    MONGODB_URI: z.string().startsWith('mongodb', 'must be a MongoDB connection string'),
    MONGODB_DB: z.string().min(1),
    // Sign in (spec 0004)
    BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 random characters (openssl rand -base64 32)'),
    BETTER_AUTH_URL: z.url('must be the browser facing origin, e.g. http://localhost:5173'),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    // Place photos (spec 0008). Optional: without it every cover stays a gradient.
    UNSPLASH_ACCESS_KEY: z.string().min(1).optional(),
    // Itinerary reading with Gemini's free tier (spec 0026). Optional: without a key the import says it is not set up.
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
    // Daily reads per person and across everyone, so a shared free quota is not used up by one person.
    AI_READS_PER_USER_DAY: z.coerce.number().int().min(1).default(5),
    AI_READS_PER_DAY: z.coerce.number().int().min(1).default(100),
  })
  .refine((e) => !!e.GOOGLE_CLIENT_ID === !!e.GOOGLE_CLIENT_SECRET, {
    message: 'set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither',
    path: ['GOOGLE_CLIENT_ID'],
  })

export type Env = z.infer<typeof envSchema>

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`).join('\n')
    throw new Error(
      `Missing or invalid server environment variables:\n${problems}\n` +
        'Copy .env.example to .env and fill it in (or set them in Vercel).',
    )
  }
  return parsed.data
}

export const env = loadEnv()

/** Google sign in is offered only when both keys are set (spec 0004, AC-5). */
export const googleSignIn = !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
