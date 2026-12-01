import { betterAuth } from 'better-auth'
import { mongodbAdapter } from 'better-auth/adapters/mongodb'
import { APIError } from 'better-auth/api'
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from '../shared/auth.js'
import { db, mongoClient } from './db.js'
import { env, googleSignIn } from './env.js'

const DAY = 60 * 60 * 24

/**
 * Better Auth (spec 0001 and 0004), created once per function instance.
 * Users, sessions, accounts and rate limit counts live in MongoDB.
 * Mounted at /api/auth/* in server/app.ts.
 */
export const auth = betterAuth({
  appName: 'Trip Album',
  baseURL: env.BETTER_AUTH_URL,
  basePath: '/api/auth',
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.BETTER_AUTH_URL],
  database: mongodbAdapter(db, { client: mongoClient }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_MIN,
    maxPasswordLength: PASSWORD_MAX,
    autoSignIn: true,
  },
  socialProviders: googleSignIn
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID!,
          clientSecret: env.GOOGLE_CLIENT_SECRET!,
          prompt: 'select_account',
        },
      }
    : {},
  account: {
    // Google confirms the email, so it may join an existing email account (AC-5).
    accountLinking: { enabled: true, trustedProviders: ['google'] },
  },
  session: {
    // 60 days, renewed to a fresh 60 at most once a day of use (AC-8).
    expiresIn: 60 * DAY,
    updateAge: DAY,
    // Most requests read the session from a signed cookie instead of the database.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  rateLimit: {
    // On everywhere, stored in MongoDB so counts survive cold starts (AC-11).
    enabled: true,
    storage: 'database',
    window: 60,
    max: 100,
    customRules: {
      '/sign-in/email': { window: 10, max: 3 },
      '/sign-up/email': { window: 10, max: 3 },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Names are trimmed and capped (AC-2); Google names longer than the cap are cut.
        before: async (user) => {
          const name = (user.name ?? '').trim().slice(0, NAME_MAX)
          if (!name) throw new APIError('BAD_REQUEST', { message: 'Enter your name' })
          return { data: { ...user, name } }
        },
      },
    },
  },
})

export type AuthUser = typeof auth.$Infer.Session.user
