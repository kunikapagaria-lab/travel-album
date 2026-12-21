import {
  Backpack,
  Aperture,
  Baby,
  BedDouble,
  Bike,
  Building2,
  Bus,
  CalendarDays,
  Camera,
  Car,
  CarTaxiFront,
  Circle,
  Coffee,
  Compass,
  Drama,
  FileText,
  Flag,
  Flower2,
  Footprints,
  Hotel,
  Images,
  Landmark,
  type LucideIcon,
  Mountain,
  Music,
  Plane,
  Route,
  Ship,
  ShoppingBag,
  Siren,
  Sofa,
  Sparkles,
  Sun,
  Tag,
  Ticket,
  TrainFront,
  TreePalm,
  Trees,
  User,
  UtensilsCrossed,
  Wallet,
  Wine,
} from 'lucide-react'
import type { BookingType } from '../../shared/schema/booking'
import type { contactRole } from '../../shared/schema/contact'
import type { z } from 'zod'

/**
 * The one icon registry (spec 0003). Data stores our own short keys, never
 * Lucide names, so the icon library can change without touching data.
 */

/** Pickable icons for item categories. The four defaults come first. */
export const CATEGORY_ICONS = {
  activity: Compass,
  meal: UtensilsCrossed,
  stay: BedDouble,
  transfer: Route,
  sightseeing: Camera,
  landmark: Landmark,
  museum: Building2,
  beach: TreePalm,
  hike: Mountain,
  nature: Trees,
  walk: Footprints,
  coffee: Coffee,
  drinks: Wine,
  shopping: ShoppingBag,
  show: Drama,
  music: Music,
  spa: Sparkles,
  sport: Bike,
  boat: Ship,
  temple: Flower2,
  kids: Baby,
  rest: Sofa,
  photo: Aperture,
  other: Tag,
} as const satisfies Record<string, LucideIcon>
export type CategoryIconKey = keyof typeof CATEGORY_ICONS

/** Full record over BOOKING_TYPES: a new booking type without an icon fails the type check. */
export const BOOKING_ICONS: Record<BookingType, LucideIcon> = {
  flight: Plane,
  train: TrainFront,
  bus: Bus,
  hotel: Hotel,
  car_rental: Car,
  event: Ticket,
  other: FileText,
}

type ContactRole = z.infer<typeof contactRole>

/** Full record over contact roles. */
export const CONTACT_ICONS: Record<ContactRole, LucideIcon> = {
  driver: CarTaxiFront,
  hotel: Hotel,
  guide: Flag,
  emergency: Siren,
  other: User,
}

/** The trip tabs, in the pill bar and the sidebar (spec 0018, and Summary for a finished trip, spec 0023). */
export const NAV_ICONS = {
  today: Sun,
  plan: CalendarDays,
  tickets: Ticket,
  prep: Backpack,
  money: Wallet,
  album: Images,
  summary: Sparkles,
} as const satisfies Record<string, LucideIcon>

/** Shown for any unknown key, instead of failing. */
export const FALLBACK_ICON: LucideIcon = Circle

function lookup<K extends string>(map: Record<K, LucideIcon>, key: string | null | undefined): LucideIcon {
  return key && Object.hasOwn(map, key) ? map[key as K] : FALLBACK_ICON
}

export const categoryIcon = (key: string | null | undefined) => lookup(CATEGORY_ICONS, key)
/** True when the key is a real category icon, so an item with none shows no placeholder circle. */
export const hasCategoryIcon = (key: string | null | undefined) => !!key && Object.hasOwn(CATEGORY_ICONS, key)
export const bookingIcon = (key: string | null | undefined) => lookup(BOOKING_ICONS, key)
export const contactIcon = (key: string | null | undefined) => lookup(CONTACT_ICONS, key)
