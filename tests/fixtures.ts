import { v7 as uuidv7 } from 'uuid'
import type {
  BookingDoc,
  ContactDoc,
  ItemDoc,
  ExpenseDoc,
  PackingItemDoc,
  SettlementDoc,
  TodoDoc,
  TripDoc,
} from '../shared/schema/index.js'

/** User IDs look like Better Auth's: an ObjectId as a 24 character hex string (spec 0004). */
export const OWNER = '665f1c2a9b3e4d5f6a7b8c01'
export const EDITOR = '665f1c2a9b3e4d5f6a7b8c02'
export const STRANGER = '665f1c2a9b3e4d5f6a7b8c03'
const AT = '2026-11-30T06:00:00.000Z'
const stamps = { createdAt: AT, updatedAt: AT, createdBy: OWNER, updatedBy: OWNER }

export function makeTrip(over: Partial<TripDoc> = {}): TripDoc {
  return {
    _id: uuidv7(),
    name: 'Kerala with friends',
    destinations: ['Kochi', 'Munnar'],
    startDay: '2026-12-20',
    endDay: '2026-12-25',
    currency: 'INR',
    cover: 'ocean',
    members: [
      { userId: OWNER, role: 'owner', joinedAt: AT },
      { userId: EDITOR, role: 'editor', joinedAt: AT },
    ],
    formerMembers: [],
    inviteToken: 'a'.repeat(43),
    days: { '2026-12-21': { title: 'Munnar day', note: 'Door code 4455' } },
    categories: [{ id: uuidv7(), name: 'Activity', icon: 'activity' }],
    stageOverride: null,
    rev: 1,
    ...stamps,
    ...over,
  }
}

export function makeItem(trip: TripDoc, over: Partial<ItemDoc> = {}): ItemDoc {
  return {
    _id: uuidv7(),
    tripId: trip._id,
    title: 'Tea garden walk',
    categoryId: trip.categories[0]!.id,
    startDay: '2026-12-21',
    endDay: null,
    startAt: null,
    endAt: null,
    sortKey: 'a0',
    place: { name: 'Kolukkumalai', address: '12 Private Villa Road', lat: 10.07, lng: 77.2 },
    notes: 'Guide phone +919876500000',
    publicTip: 'Go before 7 am',
    estimatedCost: '1500.00',
    travelMinutes: null,
    doneOverride: null,
    ...stamps,
    ...over,
  }
}

export function makeBooking(trip: TripDoc, over: Partial<BookingDoc> = {}): BookingDoc {
  return {
    _id: uuidv7(),
    tripId: trip._id,
    type: 'flight',
    title: 'BLR to COK',
    provider: 'IndiGo',
    reference: 'PNRX7Q',
    startDay: '2026-12-20',
    endDay: null,
    startAt: '2026-12-20T03:30:00.000Z',
    endAt: '2026-12-20T05:00:00.000Z',
    from: { name: 'Bengaluru airport', address: 'KIA Road' },
    to: { name: 'Kochi airport' },
    seat: '14C',
    price: '5400.00',
    notes: 'Web check in done',
    travellerIds: [OWNER, EDITOR],
    travelMinutes: null,
    details: { airline: 'IndiGo', flightNumber: '6E 123' },
    ...stamps,
    ...over,
  } as BookingDoc
}

export function makeContact(trip: TripDoc, over: Partial<ContactDoc> = {}): ContactDoc {
  return {
    _id: uuidv7(),
    tripId: trip._id,
    name: 'Ravi driver',
    role: 'driver',
    phone: '+919876543210',
    hasWhatsApp: true,
    notes: '',
    link: null,
    ...stamps,
    ...over,
  }
}

export function makePacking(trip: TripDoc, over: Partial<PackingItemDoc> = {}): PackingItemDoc {
  return {
    _id: uuidv7(),
    tripId: trip._id,
    ownerId: null,
    text: 'Speaker',
    section: null,
    assigneeId: null,
    packed: false,
    packedBy: null,
    sortKey: 'a0',
    ...stamps,
    ...over,
  }
}

export function makeTodo(trip: TripDoc, over: Partial<TodoDoc> = {}): TodoDoc {
  return {
    _id: uuidv7(),
    tripId: trip._id,
    ownerId: null,
    text: 'Book the cab',
    assigneeId: null,
    done: false,
    doneBy: null,
    sortKey: 'a0',
    ...stamps,
    ...over,
  }
}

export function makeExpense(trip: TripDoc, over: Partial<ExpenseDoc> = {}): ExpenseDoc {
  return {
    _id: uuidv7(),
    tripId: trip._id,
    title: 'Dinner',
    amount: '100.00',
    category: 'food',
    paidBy: OWNER,
    day: trip.startDay,
    notes: '',
    splitMode: 'equal',
    shares: [
      { userId: OWNER, amount: '50.00' },
      { userId: EDITOR, amount: '50.00' },
    ],
    ...stamps,
    ...over,
  }
}

export function makeSettlement(trip: TripDoc, over: Partial<SettlementDoc> = {}): SettlementDoc {
  return {
    _id: uuidv7(),
    tripId: trip._id,
    fromUserId: EDITOR,
    toUserId: OWNER,
    amount: '10.00',
    settledAt: stamps.createdAt,
    ...stamps,
    ...over,
  }
}
