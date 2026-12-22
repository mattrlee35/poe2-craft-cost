# poe2-craft-cost

Track Path of Exile 2 crafting spend.

Pick the crafting items you used, enter quantities, and the app totals the cost from [poe.ninja](https://poe.ninja) prices for the selected league.

The browser cannot call poe.ninja directly, so this project runs a small local server that fetches and caches the prices.

```bash
npm start
```

Then open http://localhost:5181
