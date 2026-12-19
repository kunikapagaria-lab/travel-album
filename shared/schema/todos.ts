import { z } from 'zod'
import { authorship, CAPS, requiredText, userId, uuid } from '../primitives.js'
import type { PrivacyMap } from '../privacy.js'

/** Task text, the same wording on every surface (spec 0014, AC-7). */
export const todoText = z
  .string()
  .trim()
  .min(1, 'Type what to do')
  .max(CAPS.listText, `Keep it to ${CAPS.listText} characters`)

/**
 * One to do (spec 0014, spec 0002). `ownerId` null is the shared list; set is
 * that person's private task. The server sets it from the session. There are
 * no notes, due days or sections in this release.
 */
export const todoDoc = z
  .object({
    _id: uuid,
    tripId: uuid,
    ownerId: userId.nullable(),
    text: requiredText(CAPS.listText),
    assigneeId: userId.nullable(),
    done: z.boolean(),
    doneBy: userId.nullable(),
    sortKey: z.string().min(1).max(64),
    ...authorship,
  })
  .refine((d) => d.ownerId === null || d.assigneeId === null, {
    message: 'A personal task has no assignee',
    path: ['assigneeId'],
  })
  .refine((d) => d.done === (d.doneBy !== null), { message: 'doneBy is set exactly when done', path: ['doneBy'] })
export type TodoDoc = z.infer<typeof todoDoc>

/**
 * Nothing about to dos is ever public. Shared tasks are group level; a
 * personal task (ownerId set) is narrowed to its owner by tripScope (spec 0002).
 */
export const todoPrivacy = {
  _id: 'group',
  tripId: 'group',
  ownerId: 'group',
  text: 'group',
  assigneeId: 'group',
  done: 'group',
  doneBy: 'group',
  sortKey: 'group',
  createdAt: 'group',
  updatedAt: 'group',
  createdBy: 'group',
  updatedBy: 'group',
} as const satisfies PrivacyMap<TodoDoc>
