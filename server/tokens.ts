import { randomBytes } from 'node:crypto'

/** Invite link token: 32 random bytes, base64url (43 characters). */
export function newInviteToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Public share slug: 16 random bytes, base64url (22 characters). */
export function newShareSlug(): string {
  return randomBytes(16).toString('base64url')
}
