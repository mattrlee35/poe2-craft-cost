# poe2-craft-cost

Track Path of Exile 2 crafting spend and browse base modifiers.

The spend page totals the crafting items you used from [poe.ninja](https://poe.ninja) prices. The mods page lists the prefixes and suffixes a generic item category and subtype can roll.

The browser cannot call poe.ninja or the item data export directly, so this project runs a small local server that fetches and caches that data.

```bash
npm start
```

Then open http://localhost:5181 for spend, or http://localhost:5181/mods for category modifiers.
