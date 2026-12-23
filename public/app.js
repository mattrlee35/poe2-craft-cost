const leagueSelect = document.querySelector('#league')
const queryInput = document.querySelector('#query')
const categoriesNav = document.querySelector('#categories')
const catalogEl = document.querySelector('#catalog')
const statusEl = document.querySelector('#status')
const updatedEl = document.querySelector('#updated')
const rateEl = document.querySelector('#rate')
const totalsEl = document.querySelector('#totals')
const usedEl = document.querySelector('#used')
const resetButton = document.querySelector('#reset')

const STORAGE_KEY = 'poe2-craft-cost'

const state = {
  league: '',
  category: '',
  query: '',
  items: [],
  rates: {},
  quantities: {},
}

function money(value) {
  if (value == null || Number.isNaN(Number(value))) return '—'
  const number = Number(value)
  if (number === 0) return '0'
  if (number >= 100) return Math.round(number).toLocaleString()
  if (number >= 10) return number.toLocaleString(undefined, { maximumFractionDigits: 1 })
  if (number >= 1) return number.toLocaleString(undefined, { maximumFractionDigits: 2 })
  if (number >= 0.01) return number.toLocaleString(undefined, { maximumFractionDigits: 3 })
  return number.toLocaleString(undefined, { maximumFractionDigits: 4 })
}

function unitPrice(item) {
  if (item.divine >= 1) return `${money(item.divine)} div`
  if (item.exalted != null) return `${money(item.exalted)} ex`
  return `${money(item.divine)} div`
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
    league: state.league,
    quantities: state.quantities,
  }))
}

function setStatus(message) {
  statusEl.textContent = message
}

function quantityOf(id) {
  return Math.max(0, Number(state.quantities[id]) || 0)
}

function setQuantity(id, value) {
  const next = Math.max(0, Math.floor(Number(value) || 0))
  if (next) state.quantities[id] = next
  else delete state.quantities[id]
  saveState()
  renderCatalog()
  renderSummary()
}

function quantityControls(item) {
  const qty = document.createElement('div')
  qty.className = 'qty'
  const minus = document.createElement('button')
  minus.type = 'button'
  minus.textContent = '−'
  minus.setAttribute('aria-label', `Decrease ${item.name}`)
  minus.addEventListener('click', () => setQuantity(item.id, quantityOf(item.id) - 1))
  const input = document.createElement('input')
  input.type = 'number'
  input.min = '0'
  input.step = '1'
  input.size = 1
  input.value = String(quantityOf(item.id) || '')
  input.placeholder = '0'
  input.setAttribute('aria-label', `${item.name} quantity`)
  input.addEventListener('change', () => setQuantity(item.id, input.value))
  const plus = document.createElement('button')
  plus.type = 'button'
  plus.textContent = '+'
  plus.setAttribute('aria-label', `Increase ${item.name}`)
  plus.addEventListener('click', () => setQuantity(item.id, quantityOf(item.id) + 1))
  const price = document.createElement('div')
  price.className = 'item-price'
  price.textContent = unitPrice(item)
  minus.className = 'qty-minus'
  input.className = 'qty-input'
  plus.className = 'qty-plus'
  qty.append(price, minus, input, plus)
  return qty
}

function categoryIds() {
  return [...new Set(state.items.map((item) => item.category))]
}

function ensureCategory() {
  const ids = categoryIds()
  if (!ids.includes(state.category)) state.category = ids[0] || ''
}

function visibleItems() {
  const needle = state.query.trim().toLowerCase()
  return state.items.filter((item) => {
    if (needle) return item.name.toLowerCase().includes(needle)
    return item.category === state.category
  })
}

function usedItems() {
  return state.items
    .map((item) => ({ ...item, quantity: quantityOf(item.id) }))
    .filter((item) => item.quantity > 0)
}

function totals() {
  return usedItems().reduce((sum, item) => {
    sum.divine += item.divine * item.quantity
    sum.exalted += (item.exalted || 0) * item.quantity
    sum.chaos += (item.chaos || 0) * item.quantity
    return sum
  }, { divine: 0, exalted: 0, chaos: 0 })
}

function renderRate() {
  rateEl.replaceChildren()
  if (!state.rates.exaltedPerDivine) {
    rateEl.hidden = true
    return
  }
  const exaltedIcon = document.createElement('img')
  exaltedIcon.alt = 'Exalted Orb'
  exaltedIcon.src = state.rates.exaltedIcon
  const exaltedPrice = document.createElement('span')
  exaltedPrice.textContent = money(state.rates.exaltedPerDivine)
  const equals = document.createElement('span')
  equals.textContent = '='
  const divineIcon = document.createElement('img')
  divineIcon.alt = 'Divine Orb'
  divineIcon.src = state.rates.divineIcon
  const one = document.createElement('span')
  one.textContent = '1'
  rateEl.append(exaltedIcon, exaltedPrice, equals, divineIcon, one)
  rateEl.hidden = false
}

function renderCategories() {
  ensureCategory()
  const labels = new Map()
  for (const item of state.items) labels.set(item.category, item.categoryLabel)
  categoriesNav.replaceChildren(
    ...[...labels.entries()].map(([id, label]) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.classList.toggle('active', state.category === id)
      button.addEventListener('click', () => {
        state.category = id
        renderCategories()
        renderCatalog()
        renderStatus()
      })
      return button
    }),
  )
}

