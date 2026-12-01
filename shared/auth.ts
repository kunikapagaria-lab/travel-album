import { z } from 'zod'

/** Account rules (spec 0004). Shared so the forms and the server agree. */
export const NAME_MAX = 60
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 128

export const nameInput = z
  .string()
  .trim()
  .min(1, 'Enter your name')
  .max(NAME_MAX, `Keep your name to ${NAME_MAX} characters`)

export const emailInput = z.string().trim().min(1, 'Enter your email').pipe(z.email('Enter a valid email'))

export const newPasswordInput = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Keep it to ${PASSWORD_MAX} characters`)

export const signUpInput = z.object({ name: nameInput, email: emailInput, password: newPasswordInput })
export type SignUpInput = z.infer<typeof signUpInput>

export const signInInput = z.object({
  email: emailInput,
  password: z.string().min(1, 'Enter your password'),
})
export type SignInInput = z.infer<typeof signInInput>

/** GET /api/config: what the sign in pages may offer. */
export interface ConfigResponse {
  googleSignIn: boolean
}
