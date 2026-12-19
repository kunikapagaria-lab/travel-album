/** Per trip limits (spec 0002). Routes answer 409 conflict when one is exceeded. */
export const LIMITS = {
  members: 20,
  tripDays: 60,
  items: 500,
  bookings: 200,
  attachments: 100,
  attachmentBytes: 10 * 1024 * 1024,
  contacts: 200,
  /** Per list: the shared list per trip, and each person's own list per trip (spec 0013). */
  packingItems: 300,
  /** Per list, like packing (spec 0014). */
  todos: 300,
  /** Per trip (spec 0015). */
  expenses: 1000,
  settlements: 500,
  categories: 30,
  destinations: 20,
  /** Album photo sync (spec 0022): per account, full images plus previews as stored. */
  photoCapBytes: 3 * 1024 * 1024 * 1024,
  /** At this much used, the album warns (80% of the cap). */
  photoWarnBytes: Math.floor(3 * 1024 * 1024 * 1024 * 0.8),
  /** Largest single file the server will sign for (full image, preview). */
  photoFullBytes: 25 * 1024 * 1024,
  photoThumbBytes: 2 * 1024 * 1024,
} as const
