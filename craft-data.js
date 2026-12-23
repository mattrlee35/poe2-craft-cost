import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const REPOE = 'https://repoe-fork.github.io/poe2'
const CACHE_MS = 24 * 60 * 60 * 1000
const FILES = [
  'base_items.min.json',
  'mods.min.json',
  'mods_by_base.min.json',
  'item_classes.min.json',
]

const CRAFT_CLASSES = [
  'Amulet', 'Ring', 'Belt',
  'Gloves', 'Boots', 'Body Armour', 'Helmet',
  'Quiver', 'Bow', 'Crossbow', 'Wand', 'Staff', 'Sceptre', 'Focus',
  'Dagger', 'Claw', 'Spear', 'Flail', 'Warstaff', 'Talisman',
  'One Hand Sword', 'One Hand Axe', 'One Hand Mace',
  'Two Hand Sword', 'Two Hand Axe', 'Two Hand Mace',
  'TowerShield', 'Buckler', 'Targe', 'CrestShield',
  'Jewel', 'LifeFlask', 'ManaFlask', 'UtilityFlask',
]

let indexPromise = null

function cacheFile(dir, name) {
  return path.join(dir, name)
}

async function readCached(dir, name) {
  try {
    const raw = JSON.parse(await readFile(cacheFile(dir, name), 'utf8'))
    if (!raw || typeof raw.at !== 'number' || !raw.data) return null
    return raw
  } catch {
    return null
  }
}

async function loadFile(dir, name, userAgent) {
  const cached = await readCached(dir, name)
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.data
  try {
    const response = await fetch(`${REPOE}/${name}`, {
      headers: { Accept: 'application/json', 'User-Agent': userAgent },
    })
    if (!response.ok) throw new Error(`${response.status} from ${name}`)
    const data = await response.json()
    await mkdir(dir, { recursive: true })
    await writeFile(cacheFile(dir, name), JSON.stringify({ at: Date.now(), data }))
    return data
  } catch (error) {
    if (cached?.data) return cached.data
    throw error
  }
}

function cleanText(text) {
  return String(text || '')
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
}

function spawnWeight(mod, tags) {
  for (const tag of tags) {
    const hit = (mod.spawn_weights || []).find((entry) => entry.tag === tag)
    if (hit) return hit.weight
  }
  return 0
}

