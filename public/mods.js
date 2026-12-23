const classSelect = document.querySelector('#itemClass')
const subtypesEl = document.querySelector('#subtypes')
const ilvlInput = document.querySelector('#ilvl')
const statusEl = document.querySelector('#status')
const prefixesEl = document.querySelector('#prefixes')
const suffixesEl = document.querySelector('#suffixes')
const prefixQuery = document.querySelector('#prefixQuery')
const suffixQuery = document.querySelector('#suffixQuery')
const itemNameEl = document.querySelector('#itemName')
const itemClassLabel = document.querySelector('#itemClassLabel')
const itemMetaEl = document.querySelector('#itemMeta')

const STORAGE_KEY = 'poe2-craft-mods'

const state = {
  classes: [],
  itemClass: '',
  subtype: '',
  pool: null,
  ilvl: 82,
  expanded: new Set(),
}

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    itemClass: state.itemClass,
    subtype: state.subtype,
    ilvl: state.ilvl,
  }))
}

function currentClass() {
  return state.classes.find((entry) => entry.id === state.itemClass)
}

function bestAvailable(group) {
  return group.mods.find((mod) => mod.level <= state.ilvl) || group.mods[0]
}

function renderSubtypes() {
  const subtypes = currentClass()?.subtypes || []
  const show = subtypes.length > 1
  subtypesEl.hidden = !show
  if (!subtypes.some((entry) => entry.id === state.subtype)) {
    state.subtype = subtypes[0]?.id || ''
  }
  subtypesEl.replaceChildren(
    ...subtypes.map((entry) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = entry.label
      button.classList.toggle('active', entry.id === state.subtype)
      button.addEventListener('click', () => {
        selectPool(state.itemClass, entry.id).catch((error) => {
          statusEl.textContent = error.message
        })
      })
      return button
    }),
  )
}

function renderSide(container, groups, query) {
  const needle = query.trim().toLowerCase()
  container.replaceChildren()
  if (!state.pool) {
    const empty = document.createElement('p')
    empty.className = 'empty'
    empty.textContent = 'Choose a category to see its modifiers.'
    container.append(empty)
    return
  }
  const head = document.createElement('div')
  head.className = 'mod-table-head'
  head.innerHTML = '<span></span><span>Affix</span><span>Tiers</span><span>ILvl</span>'
  container.append(head)
  for (const group of groups) {
    const visible = group.mods.filter((mod) => {
      if (!needle) return true
      return `${mod.text} ${mod.name} ${group.group} ${group.text}`.toLowerCase().includes(needle)
    })
    if (!visible.length) continue
    const open = state.expanded.has(group.group) || Boolean(needle)
    const block = document.createElement('article')
    block.className = 'mod-group'
    const best = bestAvailable(group)
    const summary = document.createElement('button')
    summary.type = 'button'
    summary.className = 'mod-summary'
    summary.setAttribute('aria-expanded', String(open))
    const chevron = document.createElement('span')
    chevron.className = 'mod-chevron'
    chevron.textContent = open ? '▾' : '▸'
    const name = document.createElement('span')
    name.className = 'mod-name'
    name.textContent = group.text
    const tiers = document.createElement('span')
    tiers.className = 'mod-count'
    tiers.textContent = String(group.mods.length)
    const level = document.createElement('span')
    level.className = 'mod-level'
    level.textContent = String(best?.level || '')
    summary.append(chevron, name, tiers, level)
    summary.addEventListener('click', () => {
      if (state.expanded.has(group.group)) state.expanded.delete(group.group)
      else state.expanded.add(group.group)
      render()
    })
    block.append(summary)
    if (open) {
      const tiersEl = document.createElement('div')
      tiersEl.className = 'mod-tiers'
      for (const mod of visible) {
        const row = document.createElement('div')
        row.className = 'mod-row'
        if (mod.level > state.ilvl) row.classList.add('locked')
        const tier = document.createElement('span')
        tier.className = 'mod-tier'
        tier.textContent = `T${mod.tier}`
        const text = document.createElement('span')
        text.className = 'mod-text'
        text.textContent = mod.text
        const modLevel = document.createElement('span')
        modLevel.className = 'mod-level'
        modLevel.textContent = `ilvl ${mod.level}`
        row.append(tier, text, modLevel)
        tiersEl.append(row)
      }
      block.append(tiersEl)
    }
    container.append(block)
  }
}

