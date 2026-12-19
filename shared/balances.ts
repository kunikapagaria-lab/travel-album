import Big from 'big.js'

/**
 * Who owes whom (spec 0015, AC-12, AC-13). Pure, so the phone and every test
 * get the same answer from the same records. Balances are never stored.
 */

interface ExpenseLike {
  paidBy: string
  shares: readonly { userId: string; amount: string }[]
  amount: string
}
interface SettlementLike {
  fromUserId: string
  toUserId: string
  amount: string
}

export interface Payment {
  from: string
  to: string
  amount: string
}

/**
 * Each person's net: what they paid, minus their shares, plus the payments
 * they made, minus the payments they received. Positive is owed money,
 * negative is a debt. Everyone who appears anywhere is listed, and the nets
 * add up to exactly 0.00.
 */
export function balances(
  expenses: readonly ExpenseLike[],
  settlements: readonly SettlementLike[],
): Map<string, string> {
  const net = new Map<string, Big>()
  const add = (userId: string, delta: Big | string) => net.set(userId, (net.get(userId) ?? new Big(0)).plus(delta))
  for (const e of expenses) {
    add(e.paidBy, e.amount)
    for (const s of e.shares) add(s.userId, new Big(s.amount).times(-1))
  }
  for (const s of settlements) {
    add(s.fromUserId, s.amount)
    add(s.toUserId, new Big(s.amount).times(-1))
  }
  return new Map([...net].map(([id, v]) => [id, v.toFixed(2)]))
}

const byAmountThenId = (a: [string, Big], b: [string, Big]) => {
  const c = b[1].cmp(a[1])
  return c !== 0 ? c : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0
}

/**
 * The fewest payments that bring every net to zero: the person who owes the
 * most pays the person owed the most, the larger side carrying the rest. Ties
 * go by user id. At most (people minus 1) payments (AC-13).
 */
export function suggestedPayments(nets: ReadonlyMap<string, string>): Payment[] {
  const debtors: [string, Big][] = []
  const creditors: [string, Big][] = []
  for (const [id, v] of nets) {
    const n = new Big(v)
    if (n.lt(0)) debtors.push([id, n.times(-1)])
    else if (n.gt(0)) creditors.push([id, n])
  }
  const out: Payment[] = []
  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(byAmountThenId)
    creditors.sort(byAmountThenId)
    const d = debtors[0]!
    const c = creditors[0]!
    const pay = d[1].lt(c[1]) ? d[1] : c[1]
    out.push({ from: d[0], to: c[0], amount: pay.toFixed(2) })
    d[1] = d[1].minus(pay)
    c[1] = c[1].minus(pay)
    if (d[1].eq(0)) debtors.shift()
    if (c[1].eq(0)) creditors.shift()
  }
  return out
}
