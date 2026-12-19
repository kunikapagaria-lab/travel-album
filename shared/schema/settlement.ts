import { z } from 'zod'
import { compareMoney, money } from '../money.js'
import { authorship, moment, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'

/**
 * One recorded payment between two people (spec 0015, spec 0002). It moves the
 * balances, like an expense. Either person may have left the trip.
 */
export const settlementDoc = z
  .object({
    _id: uuid,
    tripId: uuid,
    fromUserId: userId,
    toUserId: userId,
    amount: money,
    settledAt: moment,
    ...authorship,
  })
  .superRefine((s, ctx) => {
    if (compareMoney(s.amount, '0.00') <= 0)
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'must be more than 0' })
    if (s.fromUserId === s.toUserId)
      ctx.addIssue({ code: 'custom', path: ['toUserId'], message: 'must be a different person' })
  })
export type SettlementDoc = z.infer<typeof settlementDoc>

export const settlementPrivacy = {
  _id: 'group',
  tripId: 'group',
  fromUserId: 'group',
  toUserId: 'group',
  amount: 'group',
  settledAt: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<SettlementDoc>
