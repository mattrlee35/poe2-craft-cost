import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { craftBases, craftClassPool, craftPool } from './craft-data.js'

const PORT = Number(process.env.PORT) || 5181
const ROOT = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC = path.join(ROOT, 'public')
const USER_AGENT = 'poe2-craft-cost/0.1 (personal Path of Exile 2 crafting spend tracker)'
const NINJA = 'https://poe.ninja/poe2/api'
const CACHE_MS = 30 * 60 * 1000
const CACHE_DIR = path.join(ROOT, 'data', 'cache')

const CATEGORIES = [
  { type: 'Currency', label: 'Currency' },
  { type: 'Essences', label: 'Essences' },
  { type: 'Ritual', label: 'Omens' },
  { type: 'Runes', label: 'Runes' },
  { type: 'SoulCores', label: 'Soul Cores' },
  { type: 'Idols', label: 'Idols' },
  { type: 'Abyss', label: 'Abyss' },
  { type: 'Breach', label: 'Catalysts' },
  { type: 'Delirium', label: 'Liquid Emotions' },
  { type: 'Expedition', label: 'Expedition' },
  { type: 'Verisium', label: 'Verisium' },
  { type: 'Forgemarks', label: 'Forgemarks' },
]

const EXCLUDED_NAMES = new Set([
  'Scroll of Wisdom',
  'Cryptic Key',
  'Breach Splinter',
  'Breachstone',
  'Expedition Logbook',
  'Omen of Chaotic Quantity',
  'Omen of Chaotic Effectiveness',
  'Omen of Chaotic Monsters',
  'Omen of Chaotic Rarity',
  'Omen of Gambling',
  'Omen of Refreshment',
  'Omen of Bartering',
  'Omen of Resurgence',
  'Omen of Amelioration',
  'Omen of Secret Compartments',
  'Omen of the Hunt',
])

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/mods': ['mods.html', 'text/html; charset=utf-8'],
  '/mods.html': ['mods.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/mods.js': ['mods.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
}

const cache = new Map()
const pending = new Map()

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(payload)
}

function cachePath(key) {
  return path.join(CACHE_DIR, `${createHash('sha256').update(key).digest('hex')}.json`)
}

function freshEntry(entry) {
  if (!entry || Date.now() - entry.at >= CACHE_MS) return null
  return entry
}

async function readEntry(key) {
  try {
    const entry = JSON.parse(await readFile(cachePath(key), 'utf8'))
    if (!entry || typeof entry.at !== 'number' || !('data' in entry)) return null
    return entry
  } catch {
    return null
  }
}

async function writeEntry(key, entry) {
  try {
    await mkdir(CACHE_DIR, { recursive: true })
    await writeFile(cachePath(key), JSON.stringify(entry))
  } catch {
    // A failed save still leaves the response in memory for this run.
  }
}

async function getJson(url) {
  const hit = freshEntry(cache.get(url))
  if (hit) return hit.data
  const existing = pending.get(url)
  if (existing) return existing
  const task = (async () => {
    const stored = freshEntry(await readEntry(url))
    if (stored) {
      cache.set(url, stored)
      return stored.data
    }
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      })
      if (response.status === 404) return null
      if (!response.ok) {
        const text = await response.text()
        throw new Error(`${response.status} from ${url}: ${text.slice(0, 180)}`)
      }
      const data = await response.json()
      const entry = { at: Date.now(), data }
      cache.set(url, entry)
      await writeEntry(url, entry)
      return data
    } catch (error) {
      const stale = cache.get(url) || await readEntry(url)
      if (stale && 'data' in stale) return stale.data
      throw error
    }
  })()
  pending.set(url, task)
  try {
    return await task
  } finally {
    if (pending.get(url) === task) pending.delete(url)
  }
}

function absoluteIcon(icon) {
  if (!icon) return ''
  if (icon.startsWith('http')) return icon
  if (icon.startsWith('/')) return `https://poe.ninja${icon}`
  return icon
}

function isCraftingItem(category, name) {
  if (!name || EXCLUDED_NAMES.has(name)) return false
  if (category === 'Ritual') return name.startsWith('Omen of ')
  if (category === 'Breach') return /catalyst/i.test(name)
  if (category === 'Expedition') return /flux/i.test(name)
  return true
}

