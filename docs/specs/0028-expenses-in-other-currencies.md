# 0028 · Expenses in other currencies

**Status**: Decided by the owner
**Date**: 2026-12-23
**Authorized by**: Kunika, in conversation (asked for several currencies; the approach below was proposed and she asked for it to be built)

## Decision
A trip keeps **one main currency** (spec 0015). An **expense** may be paid in another one. Its own `amount` stays in the
trip's currency, so balances, the budget, the summary and settle up are untouched. The expense also keeps `foreign`:
what was actually paid, its currency, and the rate used.

```
foreign: { currency: 'JPY', amount: '3000.00', rate: '0.55' }   // 1 JPY = 0.55 of the trip's currency
amount:  '1650.00'                                              // convertMoney(3000.00, 0.55), to the nearest 0.01
```

Rules (in `shared/foreign.ts`, used by the server and the app):
- `amount` must equal the converted amount, so the two can never disagree. A mismatch is a 400.
- The other currency must differ from the trip's. The rate is more than 0, with up to 8 decimals (tiny units such as
  dong need them).
- The rate is saved on the expense, so history never shifts when rates move.
- Editing: amount and `foreign` are sent together; `foreign: null` goes back to the trip's currency.
- Old expenses have no `foreign` and are unchanged.
- Shares (equal or exact amounts) are in the trip's currency and add up to `amount`.

Currencies: the list grew (yen, won, yuan, rupiah, dong, peso, lira, rand, pound, dinars and so on). Money is still kept
in steps of 0.01, so a currency without cents is typed as whole units ("3000" is kept as "3000.00") and a three decimal
one is typed to the nearest 0.01.

## Rates
Free and without a key (spec 0026's rule: only the Gemini key exists): the daily list `fawazahmed0/currency-api`
on a public CDN, with a second address as a fallback. The app asks for the trip currency's list when the sheet needs
it and keeps the last answer on the phone (`rates` is a saved query), so it works with no signal. The rate field starts
from today's list; if there is none, from the rate the group used last for that currency; else it is empty and the
person types the rate they got. They can always change it (a card or a money changer rarely gives the list's rate).
The list is not an exact bank rate and says so ("Change it to the rate you actually got").

## In the app
Log expense has a **Paid in another currency** button under the amount. It opens a currency choice and the rate, and a
line says what the amount comes to in the trip's currency. The expense list shows what was paid in the other currency
under the title. Everything else (split, balances, settle up) is in the trip's currency.

## Not done
- Plan items' estimated costs, bookings' prices and the budget stay in the trip's currency.
- Settle up is in the trip's currency only; a payment between two people in another currency is not modelled.
- No history of rates and no refresh of old expenses at a new rate (on purpose).

## Tests
`tests/foreign-currency.test.ts`: the conversion and rounding, the rate rules, creating and editing an expense in another
currency, mismatches, back to the trip's currency, reading the rate list, and offering the last rate used.
The server routes need a database and were not run against the real one.
