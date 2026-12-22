const cards = [
  ["Aurcottas", "Item"],
  ["Black Smith Tools", "Item"],
  ["Counter Spell", "Spell"],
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
];

const spellText = {
  "Counter Spell": "Counter incoming spell card",
  "Sort Inventory": "Draw 2 cards then put 1 card on the bottom of your deck",
  "Polymorph": "Curse a Mythos - the cursed Mythos becomes a fluffle with 1 speed 1 attack dice 1 defense dice and 2 HP return this card to your deck instead of the discard if it is used on a mythos in a glacial biome",
  "Quick Switch": "Switch an in play Mythos with a Mythos from your hand",
  "Rune Summon": "Search your deck for a Mythos and deploy it to the battlefield",
};

module.exports = async function loadBasicCatalog() {
  const rows = [
    "Image,Name,Cost,Ability,Tag,Type,Live Status",
    ...cards.map(([name, type]) => `,${name},1,${spellText[name] || (name === "Healing Potion" ? "Heal a Mythos for 2 HP" : name === "Mana Potion" ? "Gain 4 mana" : name === "Hunting Bow" ? "Equipped mythos has +2 ranged attack dice when attacking" : name === "Wardens Shield" ? "Block all of the next incoming damage on this Mythos then this card is sent to the discard pile" : name === "Aurcottas" ? "Your Mythos movement this turn has +1 the Mythos movement has +2 if they start there movement in a Desert Biome" : name === "Shernade" ? "Deal 1 damage to all Mythos in a biome deal 2 damage if it is in a woodlands biome" : name === "Black Smith Tools" ? "Search your discard pile for a card and add it to your hand" : name === "Cursed Trinket" ? "Equipped Mythos takes 2 damage when moving into a darklands biome" : "Test ability")},${name === "Counter Spell" ? "Cultist" : ""},${type},Live`),
  ].join("\n");
  await require("../../basic-cards").refresh({ fetcher: async () => ({ ok: true, text: async () => rows }) });
};