async function leagues() {
  const current = await getJson(`${NINJA}/economy/leagues`)
  return (current || []).map((league) => ({
    id: league.id,
    name: league.name || league.id,
  }))
}

function ratesFrom(data) {
  const exalted = Number(data?.core?.rates?.exalted)
  const chaos = Number(data?.core?.rates?.chaos)
  return {
    exaltedPerDivine: exalted > 0 ? exalted : null,
    chaosPerDivine: chaos > 0 ? chaos : null,
    divineIcon: absoluteIcon(data?.core?.items?.find((item) => item.id === 'divine')?.image),
    exaltedIcon: absoluteIcon(data?.core?.items?.find((item) => item.id === 'exalted')?.image),
    chaosIcon: absoluteIcon(data?.core?.items?.find((item) => item.id === 'chaos')?.image),
  }
}

function mapItems(category, data, rates) {
  const prices = new Map((data?.lines || []).map((line) => [line.id, line]))
  const items = []
  for (const item of data?.items || []) {
    if (!isCraftingItem(category.type, item?.name)) continue
    const line = prices.get(item.id)
    const divine = Number(line?.primaryValue)
    if (!Number.isFinite(divine) || divine <= 0) continue
    items.push({
      id: `${category.type}:${item.id}`,
      name: item.name,
      category: category.type,
      categoryLabel: category.label,
      icon: absoluteIcon(item.image),
      divine,
      exalted: rates.exaltedPerDivine ? divine * rates.exaltedPerDivine : null,
      chaos: rates.chaosPerDivine ? divine * rates.chaosPerDivine : null,
    })
  }
  items.sort((a, b) => a.name.localeCompare(b.name))
  return items
}

async function craftingCatalog(league) {
  const leagueName = encodeURIComponent(league)
  const urls = CATEGORIES.map((category) => ({
    category,
    url: `${NINJA}/economy/exchange/current/overview?league=${leagueName}&type=${category.type}`,
  }))
  const payloads = await Promise.all(urls.map(async ({ category, url }) => ({
    category,
    url,
    data: await getJson(url),
  })))
  const priced = payloads.find((payload) => payload.data?.core?.rates) || payloads[0]
  const rates = ratesFrom(priced?.data)
  const items = payloads.flatMap((payload) => mapItems(payload.category, payload.data, rates))
  const times = urls.map(({ url }) => cache.get(url)?.at).filter((at) => typeof at === 'number')
  return {
    league,
    rates,
    items,
    updatedAt: times.length ? Math.min(...times) : Date.now(),
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`)
    if (url.pathname === '/api/leagues') {
      send(res, 200, { leagues: await leagues() })
      return
    }
    if (url.pathname === '/api/catalog') {
      const league = url.searchParams.get('league') || 'Conquerors of Wraeclast'
      send(res, 200, await craftingCatalog(league))
      return
    }
    if (url.pathname === '/api/craft/bases') {
      send(res, 200, await craftBases(ROOT, USER_AGENT))
      return
    }
    if (url.pathname === '/api/craft/pool') {
      const itemClass = url.searchParams.get('class')
      if (itemClass) {
        const pool = await craftClassPool(ROOT, USER_AGENT, itemClass, url.searchParams.get('subtype') || '')
        if (!pool) {
          send(res, 404, { error: 'Unknown item class' })
          return
        }
        send(res, 200, pool)
        return
      }
      const pool = await craftPool(ROOT, USER_AGENT, url.searchParams.get('base') || '')
      if (!pool) {
        send(res, 404, { error: 'Unknown crafting base' })
        return
      }
      send(res, 200, pool)
      return
    }
    const file = FILES[url.pathname]
    if (!file) {
      send(res, 404, { error: 'Not found' })
      return
    }
    const body = await readFile(path.join(PUBLIC, file[0]))
    send(res, 200, body, file[1])
  } catch (error) {
    send(res, error.status || 500, { error: error.message || 'Request failed' })
  }
})

server.listen(PORT, () => {
  console.log(`poe2-craft-cost listening on http://localhost:${PORT}`)
})
