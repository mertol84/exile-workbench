# Exile Workbench

Path of Exile 2 tools in one static site, built with Astro, Preact and Node.js.

- Character: connect character, build planner, passive finder, compare builds, respec plan, ascendancies, gem finder, support upgrades, resistances, stat totals
- Items: gear review, upgrade check, item check, crafting, modifier finder, affix names, item level guide, weapon DPS, stash search
- Loot: loot filter, filter check, pickup guide, party split
- Trade: currency prices, market movers, price range, price history, league prices, watchlist, exchange calculator, currency table, rank prices, stash value, craft budget
- Progress: campaign checklist, levelling order, waystone check, farming tracker, savings goal, wealth log, temple planner, backup

## Run it

    npm install
    npm run dev        # http://localhost:4321

## Update the data

    npm run data:game    # after each game patch
    npm run data:prices  # hourly

Both write to `public/data`, so rebuild and deploy afterwards. Keep the `.cache` folder between price updates; without it the script downloads 7 days of history again (about 100 MB).

## Check and publish

    npm test
    npx astro check
    SITE_URL=https://your-domain.example npm run build   # output in dist/

`.github/workflows/deploy.yml` publishes to GitHub Pages on every push to `main` and every hour with new prices. If the price download fails, the live site stays as it was. GitHub pauses scheduled runs after 60 days without repository activity; turn them back on in the Actions tab.

## Where things are

- `src/data/site.ts`: site name and tool list, which feeds the menu and home page
- `src/data/campaign.json`: campaign checklist, written by hand
- `src/lib/backup.ts`: list of what is kept in the browser; add new keys here so backups include them
- `src/lib`: tool logic, tested in `tests`
- `scripts`: data downloads

## Data limits

- Modifier weights are not public, so crafting shows no odds.
- Gear review estimates tiers from the numbers, because Path of Building codes do not name modifiers.
- Item check needs text copied with Ctrl+Alt+C, in English.
- Resistances leaves out Armour, because sources disagree on the 1.0 formula.
- Temple rules for 1.0 are not confirmed, so tiers are set by hand.
- Rank prices only compares prices. Reforging recipes for 1.0 are not confirmed, so players enter how many items a combine takes.
- Stat totals adds up the lines written on gear and passives. It does not work out final values such as total Life, and it guesses which modifiers only change their own item from their wording and slot.
- Affix names reads magic item names. Rare item names say nothing about their modifiers.
- Respec plan covers the main tree only and does not show gold costs.
- Loot filters cannot be loaded into the game from here. Filter check compares names with `public/data/names.json`, and the loot filter matches a character's gear with `public/data/gear.json`, so run `npm run data:game` after each patch. Alert sounds cannot be played on the page.
- Uncut support gems share one filter rule, because it is not confirmed that filters can tell their levels apart.
- Connect character reads Path of Building export codes. Direct sign-in needs a GGG API application, which GGG was not accepting in December 2026, and a server to hold its secret.

Not affiliated with or endorsed by Grinding Gear Games.