function renderItem() {
  const category = state.pool?.class
  const subtype = state.pool?.subtype
  itemClassLabel.textContent = 'Category'
  itemNameEl.textContent = category
    ? (subtype && subtype.id !== 'generic' ? `${category.label} · ${subtype.label}` : category.label)
    : 'Choose a category'
  itemMetaEl.textContent = category
    ? `Item level ${state.ilvl} · ${state.pool.limits.prefix} prefixes · ${state.pool.limits.suffix} suffixes`
    : ''
}

function render() {
  renderSubtypes()
  renderItem()
  renderSide(prefixesEl, state.pool?.prefixes || [], prefixQuery.value)
  renderSide(suffixesEl, state.pool?.suffixes || [], suffixQuery.value)
}

async function selectPool(itemClass, subtype) {
  state.itemClass = itemClass
  state.subtype = subtype || ''
  state.expanded = new Set()
  classSelect.value = itemClass
  renderSubtypes()
  saveState()
  statusEl.textContent = 'Loading modifiers…'
  const params = new URLSearchParams({ class: itemClass })
  if (state.subtype) params.set('subtype', state.subtype)
  const response = await fetch(`/api/craft/pool?${params}`)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Could not load modifiers')
  state.pool = data
  state.subtype = data.subtype?.id || state.subtype
  statusEl.textContent = `${data.prefixes.length} prefix groups · ${data.suffixes.length} suffix groups`
  render()
}

async function loadClasses() {
  statusEl.textContent = 'Loading item data…'
  const response = await fetch('/api/craft/bases')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Could not load categories')
  state.classes = data.classes || []
  classSelect.replaceChildren(
    ...state.classes.map((entry) => {
      const option = document.createElement('option')
      option.value = entry.id
      option.textContent = entry.label
      return option
    }),
  )
  const saved = loadSaved()
  if (saved.ilvl) {
    state.ilvl = Number(saved.ilvl) || 82
    ilvlInput.value = String(state.ilvl)
  }
  state.itemClass = state.classes.some((entry) => entry.id === saved.itemClass)
    ? saved.itemClass
    : state.classes[0]?.id || ''
  const subtypes = currentClass()?.subtypes || []
  state.subtype = subtypes.some((entry) => entry.id === saved.subtype)
    ? saved.subtype
    : subtypes[0]?.id || ''
  classSelect.value = state.itemClass
  renderSubtypes()
}

classSelect.addEventListener('change', async () => {
  const subtypes = state.classes.find((entry) => entry.id === classSelect.value)?.subtypes || []
  try {
    await selectPool(classSelect.value, subtypes[0]?.id || '')
  } catch (error) {
    statusEl.textContent = error.message
  }
})

ilvlInput.addEventListener('change', () => {
  state.ilvl = Math.max(1, Math.min(100, Math.floor(Number(ilvlInput.value) || 1)))
  ilvlInput.value = String(state.ilvl)
  saveState()
  render()
})

prefixQuery.addEventListener('input', () => renderSide(prefixesEl, state.pool?.prefixes || [], prefixQuery.value))
suffixQuery.addEventListener('input', () => renderSide(suffixesEl, state.pool?.suffixes || [], suffixQuery.value))

async function start() {
  try {
    await loadClasses()
    if (state.itemClass) await selectPool(state.itemClass, state.subtype)
    else {
      statusEl.textContent = 'No item categories found'
      render()
    }
  } catch (error) {
    statusEl.textContent = error.message
  }
}

start()
