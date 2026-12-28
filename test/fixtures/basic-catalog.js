const cards = [
  ["Aurcottas", "Item"],
  ["Black Smith Tools", "Item"],
  ["Counter Sigil", "Spell"],
  ["Cursed Trinket", "Equip"],
  ["Healing Potion", "Item"],
  ["Hunting Bow", "Equip"],
  ["Sort Inventory", "Spell"],
  ["Mana Potion", "Item"],
  ["Polymorph", "Spell"],
  ["Quick Switch", "Spell"],
  ["Rune Summon", "Spell"],
  ["Shernade", "Item"],
  ["Wardens Shield", "Equip"],
  ["Old Fishing Rod", "Equip"],
  ["Dark Leader Mardoon", "Summoner"],
  ["Alchemist Trainee", "Summoner"],
  ["Wind Ward Evoker", "Summoner"],
  ["Frost Gaurd Evoker", "Summoner"],
  ["Kazim Journeyman", "Summoner"],
];

const tags = { "Counter Sigil": "Cultist", "Dark Leader Mardoon": "Legendary Cultist", "Healing Potion": "Alchemist Potion", "Mana Potion": "Alchemist Potion" };

const spellText = {
  "Dark Leader Mardoon": "Summon a Demon Mythos from your deck",
  "Alchemist Trainee": "\"Search your deck for a basic card, if it's an alchemist card you may play it for 0 mana\"",
  "Wind Ward Evoker": "Move a Mythos 1 space",
  "Frost Gaurd Evoker": "\"Counter enemy mythos movement, if that mythos is in a glacial biome, they are now stuck\"",
  "Kazim Journeyman": "\"The next spell you play this turn cost 1 mana, if you have a mythos in a desert biome, send the spell card played to the deck instead of the discard pile\"",
  "Counter Sigil": "Counter incoming basic card",
  "Sort Inventory": "Draw 2 cards then put 1 card on the bottom of your deck",
  "Polymorph": "Curse a Mythos - the cursed Mythos becomes a fluffle with 1 speed 1 attack dice 1 defense dice and 2 HP return this card to your deck instead of the discard if it is used on a mythos in a glacial biome",
  "Quick Switch": "Switch an in play Mythos with a Mythos from your hand",
  "Rune Summon": "Search your deck for a Mythos and deploy it to the battlefield",
};

module.exports = async function loadBasicCatalog() {
  const rows = [
    "Image,Name,Cost,Ability,Tag,Type,Live Status",
    ...cards.map(([name, type]) => `,${name},${type === "Summoner" ? "" : 1},${spellText[name] || (name === "Healing Potion" ? "Heal a Mythos for 2 HP" : name === "Mana Potion" ? "Gain 4 mana" : name === "Hunting Bow" ? "Equipped mythos has +2 ranged attack dice when attacking" : name === "Wardens Shield" ? "Block all of the next incoming damage on this Mythos then this card is sent to the discard pile" : name === "Aurcottas" ? "Your Mythos movement this turn has +1 the Mythos movement has +2 if they start there movement in a Desert Biome" : name === "Shernade" ? "Deal 1 damage to all Mythos in a biome deal 2 damage if it is in a woodlands biome" : name === "Black Smith Tools" ? "Search your discard pile for a card and add it to your hand" : name === "Cursed Trinket" ? "Equipped Mythos takes 2 damage when moving into a darklands biome" : "Test ability")},${tags[name] || ""},${type},Live`),
  ].join("\n");
  await require("../../basic-cards").refresh({ fetcher: async () => ({ ok: true, text: async () => rows }) });
};
