/**
 * Builds the destination wheel's place files (spec 0008, AC-15 to AC-17) from
 * the open countries states cities database (dr5hn/countries-states-cities-database,
 * ODbL licence). The outputs in public/places/ are committed; run this only to
 * refresh them. The two source files are downloaded once into scripts/.cache/.
 *
 *   public/places/countries.json      [{ code, name, hasStates }]  sorted by name
 *   public/places/states/<CODE>.json  ["Kerala", ...]               sorted by name
 *   public/places/search.json         [[name, countryCode, kind]]  kind "c" country, "s" state
 *   public/places/cities/<xx>.json    [[city, countryCode]]        xx = the name's first two letters
 *
 * Usage: pnpm places:build
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SOURCE = 'https://raw.githubusercontent.com/dr5hn/countries-states-cities-database/master/json'
const CACHE = 'scripts/.cache'
const OUT = 'public/places'

async function source(file: string): Promise<unknown> {
  const path = join(CACHE, file)
  if (!existsSync(path)) {
    mkdirSync(CACHE, { recursive: true })
    const res = await fetch(`${SOURCE}/${encodeURIComponent(file)}`)
    if (!res.ok) throw new Error(`Download of ${file} failed: ${res.status}`)
    writeFileSync(path, await res.text())
  }
  return JSON.parse(readFileSync(path, 'utf8'))
}

const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' })

const countries = (await source('countries.json')) as { name: string; iso2: string }[]
const withStates = (await source('countries+states.json')) as { name: string; states: string[] }[]
const codeOf = new Map(countries.map((c) => [c.name, c.iso2]))

rmSync(OUT, { recursive: true, force: true })
mkdirSync(join(OUT, 'states'), { recursive: true })

const list: { code: string; name: string; hasStates: boolean }[] = []
const search: [string, string, 'c' | 's'][] = []
for (const c of withStates) {
  const code = codeOf.get(c.name)
  if (!code || !/^[A-Z]{2}$/.test(code)) throw new Error(`No ISO code for ${c.name}`)
  const states = [...new Set(c.states.map((s) => s.trim()).filter(Boolean))].sort(byName)
  list.push({ code, name: c.name, hasStates: states.length > 0 })
  search.push([c.name, code, 'c'])
  if (states.length > 0) {
    writeFileSync(join(OUT, 'states', `${code}.json`), JSON.stringify(states))
    for (const s of states) search.push([s, code, 's'])
  }
}
list.sort((a, b) => byName(a.name, b.name))
writeFileSync(join(OUT, 'countries.json'), JSON.stringify(list))
writeFileSync(join(OUT, 'search.json'), JSON.stringify(search))
// Cities, split by the first two letters of the name so the app only loads the part being typed.
// `shardOf` must match `cityShard` in src/lib/places.ts.
const shardOf = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 2)
const withCities = (await source('countries+cities.json')) as { name: string; cities: string[] }[]
const shards = new Map<string, [string, string][]>()
let cityCount = 0
for (const c of withCities) {
  const code = codeOf.get(c.name)
  if (!code) continue
  for (const city of new Set(c.cities.map((x) => x.trim()).filter(Boolean))) {
    const key = shardOf(city)
    if (key.length < 2) continue
    const rows = shards.get(key) ?? []
    rows.push([city, code])
    shards.set(key, rows)
    cityCount++
  }
}
mkdirSync(join(OUT, 'cities'), { recursive: true })
for (const [key, rows] of shards)
  writeFileSync(join(OUT, 'cities', `${key}.json`), JSON.stringify(rows.sort((a, b) => byName(a[0], b[0]))))
console.log(`Wrote ${cityCount} cities in ${shards.size} files`)
console.log(`Wrote ${list.length} countries, ${search.length - list.length} states to ${OUT}/`)
