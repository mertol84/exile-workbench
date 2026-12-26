export const SITE = 'Exile Workbench';
export const GROUPS = [
  { name: 'Character', tools: [
    { href: '/character', name: 'Connect character', blurb: 'Bring in your passives, skills and gear with a Path of Building code.' },
    { href: '/planner', name: 'Build planner', blurb: 'Plan passives and ascendancy, pick skills and supports, and share the build as a link.' },
    { href: '/passives', name: 'Passive finder', blurb: 'Search the tree for a stat and see how many points each passive is from your build.' },
    { href: '/compare', name: 'Compare builds', blurb: 'Put a guide or a friend’s build next to yours to see what differs.' },
    { href: '/respec', name: 'Respec plan', blurb: 'Get a step by step order for changing your passives into another build.' },
    { href: '/ascendancies', name: 'Ascendancies', blurb: 'Compare what each ascendancy offers, or search them all for a stat.' },
    { href: '/gems', name: 'Gem finder', blurb: 'See which supports the game recommends for a skill, and which skills suit a support.' },
    { href: '/supports', name: 'Support upgrades', blurb: 'See higher ranks and recommended supports for the skills you use.' },
    { href: '/resistances', name: 'Resistances', blurb: 'Add up your gear, see what you still need to reach the cap, and test it against a hit.' },
  ] },
  { name: 'Items', tools: [
    { href: '/gear', name: 'Gear review', blurb: 'Rank the modifiers on your equipped gear and find the pieces to replace first.' },
    { href: '/upgrade', name: 'Upgrade check', blurb: 'Paste a new item to see what changes against the one you have equipped.' },
    { href: '/item', name: 'Item check', blurb: 'Paste an item to see its tiers, how well it rolled and what could fill its open slots.' },
    { href: '/crafting', name: 'Crafting', blurb: 'See every modifier a base can roll at your item level and lay out the item you are aiming for.' },
    { href: '/modifiers', name: 'Modifier finder', blurb: 'Search for a modifier and see every item type that can roll it.' },
    { href: '/item-levels', name: 'Item level guide', blurb: 'See which item level a base needs before its best modifiers can roll.' },
    { href: '/dps', name: 'Weapon DPS', blurb: 'Paste two weapons and see which one hits harder.' },
    { href: '/regex', name: 'Stash search', blurb: 'Choose modifiers and get a short search string to paste in game.' },
  ] },
  { name: 'Trade', tools: [
    { href: '/prices', name: 'Currency prices', blurb: 'What everything on the currency exchange trades for, with the past week of movement.' },
    { href: '/movers', name: 'Market movers', blurb: 'What rose and fell the most over a day, three days or a week.' },
    { href: '/history', name: 'Price history', blurb: 'Chart any two items against each other over the past week.' },
    { href: '/watchlist', name: 'Watchlist', blurb: 'Follow the prices you care about and see when they reach your target.' },
    { href: '/exchange', name: 'Exchange calculator', blurb: 'Convert one item into another, find a whole number ratio and check an offer.' },
    { href: '/ranks', name: 'Rank prices', blurb: 'Compare a Greater or Perfect rune or essence with the lower ranks below it.' },
    { href: '/stash', name: 'Stash value', blurb: 'List or paste your currency and see what it is worth right now.' },
    { href: '/budget', name: 'Craft budget', blurb: 'Work out how many tries a craft may take, what it costs and whether it pays.' },
  ] },
  { name: 'Progress', tools: [
    { href: '/campaign', name: 'Campaign', blurb: 'Tick off every permanent bonus across the six acts, for each character.' },
    { href: '/levelling', name: 'Levelling order', blurb: 'See the order for your passives, how many points you have left, and where they could go.' },
    { href: '/waystones', name: 'Waystone check', blurb: 'Mark modifiers your build cannot handle, then paste waystones to spot them.' },
    { href: '/farming', name: 'Farming tracker', blurb: 'Time a session, log what you spend and find, and compare profit per hour.' },
    { href: '/goal', name: 'Savings goal', blurb: 'See how many hours of farming stand between you and something you want.' },
    { href: '/temple', name: 'Temple', blurb: 'Sketch a Vaal Temple layout and check that every room connects to the entrance.' },
    { href: '/backup', name: 'Backup', blurb: 'Save everything the tools remember to a file, or move it to another device.' },
  ] },
];
/** Shown first on the home page, in this order. */
export const FEATURED = ['/planner', '/item', '/prices', '/gear', '/crafting', '/campaign'].map((href) => GROUPS.flatMap((g) => g.tools).find((t) => t.href === href)!);
