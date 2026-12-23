import { queryOptions, useQuery } from '@tanstack/react-query'
import { parseRates, rateFor, type RatesTable } from '@/lib/rates-rules'

/**
 * Exchange rates for expenses in another currency (spec 0028): a free daily
 * list (fawazahmed0/currency-api on a public CDN, no key). It is asked for the
 * trip's currency once and kept on the phone ('rates' is a saved query), so
 * the last one is there offline. The person can always type their own rate.
 */

const sources = (base: string) => [
  `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${base.toLowerCase()}.json`,
  `https://latest.currency-api.pages.dev/v1/currencies/${base.toLowerCase()}.json`,
]

async function fetchRates(base: string): Promise<RatesTable> {
  let failure: unknown = new Error('No rates')
  for (const url of sources(base)) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
      if (!res.ok) throw new Error(`Rates ${res.status}`)
      const table = parseRates(await res.json(), base)
      if (table) return table
      throw new Error('Rates not readable')
    } catch (e) {
      failure = e
    }
  }
  throw failure
}

export const ratesQuery = (base: string) =>
  queryOptions({
    queryKey: ['rates', base],
    queryFn: () => fetchRates(base),
    // The list changes once a day.
    staleTime: 6 * 60 * 60 * 1000,
    retry: false,
  })

/** The rate for 1 unit of `foreign` in the trip currency `base`, and the day of the list, when known. */
export function useRate(base: string, foreign: string | null) {
  const query = useQuery({ ...ratesQuery(base), enabled: foreign !== null && foreign !== base })
  return {
    rate: foreign ? rateFor(query.data, foreign) : null,
    date: query.data?.date ?? null,
    loading: query.isFetching && !query.data,
  }
}
