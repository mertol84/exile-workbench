# Exile Workbench

Path of Exile 2 tools in one static site, built with Astro, Preact and Node.js.

- Guides: build guides listed on the site, guide editor, guide page (for people who make builds for others)
- Character: connect character, build planner, passive finder, compare builds, respec plan, ascendancies, gem finder, support upgrades, skill details, resistances, rune finder, rune planner, requirements check, character sheet, stat totals, class compare, glossary
- Items: gear review, upgrade check, item check, sell check, crafting, modifier finder, affix names, item level guide, weapon DPS, armour compare, base finder, unique list, stash search
- Loot: loot filter, filter check, filter compare, drops by area, pickup guide, party split
- Trade: currency prices, market movers, price range, market index, most traded, price history, league prices, watchlist, exchange calculator, currency table, rank prices, stash value, stash history, currency guide, craft budget
- Progress: campaign checklist, levelling order, area levels, monster stats, map checklist, waystone check, farming tracker, savings goal, wealth log, temple planner, task list, backup

## Run it

    npm install
    npm run dev        # http://localhost:4321

## Update the data

    npm run data:game    # after each game patch
    npm run data:prices  # hourly
    npm run data:trade   # modifier ids of the trade site, when Path of Building updates them

All write to `public/data`, so rebuild and deploy afterwards. Keep the `.cache` folder between price updates; without it the script downloads 7 days of history again (about 100 MB).

`src/lib/calc` follows version 0.28.1 of Path of Building for PoE2 (commit `cce19dd`). For a newer one, carry over by hand what changed in its `src/Modules` and `src/Classes`, then write the game data again with `POB_SRC=<checkout> node scripts/port/data.mjs` and `POB_SRC=<checkout> node scripts/port/enums.mjs`. The answers in `tests/fixtures/pob-*.json.gz` are those of 0.28.1, so the tests that read them show every number the update changes.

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
- `src/lib/calc`: Path of Building's calculation; `calcWorker.ts` runs it in the background, and `src/lib/pobEngine.ts` is how pages ask it
- `scripts`: data downloads

## Data limits

- Modifier weights are not public, so crafting shows no odds.
- Gear review estimates tiers from the numbers, because Path of Building codes do not name modifiers.
- Item check needs text copied with Ctrl+Alt+C, in English.
- Sell check gives no prices. The modifiers it looks for and its limits in `src/lib/sell.ts` were set by hand on about twenty items whose asking prices were looked up in January 2027 (`tests/fixtures/sell-items.txt`), so check them again when the market changes. `src/data/build-demand.json` adjusts their points: it holds, for each item class, how many endgame build guides use each modifier and at which tier. It was counted on 2027-01-02 from 167 written guides and live characters: those for the builds in Reddit's 1.0 League Starter Build Index, or for the same skill where the listed video has no written version, and the verified and most of the creator builds on Mobalytics. Only their endgame setups count. Guides show what builds wear, not what sells, so a class with fewer than 12 guides keeps the plain points. Item check's grades are shown beside each modifier, and a mostly weak set costs points. Uniques get a trade search without a verdict. The modifier ids in `public/data/trade-stats.json` come from Path of Building; a modifier missing there is left out of the search.
- Resistances leaves out Armour, because sources disagree on the 1.0 formula.
- Temple rules for 1.0 are not confirmed, so tiers are set by hand.
- Rank prices only compares prices. Reforging recipes for 1.0 are not confirmed, so players enter how many items a combine takes.
- `src/lib/calc` is Path of Building's calculation written again in TypeScript (Path of Building is MIT licensed; its source at commit `cce19dd` is the reference for every formula, and its own mistakes are kept so the numbers agree). It covers the modifier store, the reader of modifier lines (ModParser), items, the passive tree and spec, the build with its skills, items and configuration, and CalcSetup, CalcPerform, CalcActiveSkill, CalcTriggers, CalcOffence and CalcDefence with their breakdowns. `tests/calc-engine.test.ts` and `calc-site.test.ts` compare it with answers written down from Path of Building's own code: whole characters with every number and breakdown line, and everything the pages ask. Its game data is `public/data/calc/*.json`, written from a Path of Building checkout by `scripts/port/data.mjs`, which uses the `wasmoon` dev dependency to read its Lua data files. Not carried over: Path of Building's interface, saving, undo, trade, item crafting, passive-tree links and timeless jewel data. The passive tree is the site's own, with a few facts it lacks copied from Path of Building into `TREE_FACTS` in `build/spec.ts`; these need checking after each patch. The gem finder and the character sheet use it. The character sheet shows the connected character as it is in its code, or without a code the planner's passives and skills (`src/lib/buildFile.ts`).
- Build planner works out each weapon set with `src/lib/calc` (see `src/lib/calc/plan.ts`), so its numbers are Path of Building's, not read from the game, and share its mistakes. "As the game shows it" uses Path of Building's Buffed mode and a normal monster of the character's level; "In a fight" uses the code's Configuration. Changes made in the gem finder's Configuration tab do not apply here. Items come from the connected character or pasted item text and are not part of a link. A set's own passives follow Path of Building's rules in `src/lib/weaponSets.ts`; the Weapon Mastery ids there need checking after each patch.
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
- Gem finder runs Path of Building's calculations (`src/lib/calc`) in the visitor's browser. The first visit downloads about 2 MB and starting takes a few seconds; until then the page shows the gems without numbers. It uses the Path of Building code of the connected character, with that code's Configuration settings, so a character connected before this was added has to be connected again. Without a character the numbers are for a level 1 character with nothing equipped. It shows Path of Building's sidebar stats, for a minion skill the minion's too, with the sidebar's own choices of skill part, stages, mines, minion and minion skill. A trigger gem such as Cast on Critical or Cast on Elemental Ailment takes skills as well as supports: the numbers are those of the skill socketed in it, worked out as triggered, and a skill that sits in a trigger gem in the build is worked out the same way. Path of Building needs another skill in the build to trigger from before it shows a trigger rate. The Configuration tab lists the options Path of Building would show for the build and skill; changes and custom modifiers are kept in this browser for that code and are not written back into the code. Config sets can be switched, copied, added, renamed and deleted in the same way. Pointing at an option, an item or a passive shows Path of Building's own note, with what ticking a box or choosing something else in a list would change. The Calcs tab is shown section by section, and a value with a breakdown opens Path of Building's own lines and modifier tables for it, and its Calculation Mode (Unbuffed, Buffed, In Combat, Effective DPS) can be changed. Breakdowns include the radius picture, drawn with Path of Building's camera but without its game screenshot, and the defence curves. Supports that are newer than the packed Path of Building are marked and do not change the numbers. Path of Building's test suite passes 1192 of 1218 tests on this engine; the rest need files or features that are not packed, such as trade and export scripts.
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
