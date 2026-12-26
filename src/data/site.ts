export const SITE = 'Exile Workbench';
export const GROUPS = [
  { name: 'Character', tools: [
    { href: '/character', name: 'Connect character', blurb: 'Bring in your passives, skills and gear with a Path of Building code.' },
    { href: '/planner', name: 'Build planner', blurb: 'Plan passives and ascendancy, pick skills and supports, and share the build as a link.' },
    { href: '/gems', name: 'Gem finder', blurb: 'See which supports the game recommends for a skill, and which skills suit a support.' },
    { href: '/resistances', name: 'Resistances', blurb: 'Add up your gear, see what you still need to reach the cap, and test it against a hit.' },
    { href: '/campaign', name: 'Campaign', blurb: 'Tick off every permanent bonus across the six acts, for each character.' },
  ] },
  { name: 'Items', tools: [
    { href: '/item', name: 'Item check', blurb: 'Paste an item to see its tiers, how well it rolled and what could fill its open slots.' },
    { href: '/crafting', name: 'Crafting', blurb: 'See every modifier a base can roll at your item level and lay out the item you are aiming for.' },
    { href: '/dps', name: 'Weapon DPS', blurb: 'Paste two weapons and see which one hits harder.' },
    { href: '/regex', name: 'Stash search', blurb: 'Choose modifiers and get a short search string to paste in game.' },
  ] },
  { name: 'Trade', tools: [
    { href: '/prices', name: 'Currency prices', blurb: 'What everything on the currency exchange trades for, with the past week of movement.' },
    { href: '/exchange', name: 'Exchange calculator', blurb: 'Convert one item into another, find a whole number ratio and check an offer.' },
    { href: '/stash', name: 'Stash value', blurb: 'List or paste your currency and see what it is worth right now.' },
    { href: '/budget', name: 'Craft budget', blurb: 'Work out how many tries a craft may take, what it costs and whether it pays.' },
  ] },
  { name: 'Endgame', tools: [
    { href: '/farming', name: 'Farming tracker', blurb: 'Time a session, log what you spend and find, and compare profit per hour.' },
    { href: '/temple', name: 'Temple', blurb: 'Sketch a Vaal Temple layout and check that every room connects to the entrance.' },
  ] },
];
