# Exile Workbench

Path of Exile 2 tools in one static site, built with Astro, Preact and Node.js.

- Guides: build guides listed on the site, guide editor, guide page (for people who make builds for others)
- Character: connect character, build planner, passive finder, compare builds, respec plan, ascendancies, gem finder, support upgrades, skill details, resistances, rune finder, rune planner, requirements check, stat totals, class compare, glossary
- Items: gear review, upgrade check, item check, crafting, modifier finder, affix names, item level guide, weapon DPS, armour compare, base finder, unique list, stash search
- Loot: loot filter, filter check, filter compare, drops by area, pickup guide, party split
- Trade: currency prices, market movers, price range, market index, most traded, price history, league prices, watchlist, exchange calculator, currency table, rank prices, stash value, stash history, currency guide, craft budget
- Progress: campaign checklist, levelling order, area levels, monster stats, map checklist, waystone check, farming tracker, savings goal, wealth log, temple planner, task list, backup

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
- `src/data/guides`: guide files listed on the site, one page each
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
- Item cards on Connect character work out Armour, Evasion, Energy Shield, block and weapon damage from the base type, quality and the item's own modifiers, unless the code states them. They can be a point or two off the game.
- The passive tree is drawn with the game's own icons, frames and class pictures, from the sheets Grinding Gear Games publishes with the tree. `npm run data:game` saves them in `public/data/tree` beside the tree data, so the two always match. Zoomed far out, passives are plain dots. Ascendancies sit inside the circle in the middle, as in the game.
- Item pictures are loaded from RePoE when the page is viewed, using the paths in `public/data/icons.json`; they are not stored in this site. An item without a picture, or one that fails to load, shows a line drawing. Uniques use their own art, and other items the art of their base. Skills and supports show their gem, or the skill's own icon when the gem has no art. Item cards show each socketed rune's picture.
- Connect character reads Path of Building export codes. Direct sign-in needs a GGG API application, which GGG was not accepting in December 2026, and a server to hold its secret.
- Rune finder takes "Armour" to mean helmets, body armour, gloves, boots, shields and foci, because the data does not spell it out.
- Rune planner only counts plain resistance lines on armour, shields and foci. Conditional lines, maximum resistances and runes without a price are listed but not planned.
- Requirements check uses each base's requirements. Modifiers that change requirements are flagged, not worked out, attributes are an estimate the player can correct, and skill gem requirements are not checked.
- Gem finder works out one hit of a skill from the gem's numbers, the main hand weapon for attacks, and the plain lines on gear, jewels and passives ("20% increased Spell Damage"). Lines with a condition, ailments, minions, damage over time, enemy resistances and gem quality are left out. About one support in five changes these numbers; the lines of the others are shown as text. Support lines with a simple condition get a tick box, and the gem level comes from the Path of Building code when it has one. It is an estimate, not Path of Building.
- Gem pictures are loaded from RePoE when the page is viewed, using the paths in `public/data/gems.json`. A gem without a picture shows a line drawing.
- Skill details shows numbers for the gem alone. Quality lines show the bonus at 20% quality.
- Unique list has names and item classes only, with no modifiers or prices.
- Monster stats shows base values for a normal monster. It does not work out hit chance, evade chance or damage reduction, because the 1.0 formulas are not confirmed.
- Currency guide uses the game's own descriptions, which do not say which modifier an essence or similar item adds. The data also holds items left over from the first game; items without a price are hidden until asked for.
- Area levels lists areas by level, because area ids do not follow the story. The data has no boss names, only whether an area has a boss.
- Map checklist comes from the game data, so it may include maps that cannot be reached.
- Drops by area uses each base's drop level. It is not a drop rate, and the data does not show which bases only come from certain content.
- Base finder shows bases before quality and modifiers.
- Armour compare reads only the defences written on the item. Its 20% quality figures can be off by one or two because the game rounds what it shows.
- Filter compare treats rules with identical conditions as the same rule, and tests drops against a fixed set of example items.
- Market index and Most traded cover the latest hour of trade only, because older trade volumes are not kept.
- Stash history prices today's stash list through the past week. It does not know what was gained or spent.

- Guides are not stored on a server. A guide file added to `src/data/guides` becomes a page at `/guides/<file name>` with its own title for link previews (see the README in that folder). Any other guide travels inside its link or as a file, or as `/guide?src=` when the file is hosted somewhere public.

Not affiliated with or endorsed by Grinding Gear Games.