function isGenericBase(base) {
  if (base.release_state !== 'released') return false
  if (/^(Runeforged|Runemastered)\b/i.test(base.name || '')) return false
  if (/\[DNT/i.test(base.name || '')) return false
  if ((base.tags || []).includes('runeforged')) return false
  if ((base.tags || []).includes('cannon')) return false
  if (/^Grand\b/i.test(base.name || '') && ['Gloves', 'Boots', 'Body Armour', 'Helmet'].includes(base.item_class)) return false
  return true
}

const ARMOUR_SUBTYPES = [
  { id: 'str', label: 'Strength', tag: 'str_armour' },
  { id: 'dex', label: 'Dexterity', tag: 'dex_armour' },
  { id: 'int', label: 'Intelligence', tag: 'int_armour' },
  { id: 'str_dex', label: 'Strength / Dexterity', tag: 'str_dex_armour' },
  { id: 'str_int', label: 'Strength / Intelligence', tag: 'str_int_armour' },
  { id: 'dex_int', label: 'Dexterity / Intelligence', tag: 'dex_int_armour' },
  { id: 'str_dex_int', label: 'Strength / Dexterity / Intelligence', tag: 'str_dex_int_armour' },
]

const JEWEL_SUBTYPES = [
  { id: 'ruby', label: 'Ruby', tags: ['strjewel'] },
  { id: 'emerald', label: 'Emerald', tags: ['dexjewel'] },
  { id: 'sapphire', label: 'Sapphire', tags: ['intjewel'] },
  { id: 'diamond', label: 'Diamond', tags: ['strjewel', 'dexjewel', 'intjewel'] },
  { id: 'time_lost_ruby', label: 'Time-Lost Ruby', tags: ['str_radius_jewel'] },
  { id: 'time_lost_emerald', label: 'Time-Lost Emerald', tags: ['dex_radius_jewel'] },
  { id: 'time_lost_sapphire', label: 'Time-Lost Sapphire', tags: ['int_radius_jewel'] },
  { id: 'time_lost_diamond', label: 'Time-Lost Diamond', tags: ['str_radius_jewel', 'dex_radius_jewel', 'int_radius_jewel'] },
]

const CASTER_SUBTYPES = [
  { id: 'generic', label: 'Generic' },
  { id: 'fire', label: 'Fire', tag: 'fire_implicit_skill' },
  { id: 'cold', label: 'Cold', tag: 'cold_implicit_skill' },
  { id: 'lightning', label: 'Lightning', tag: 'lightning_implicit_skill' },
  { id: 'chaos', label: 'Chaos', tag: 'chaos_implicit_skill' },
  { id: 'physical', label: 'Physical', tag: 'physical_implicit_skill' },
]

function subtypeFor(base) {
  const tags = base.tags || []
  if (['Gloves', 'Boots', 'Body Armour', 'Helmet', 'TowerShield'].includes(base.item_class)) {
    const match = [...ARMOUR_SUBTYPES].reverse().find((entry) => tags.includes(entry.tag))
    return match ? { id: match.id, label: match.label } : null
  }
  if (base.item_class === 'Jewel') {
    const radius = tags.includes('radius_jewel')
    const str = tags.includes(radius ? 'str_radius_jewel' : 'strjewel')
    const dex = tags.includes(radius ? 'dex_radius_jewel' : 'dexjewel')
    const intel = tags.includes(radius ? 'int_radius_jewel' : 'intjewel')
    const id = radius
      ? (str && dex && intel ? 'time_lost_diamond' : str ? 'time_lost_ruby' : dex ? 'time_lost_emerald' : intel ? 'time_lost_sapphire' : '')
      : (str && dex && intel ? 'diamond' : str ? 'ruby' : dex ? 'emerald' : intel ? 'sapphire' : '')
    const match = JEWEL_SUBTYPES.find((entry) => entry.id === id)
    return match ? { id: match.id, label: match.label } : null
  }
  if (['Wand', 'Staff', 'Sceptre'].includes(base.item_class)) {
    const match = CASTER_SUBTYPES.find((entry) => entry.tag && tags.includes(entry.tag))
    return match ? { id: match.id, label: match.label } : { id: 'generic', label: 'Generic' }
  }
  return { id: 'generic', label: 'Generic' }
}

function limitsFor(itemClass) {
  if (itemClass === 'Jewel') return { prefix: 2, suffix: 2 }
  if (itemClass === 'LifeFlask' || itemClass === 'ManaFlask' || itemClass === 'UtilityFlask') {
    return { prefix: 1, suffix: 1 }
  }
  return { prefix: 3, suffix: 3 }
}

function poolForBase(byBase, classLabel, baseId) {
  const group = byBase[classLabel]
  if (!group) return null
  for (const entry of Object.values(group)) {
    if (entry?.bases?.includes(baseId)) return entry.mods || null
  }
  return null
}

function sideMods(mods, side, raw, tags) {
  const groups = []
  for (const [group, tiers] of Object.entries(raw?.[side] || {})) {
    const list = []
    for (const id of Object.keys(tiers)) {
      const mod = mods[id]
      if (!mod || (mod.generation_type !== 'prefix' && mod.generation_type !== 'suffix')) continue
      const weight = spawnWeight(mod, tags)
      if (weight <= 0) continue
      list.push({
        id,
        group,
        name: mod.name || '',
        text: cleanText(mod.text) || mod.name || id,
        level: Number(mod.required_level) || 1,
        weight,
      })
    }
    if (!list.length) continue
    list.sort((a, b) => b.level - a.level || a.id.localeCompare(b.id))
    list.forEach((mod, index) => {
      mod.tier = index + 1
      mod.tiers = list.length
    })
    groups.push({
      group,
      text: list[list.length - 1].text.replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '#').replace(/\d+(?:\.\d+)?/g, '#'),
      mods: list,
    })
  }
  groups.sort((a, b) => a.text.localeCompare(b.text) || a.group.localeCompare(b.group))
  return groups
}

function mergeSide(pools, side) {
  const groups = new Map()
  for (const pool of pools) {
    for (const group of pool[side]) {
      if (!groups.has(group.group)) {
        groups.set(group.group, { group: group.group, text: group.text, mods: new Map() })
      }
      const dest = groups.get(group.group)
      for (const mod of group.mods) dest.mods.set(mod.id, { ...mod })
    }
  }
  return [...groups.values()].map((group) => {
    const list = [...group.mods.values()].sort((a, b) => b.level - a.level || a.id.localeCompare(b.id))
    list.forEach((mod, index) => {
      mod.tier = index + 1
      mod.tiers = list.length
    })
    return {
      group: group.group,
      text: list[list.length - 1].text.replace(/\(\d+(?:\.\d+)?-\d+(?:\.\d+)?\)/g, '#').replace(/\d+(?:\.\d+)?/g, '#'),
      mods: list,
    }
  }).sort((a, b) => a.text.localeCompare(b.text) || a.group.localeCompare(b.group))
}

