import { Phone } from 'lucide-react'
import { createElement } from 'react'
import { IconCircle } from '@/components/icon-circle'
import { Button } from '@/components/ui/button'
import { callHref, CONTACT_ROLE_LABELS, formatPhone, whatsAppHref } from '@/lib/contact-rules'
import { contactIcon } from '@/lib/icons'
import { cn } from '@/lib/utils'
import type { ContactView } from '../../shared/schema/contact-api'

/** WhatsApp's mark, drawn in currentColor so it follows the theme (no brand colour in components). */
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.66 15l-1.3 4.76 4.88-1.28A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.18-1.14l-.3-.18-2.9.76.78-2.83-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.14c-.25-.12-1.46-.72-1.69-.8-.23-.08-.39-.12-.55.12-.16.25-.63.8-.78.96-.14.17-.29.19-.53.06a6.7 6.7 0 0 1-3.32-2.9c-.25-.43.25-.4.72-1.33.08-.16.04-.3-.02-.42-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.3 2.73 2.73 0 0 0-.85 2.03 4.74 4.74 0 0 0 1 2.52 10.86 10.86 0 0 0 4.16 3.68c1.55.67 2.16.73 2.93.61.47-.07 1.46-.6 1.66-1.17.2-.58.2-1.07.15-1.17-.06-.11-.22-.17-.47-.29Z" />
    </svg>
  )
}

/** Call, and WhatsApp when the contact has it (AC-3). Real links with names. */
export function ContactActions({ contact }: { contact: ContactView }) {
  return (
    <>
      {contact.hasWhatsApp && (
        <Button asChild size="icon" variant="secondary">
          <a
            href={whatsAppHref(contact.phone)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`WhatsApp ${contact.name}`}
          >
            <WhatsAppIcon className="size-5" />
          </a>
        </Button>
      )}
      <Button asChild size="icon">
        <a href={callHref(contact.phone)} aria-label={`Call ${contact.name}`}>
          <Phone aria-hidden />
        </a>
      </Button>
    </>
  )
}

/**
 * One contact in a list (spec 0009, AC-2): role icon, name, a meta line
 * (number, link, first line of the notes), Call and WhatsApp on the right.
 * Tapping the name area opens it for editing.
 */
export function ContactRow({
  contact,
  linkText,
  onOpen,
  className,
}: {
  contact: ContactView
  /** "Day 3 · Wed 4 Mar" or a booking title; leave out where the link is obvious. */
  linkText?: string | null
  onOpen: () => void
  className?: string
}) {
  const note = contact.notes.split('\n')[0]?.trim()
  const meta = [formatPhone(contact.phone), linkText, note].filter(Boolean).join(' · ')
  return (
    <div className={cn('flex min-h-14 items-center gap-2 pr-3 sm:pr-4', className)}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Edit ${contact.name}, ${CONTACT_ROLE_LABELS[contact.role]}`}
        className="press flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg py-2.5 pl-4 text-left outline-offset-[-2px] hover:bg-muted/60 sm:pl-5"
      >
        <IconCircle icon={contactIcon(contact.role)} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-body font-medium">{contact.name}</span>
          <span className="truncate text-body-sm text-muted-foreground tabular-nums">{meta}</span>
        </span>
      </button>
      <ContactActions contact={contact} />
    </div>
  )
}

/** A compact chip for a contact linked to a Plan day (AC-10). */
export function ContactChip({ contact, onOpen }: { contact: ContactView; onOpen: () => void }) {
  return (
    <li className="flex items-center gap-1 rounded-full bg-muted pr-0.5">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Edit ${contact.name}, ${CONTACT_ROLE_LABELS[contact.role]}`}
        className="press inline-flex min-h-11 items-center gap-2 rounded-full pr-2 pl-3 text-body-sm font-medium hover:bg-background/40"
      >
        {createElement(contactIcon(contact.role), {
          className: 'size-4 shrink-0',
          strokeWidth: 1.5,
          'aria-hidden': true,
        })}
        <span className="max-w-[12rem] truncate">{contact.name}</span>
        <span className="text-muted-foreground">({CONTACT_ROLE_LABELS[contact.role].toLowerCase()})</span>
      </button>
      <Button asChild size="icon" variant="ghost">
        <a href={callHref(contact.phone)} aria-label={`Call ${contact.name}`}>
          <Phone aria-hidden className="size-4" />
        </a>
      </Button>
    </li>
  )
}