function renderStatus() {
  if (!state.items.length) {
    setStatus('No crafting prices for this league')
    return
  }
  const label = state.items.find((item) => item.category === state.category)?.categoryLabel || 'Crafting'
  const count = state.items.filter((item) => item.category === state.category).length
  setStatus(`${count} ${label.toLowerCase()} items`)
}

function renderCatalog() {
  const items = visibleItems()
  catalogEl.replaceChildren()
  if (!items.length) {
    const empty = document.createElement('p')
    empty.className = 'empty'
    empty.style.padding = '1rem'
    empty.textContent = state.items.length
      ? 'No crafting items match that search.'
      : 'poe.ninja has no crafting prices for this league yet.'
    catalogEl.append(empty)
    return
  }
  for (const item of items) {
    const row = document.createElement('article')
    row.className = 'item'
    const icon = document.createElement('img')
    icon.src = item.icon
    icon.alt = ''
    const info = document.createElement('div')
    info.className = 'item-info'
    const name = document.createElement('div')
    name.className = 'item-name'
    name.textContent = item.name
    info.append(name)

    const qty = quantityControls(item)

    const used = quantityOf(item.id)
    row.classList.toggle('used', used > 0)
    row.append(icon, info, qty)
    catalogEl.append(row)
  }
}

function renderSummary() {
  const spent = totals()
  const rows = [
    ['Divine', spent.divine, state.rates.divineIcon],
    ['Exalted', spent.exalted, state.rates.exaltedIcon],
    ['Chaos', spent.chaos, state.rates.chaosIcon],
  ]
  totalsEl.replaceChildren(
    ...rows.map(([label, value, iconSrc]) => {
      const row = document.createElement('div')
      row.className = 'total-row'
      const left = document.createElement('span')
      if (iconSrc) {
        const icon = document.createElement('img')
        icon.src = iconSrc
        icon.alt = label
        left.append(icon)
      }
      left.append(document.createTextNode(label))
      const amount = document.createElement('strong')
      amount.textContent = money(value)
      row.append(left, amount)
      return row
    }),
  )

  const used = usedItems()
  usedEl.replaceChildren()
  if (!used.length) {
    const empty = document.createElement('li')
    empty.className = 'empty'
    empty.textContent = 'No items selected yet.'
    usedEl.append(empty)
    return
  }
  for (const item of used) {
    const row = document.createElement('li')
    const icon = document.createElement('img')
    icon.className = 'used-icon'
    icon.src = item.icon
    icon.alt = ''
    const name = document.createElement('span')
    name.className = 'used-name'
    name.textContent = item.name
    const cost = document.createElement('span')
    cost.className = 'used-cost'
    cost.textContent = unitPrice({
      divine: item.divine * item.quantity,
      exalted: item.exalted == null ? null : item.exalted * item.quantity,
    })
    const input = document.createElement('input')
    input.type = 'number'
    input.min = '0'
    input.step = '1'
    input.value = String(item.quantity)
    input.className = 'used-qty'
    input.setAttribute('aria-label', `${item.name} quantity`)
    input.addEventListener('change', () => setQuantity(item.id, input.value))
    row.append(icon, name, input, cost)
    usedEl.append(row)
  }
}

async function loadLeagues() {
  const response = await fetch('/api/leagues')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Could not load leagues')
  leagueSelect.replaceChildren(
    ...data.leagues.map((league) => {
      const option = document.createElement('option')
      option.value = league.id
      option.textContent = league.name
      return option
    }),
  )
  const saved = loadSaved()
  const preferred = saved.league && data.leagues.some((league) => league.id === saved.league)
    ? saved.league
    : data.leagues[0]?.id
  leagueSelect.value = preferred || ''
  state.league = leagueSelect.value
  state.quantities = saved.quantities || {}
}

async function loadCatalog() {
  setStatus('Loading poe.ninja prices…')
  const response = await fetch(`/api/catalog?league=${encodeURIComponent(state.league)}`)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Could not load prices')
  state.items = data.items || []
  state.rates = data.rates || {}
  updatedEl.replaceChildren()
  if (data.updatedAt) {
    const label = document.createElement('span')
    label.textContent = 'Prices updated'
    const when = document.createElement('span')
    when.textContent = new Date(data.updatedAt).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    updatedEl.append(label, when)
  }
  renderRate()
  renderCategories()
  renderCatalog()
  renderSummary()
  renderStatus()
}

leagueSelect.addEventListener('change', async () => {
  state.league = leagueSelect.value
  saveState()
  try {
    await loadCatalog()
  } catch (error) {
    setStatus(error.message)
  }
})

queryInput.addEventListener('input', () => {
  state.query = queryInput.value
  renderCatalog()
})

resetButton.addEventListener('click', () => {
  state.quantities = {}
  saveState()
  renderCatalog()
  renderSummary()
})

async function start() {
  try {
    await loadLeagues()
    await loadCatalog()
  } catch (error) {
    setStatus(error.message)
  }
}

start()