function buildIndex(bases, mods, byBase, classes) {
  const craftBases = []
  const pools = new Map()
  for (const [id, base] of Object.entries(bases)) {
    if (!CRAFT_CLASSES.includes(base.item_class)) continue
    if (!isGenericBase(base)) continue
    const classLabel = classes[base.item_class]?.name || base.item_class
    const raw = poolForBase(byBase, classLabel, id)
    if (!raw || (!raw.prefix && !raw.suffix)) continue
    const tags = base.tags || []
    const subtype = subtypeFor({ ...base, item_class: base.item_class, tags })
    if (!subtype) continue
    const prefixes = sideMods(mods, 'prefix', raw, tags)
    const suffixes = sideMods(mods, 'suffix', raw, tags)
    if (!prefixes.length && !suffixes.length) continue
    craftBases.push({
      id,
      name: base.name,
      itemClass: base.item_class,
      classLabel,
      subtype: subtype.id,
      subtypeLabel: subtype.label,
      dropLevel: Number(base.drop_level) || 1,
      implicits: (base.implicits || []).map((implicit) => cleanText(mods[implicit]?.text) || implicit),
    })
    pools.set(id, {
      prefixes,
      suffixes,
      limits: limitsFor(base.item_class),
    })
  }
  craftBases.sort((a, b) => a.classLabel.localeCompare(b.classLabel) || a.name.localeCompare(b.name))
  const classOrder = CRAFT_CLASSES.map((id) => {
    const classBases = craftBases.filter((base) => base.itemClass === id)
    const subtypes = []
    for (const base of classBases) {
      if (!subtypes.some((entry) => entry.id === base.subtype)) {
        subtypes.push({ id: base.subtype, label: base.subtypeLabel })
      }
    }
    const subtypeOrder = [...ARMOUR_SUBTYPES, ...JEWEL_SUBTYPES, ...CASTER_SUBTYPES]
    subtypes.sort((a, b) => {
      const ai = subtypeOrder.findIndex((entry) => entry.id === a.id)
      const bi = subtypeOrder.findIndex((entry) => entry.id === b.id)
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
    })
    return {
      id,
      label: classes[id]?.name || id,
      subtypes,
    }
  }).filter((entry) => entry.subtypes.length)
  const classPools = new Map()
  for (const entry of classOrder) {
    for (const subtype of entry.subtypes) {
      const subtypeBases = craftBases.filter((base) => base.itemClass === entry.id && base.subtype === subtype.id)
      const subtypePools = subtypeBases.map((base) => pools.get(base.id))
      classPools.set(`${entry.id}:${subtype.id}`, {
        class: { id: entry.id, label: entry.label },
        subtype,
        limits: limitsFor(entry.id),
        prefixes: mergeSide(subtypePools, 'prefixes'),
        suffixes: mergeSide(subtypePools, 'suffixes'),
        bases: subtypeBases.length,
      })
    }
  }
  return { classes: classOrder, bases: craftBases, pools, classPools }
}

export async function craftIndex(root, userAgent) {
  if (!indexPromise) {
    indexPromise = (async () => {
      const dir = path.join(root, 'data', 'repoe')
      const [bases, mods, byBase, classes] = await Promise.all(
        FILES.map((name) => loadFile(dir, name, userAgent)),
      )
      return buildIndex(bases, mods, byBase, classes)
    })().catch((error) => {
      indexPromise = null
      throw error
    })
  }
  return indexPromise
}

export async function craftBases(root, userAgent) {
  const index = await craftIndex(root, userAgent)
  return { classes: index.classes, bases: index.bases }
}

export async function craftPool(root, userAgent, baseId) {
  const index = await craftIndex(root, userAgent)
  const base = index.bases.find((entry) => entry.id === baseId)
  const pool = index.pools.get(baseId)
  if (!base || !pool) return null
  return { base, ...pool }
}

export async function craftClassPool(root, userAgent, itemClass, subtype) {
  const index = await craftIndex(root, userAgent)
  const entry = index.classes.find((item) => item.id === itemClass)
  if (!entry) return null
  const subtypeId = subtype || entry.subtypes[0]?.id
  return index.classPools.get(`${itemClass}:${subtypeId}`) || null
}
