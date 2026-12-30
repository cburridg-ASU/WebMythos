(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./mythos-data"), require("./basic-cards"));
  else root.UnifiedCards = factory(MythosData, BasicCards);
})(typeof globalThis !== "undefined" ? globalThis : this, function (mythosData, basicCards) {
  const deckSize = 30;
  const minimumMythos = 6;
  const mythosRef = mythosData.mythosRef;
  const basicRef = (id) => `basic:${id}`;
  const unitRef = mythosData.unitRef;
  const isUnit = (ref) => typeof ref === "string" && ref.startsWith("unit:");
  const unitId = (ref) => isUnit(ref) ? ref.slice(5) : null;

  function get(ref) {
    if (typeof ref !== "string") return null;
    if (ref.startsWith("mythos:")) {
      const mythos = mythosData.catalog.find((item) => item.id === ref.slice(7));
      return mythos ? { kind: "mythos", data: mythos } : null;
    }
    if (ref.startsWith("basic:")) {
      const card = basicCards.byId.get(ref.slice(6));
      return card ? { kind: "basic", data: card } : null;
    }
    return null;
  }

  function copyLimit(card) {
    return (card.data.tags || []).some((tag) => tag.toLowerCase() === "legendary") ? 1 : 4;
  }

  function validDraft(deck) {
    if (!Array.isArray(deck) || deck.length > deckSize) return false;
    const counts = new Map();
    return deck.every((ref) => {
      const card = get(ref);
      if (!card) return false;
      const count = (counts.get(ref) || 0) + 1;
      counts.set(ref, count);
      return count <= copyLimit(card);
    });
  }

  function validDeck(deck) {
    return validDraft(deck) && deck.length === deckSize && deck.filter((ref) => get(ref).kind === "mythos").length >= minimumMythos;
  }

  function canBuild() {
    if (basicCards.source === "unavailable") return false;
    const capacity = (kind, items) => items.reduce((total, data) => total + copyLimit({ kind, data }), 0);
    const mythosCapacity = capacity("mythos", mythosData.catalog);
    return mythosCapacity >= minimumMythos && mythosCapacity + capacity("basic", basicCards.catalog) >= deckSize;
  }

  function fill(draft, random = Math.random) {
    if (!validDraft(draft)) throw new Error("Cannot fill an invalid deck.");
    const result = draft.slice();
    const refs = [
      ...mythosData.catalog.map((item) => mythosRef(item.id)),
      ...basicCards.catalog.map((item) => basicRef(item.id)),
    ];
    while (result.length < deckSize) {
      const needMythos = minimumMythos - result.filter((ref) => get(ref).kind === "mythos").length;
      const slotsLeft = deckSize - result.length;
      const choices = refs.filter((ref) => {
        const card = get(ref);
        return (needMythos <= 0 || needMythos < slotsLeft || card.kind === "mythos")
          && result.filter((item) => item === ref).length < copyLimit(card);
      });
      if (!choices.length) throw new Error("Not enough available cards to complete the deck.");
      result.push(choices[Math.floor(random() * choices.length)]);
    }
    if (!validDeck(result)) throw new Error("Not enough available Mythos to complete the deck.");
    return result;
  }

  const starterMythos = [["Dum Roc", 3], ["Leawi", 3], ["Stagger", 3], ["Hyemire", 2], ["Tatsu", 1]];
  const starterBasics = [["inventory", 3], ["healing-potion", 3], ["rune-summon", 3], ["quick-switch", 3], ["mana-potion", 3], ["hunters-bow", 3]];

  // The default deck for players with no saved data; null if the live catalogs lack any of its cards.
  function starterDeck() {
    const deck = [];
    for (const [name, count] of starterMythos) {
      const mythos = mythosData.catalog.find((item) => item.name.toLowerCase() === name.toLowerCase());
      if (!mythos) return null;
      deck.push(...Array(count).fill(mythosRef(mythos.id)));
    }
    for (const [id, count] of starterBasics) deck.push(...Array(count).fill(basicRef(id)));
    return validDeck(deck) ? deck : null;
  }

  function migrate(team, basics, random = Math.random) {
    if (basicCards.source === "unavailable") throw new Error("Cannot migrate a deck while the basic card catalog is unavailable.");
    const result = [];
    for (const ref of [
      ...(Array.isArray(team) ? team.map((member) => mythosRef(member.mythosId)) : []),
      ...(Array.isArray(basics) ? basics.map(basicRef) : []),
    ]) {
      if (validDraft([...result, ref])) result.push(ref);
    }
    return fill(result, random);
  }

  function createZones(decks, random = Math.random) {
    if (!Array.isArray(decks) || decks.length !== 2 || !decks.every(validDeck)) throw new Error("Both decks must contain 30 valid cards, including at least 6 Mythos.");
    const units = [];
    const zones = decks.map((deck, playerIndex) => {
      let nextId = 0;
      const cards = deck.map((ref) => {
        const card = get(ref);
        if (card.kind === "basic") return card.data.id;
        const unit = mythosData.makeUnit({ mythosId: card.data.id }, playerIndex + 1, nextId++);
        units.push(unit);
        return unitRef(unit.id);
      });
      const shuffled = basicCards.shuffle(cards, random);
      if (!shuffled.slice(-basicCards.openingHand).some(isUnit)) {
        const index = shuffled.findIndex(isUnit);
        [shuffled[index], shuffled[shuffled.length - 1]] = [shuffled[shuffled.length - 1], shuffled[index]];
      }
      const zone = { deck: shuffled, hand: [], discard: [] };
      for (let i = 0; i < basicCards.openingHand; i++) basicCards.draw(zone);
      return zone;
    });
    const needed = { "fire ball": "burned", "frost slash": "freezing", "ice bolt": "freezing", "hydro force": "silenced", "doom decay": "decay" };
    const tokenDecks = decks.map((deck, index) => {
      const tokens = {};
      for (const unit of units.filter((item) => item.player === index + 1)) {
        for (const ability of unit.abilities || []) {
          const token = needed[ability.name?.trim().toLowerCase()];
          if (token) tokens[token] = 4;
        }
      }
      if (deck.includes(basicRef("old-fishing-rod"))) tokens.guish = 4;
      return tokens;
    });
    return { units, zones, tokenDecks };
  }

  function viewForPlayer(game, player) {
    const ownHand = game.basicCards[player - 1].hand;
    const searching = game.reaction?.choice?.player === player && ["rune-summon", "mardoon"].includes(game.reaction.choice.kind);
    const ownSearch = searching ? game.basicCards[player - 1].deck : [];
    const visibleUnits = game.units.filter((unit) => unit.location || (!unit.alive && !unit.tokenType)
      || (unit.player === player && (ownHand.includes(unitRef(unit.id)) || ownSearch.includes(unitRef(unit.id)))));
    return { ...basicCards.viewForPlayer(game, player), units: visibleUnits };
  }

  return { deckSize, minimumMythos, mythosRef, basicRef, unitRef, unitId, isUnit, get, copyLimit, validDraft, validDeck, canBuild, fill, starterDeck, migrate, createZones, viewForPlayer };
});
