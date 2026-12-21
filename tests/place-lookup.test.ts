import { describe, expect, it } from 'vitest'
import { parsePhoton } from '../src/lib/place-lookup.js'

const feature = (properties: Record<string, string>) => ({ type: 'Feature', properties })

describe('live place results', () => {
  it('labels a place with the area it is in', () => {
    const [r] = parsePhoton({
      features: [
        feature({ name: 'Fort Aguada', city: 'Sinquerim', state: 'Goa', country: 'India', osm_value: 'fort' }),
      ],
    })
    expect(r).toEqual({
      value: 'Fort Aguada, Sinquerim, Goa, India',
      name: 'Fort Aguada',
      where: 'Sinquerim, Goa, India',
      kind: 'fort',
    })
  })
  it('drops nameless results and repeats, and does not say a name twice', () => {
    const r = parsePhoton({
      features: [
        feature({ city: 'Nowhere', country: 'India' }),
        feature({ name: 'Goa', state: 'Goa', country: 'India', osm_value: 'state' }),
        feature({ name: 'Goa', state: 'Goa', country: 'India', osm_value: 'state' }),
      ],
    })
    expect(r.map((x) => x.value)).toEqual(['Goa, India'])
  })
  it('answers nothing for a bad reply', () => {
    expect(parsePhoton(null)).toEqual([])
    expect(parsePhoton({ features: 'no' })).toEqual([])
  })
})
