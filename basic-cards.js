(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./mythos-data"), require("./map-layout"), require("./combat"), require("./abilities"), require("./objectives"));
  else root.BasicCards = factory(MythosData, MythosMap, MythosCombat, MythosAbilities, MythosObjectives);
})(typeof globalThis !== "undefined" ? globalThis : this, function (mythosData, mythosMap, combat, abilities, objectives) {
  const deckSize = 10;
  const openingHand = 3;
  const sheetUrl = "https://docs.google.com/spreadsheets/d/1S3fSQR-i-sxILwAlXhNDKQAJgQ7Kpgm_5P4pXBn_tdY/gviz/tq?tqx=out:csv&sheet=Basics";
  const cacheKey = "mythos.basicCatalog.v1";
  const artwork = [
    ["aurcottas", "Aurcottas_Item.png", "Aurcottas"],
    ["blacksmith-tools", "Blacksmith Tools_Equip.png", "Blacksmith Tools", "Black Smith Tools"],
    ["counter-spell", "Counter Spell_Spell.png", "Counter Spell"],
    ["cursed-trinket", "Cursed Trinket_Item.png", "Cursed Trinket"],
    ["healing-potion", "Healing Potion_Item.png", "Healing Potion"],
    ["hunters-bow", "Hunters Bow_Equip.png", "Hunters Bow", "Hunting Bow"],
    ["inventory", "Inventory_Spell.png", "Inventory", "Sort Inventory"],
    ["mana-potion", "Mana Potion_Item.png", "Mana Potion"],
    ["polymorph", "Polymorph_Spell.png", "Polymorph"],
    ["quick-switch", "Quick Switch_Spell.png", "Quick Switch"],
    ["rune-summon", "Rune Summon_Spell.png", "Rune Summon"],
    ["shernade", "Shernade_Item.png", "Shernade"],
    ["wardens-shield", "Wardens Shield_Equip.png", "Wardens Shield"],
    ["old-fishing-rod", "Old Fishing Rod.png", "Old Fishing Rod"],
    ["dark-leader-mardoon", "Dark Leader Mardoon.png", "Dark Leader Mardoon"],
    ["alchemist-trainee", "Alchemist Trainee.png", "Alchemist Trainee"],
    ["wind-ward-evoker", "Wind Ward Evoker.png", "Wind Ward Evoker"],
    ["frost-guard-evoker", "Frost Gaurd Evoker.png", "Frost Gaurd Evoker", "Frost Guard Evoker"],
    ["kazim-journeyman", "Kazim Journeyman.png", "Kazim Journeyman"],
  ];
  const catalog = [];
  const byId = new Map();
  const listeners = new Set();
  let source = "unavailable";
  let lastError = null;
  let lastRefresh = 0;
  let inflight = null;
  let cachedRows = null;
  const normalize = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const implementedText = {
    "healing-potion": { text: "Heal a Mythos for 2 HP", type: "Item", target: "wounded" },
    "mana-potion": { text: "Gain 4 mana", type: "Item", target: null },
    "hunters-bow": { text: "Equipped mythos has +2 ranged attack dice when attacking", type: "Equip", target: "ally" },
    "wardens-shield": { text: "Block all of the next incoming damage on this Mythos, then this card is sent to the discard pile", type: "Equip", target: "ally" },
    "aurcottas": { text: "Your Mythos movement this turn has +1, the Mythos movement has +2 if they start there movement in a Desert Biome.", type: "Item", target: null },
    "shernade": { text: "Deal 1 damage to all Mythos in a biome, deal 2 damage if it is in a woodlands biome", type: "Item", target: "region" },
    "blacksmith-tools": { text: "Search your discard pile for a card and add it to your hand", type: "Item", target: "discard" },
    "cursed-trinket": { text: "Equipped Mythos takes 2 damage when moving into a darklands biome", type: "Equip", target: "enemy" },
    "old-fishing-rod": { text: "When the equipped Mythos ends it turn in an ocean biome. Search your deck for a Guish Token and deploy it adjacent to this Mythos", type: "Equip", target: "ally" },
    "counter-spell": { text: "Counter incoming spell card", type: "Spell", target: "spell" },
    "inventory": { text: "Draw 2 cards, then put 1 card on the bottom of your deck", type: "Spell", target: null },
    "polymorph": { text: "Curse a Mythos - the cursed Mythos becomes a fluffle with 1 speed 1 attack dice 1 defense dice and 2 HP, return this card to your deck instead of the discard if it is used on a mythos in a glacial biome", type: "Spell", target: "any" },
    "quick-switch": { text: "Switch an in play Mythos with a Mythos from your hand", type: "Spell", target: "ally" },
    "rune-summon": { text: "Search your deck for a Mythos and deploy it to the battlefield", type: "Spell", target: null },
    "dark-leader-mardoon": { text: "Summon a Demon Mythos from your deck", type: "Summoner", target: null },
    "alchemist-trainee": { text: "Search your deck for a basic card, if it's an alchemist card you may play it", type: "Summoner", target: null },
    "wind-ward-evoker": { text: "Move a Mythos 1 space", type: "Summoner", target: "any" },
    "frost-guard-evoker": { text: "Counter enemy mythos movement, if that mythos is in a glacial biome, they are now stuck", type: "Summoner", target: null },
    "kazim-journeyman": { text: "The next spell you play this turn cost 1 mana, if you have a mythos in a desert biome, send the spell card played to the deck instead of the discard pile", type: "Summoner", target: null },
  };

  function isImplemented(card) {
    const rule = card && implementedText[card.id];
    return Boolean(rule && card.type === rule.type && card.target === rule.target
      && normalize(card.text) === normalize(rule.text));
  }

  function buildCatalog(rows) {
    const [header = [], ...body] = rows;
    const find = (...names) => header.findIndex((cell) => names.includes(normalize(cell)));
    const columns = {
      image: find("image"), name: find("name", "cardname"), cost: find("cost", "manacost"),
      text: find("ability"), tags: find("tag", "tags"), type: find("type"), status: find("livestatus", "status"),
    };
    if (Object.values(columns).some((index) => index < 0)) throw new Error("The Basics sheet is missing a required Image, Name, Cost, Ability, Tag, Type, or Live Status column.");
    const result = [];
    const skipped = [];
    for (const row of body) {
      const cell = (index) => String(row[index] ?? "").trim();
      const name = cell(columns.name);
      if (!name || normalize(cell(columns.status)) !== "live") continue;
      const type = { item: "Item", spell: "Spell", equip: "Equip", summoner: "Summoner" }[normalize(cell(columns.type))];
      // Summoner cards are free and leave the cost cell blank.
      const costText = type === "Summoner" ? cell(columns.cost) || "0" : cell(columns.cost);
      const cost = Number(costText);
      const customImage = cell(columns.image);
      const file = artwork.find((entry) => entry.slice(2).some((alias) => normalize(alias) === normalize(name)))
        || artwork.find((entry) => customImage && normalize(entry[1]) === normalize(customImage.split(/[\\/]/).pop()));
      const image = /^(https?:\/\/|assets\/)/i.test(customImage) ? customImage : file && `assets/Card/BasicArts/${file[1]}`;
      const id = file ? file[0] : name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      if (!type || !costText || !Number.isSafeInteger(cost) || cost < 0 || !image || !id) {
        skipped.push(`${name}: invalid type, cost, or missing artwork`);
        continue;
      }
      if (result.some((card) => card.id === id)) { skipped.push(`${name}: duplicate card ID`); continue; }
      result.push({
        id, name, type, cost, image, text: cell(columns.text),
        tags: cell(columns.tags).split(/[\s,]+/).filter(Boolean),
        target: id === "healing-potion" ? "wounded" : id === "shernade" ? "region" : id === "blacksmith-tools" ? "discard" : id === "cursed-trinket" ? "enemy" : id === "counter-spell" ? "spell" : id === "polymorph" || id === "wind-ward-evoker" ? "any" : id === "quick-switch" || type === "Equip" ? "ally" : null,
      });
    }
    return { catalog: result, skipped };
  }

  function install(built, nextSource) {
    catalog.splice(0, catalog.length, ...built.catalog);
    byId.clear();
    for (const card of catalog) byId.set(card.id, card);
    source = nextSource;
    listeners.forEach((listener) => listener());
  }

  try {
    if (typeof localStorage !== "undefined") cachedRows = JSON.parse(localStorage.getItem(cacheKey) || "null");
  } catch (error) {
    console.warn("Could not restore the cached basic card catalog.", error);
  }

  // Shows the last saved catalog immediately so the app is usable while the live sheet loads.
  function useCached() {
    if (source !== "unavailable" || !cachedRows) return false;
    try {
      install(buildCatalog(cachedRows), "cache");
      cachedRows = null;
      return true;
    } catch (error) {
      console.warn("Could not restore the cached basic card catalog.", error);
      cachedRows = null;
      return false;
    }
  }

  function refresh({ maxAge = 0, fetcher = globalThis.fetch } = {}) {
    if (inflight) return inflight;
    if (maxAge && Date.now() - lastRefresh < maxAge) return Promise.resolve(false);
    inflight = (async () => {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller && setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetcher(sheetUrl, { cache: "no-store", signal: controller?.signal });
        if (!response.ok) throw new Error(`Sheet Basics returned ${response.status}`);
        const rows = mythosData.parseCsv(await response.text());
        const built = buildCatalog(rows);
        if (built.skipped.length) console.warn("Basics sheet rows not used:\n" + built.skipped.join("\n"));
        lastError = null;
        lastRefresh = Date.now();
        cachedRows = null;
        try {
          if (typeof localStorage !== "undefined") localStorage.setItem(cacheKey, JSON.stringify(rows));
        } catch (error) {
          console.warn("Could not save the basic card catalog for offline use.", error);
        }
        install(built, "sheet");
        return true;
      } catch (error) {
        lastError = error;
        console.warn("Could not load basic cards; retaining the last available catalog.", error);
        if (source === "unavailable" && cachedRows) {
          try {
            install(buildCatalog(cachedRows), "cache");
            cachedRows = null;
          } catch (cacheError) {
            console.warn("Could not restore the cached basic card catalog.", cacheError);
            cachedRows = null;
          }
        }
        return false;
      } finally {
        clearTimeout(timer);
        inflight = null;
      }
    })();
    return inflight;
  }

  function snapshot() {
    return catalog.map((card) => ({ ...card, tags: [...card.tags] }));
  }

  function get(id, game) {
    return game?.basicCardCatalog ? game.basicCardCatalog.find((card) => card.id === id) : byId.get(id);
  }

  function validDraft(deck) {
    return Array.isArray(deck) && deck.length <= deckSize && deck.every((id) => typeof id === "string" && byId.has(id));
  }

  function validDeck(deck) {
    return validDraft(deck) && deck.length === deckSize;
  }

  function shuffle(items, random = Math.random) {
    const result = items.slice();
    for (let index = result.length - 1; index > 0; index--) {
      const selected = Math.floor(random() * (index + 1));
      [result[index], result[selected]] = [result[selected], result[index]];
    }
    return result;
  }

  const isLegendary = (card) => (card?.tags || []).some((tag) => tag.toLowerCase() === "legendary");
  const copyLimit = (card) => isLegendary(card) ? 1 : 4;

  function randomDeck(random = Math.random) {
    if (catalog.reduce((total, card) => total + copyLimit(card), 0) < deckSize) throw new Error("Not enough live basic cards to build a deck.");
    const counts = new Map();
    const result = [];
    while (result.length < deckSize) {
      const choices = catalog.filter((card) => (counts.get(card.id) || 0) < copyLimit(card));
      const card = choices[Math.floor(random() * choices.length)];
      result.push(card.id);
      counts.set(card.id, (counts.get(card.id) || 0) + 1);
    }
    return result;
  }

  function draw(zone) {
    if (!zone.deck.length) return false;
    zone.hand.push(zone.deck.pop());
    return true;
  }

  function drawTurnAbilities(game, player) {
    const drawn = [];
    for (const unit of game.units) {
      if (unit.player !== player || !unit.alive || !unit.location || game.map.biomes[unit.y][unit.x] !== "Woodlands"
        || !combat.hasAbility(unit, "herbal restoration")) continue;
      if (!draw(game.basicCards[player - 1])) return { drawn, failed: true };
      drawn.push(unit.name);
    }
    return { drawn, failed: false };
  }

  function createZones(decks, random = Math.random) {
    if (!Array.isArray(decks) || decks.length !== 2 || !decks.every(validDeck)) throw new Error("Both basic decks must contain 10 valid cards.");
    return decks.map((deck) => {
      const zone = { deck: shuffle(deck, random), hand: [], discard: [] };
      for (let i = 0; i < openingHand; i++) draw(zone);
      return zone;
    });
  }

  function validTarget(card, player, unit) {
    return Boolean(card?.target && unit?.alive && unit.location && !(card.id === "wind-ward-evoker" && unit.stuck) &&
      (card.target === "wounded" ? unit.health > 0 && unit.health < unit.maxHealth
        : card.target === "any" || (card.target === "ally" ? unit.player === player : card.target === "enemy" && unit.player !== player)));
  }

  const isDemon = (unit) => (unit.tags || []).some((tag) => tag.toLowerCase() === "demon");

  function moveSpots(game, unit) {
    if (!unit?.alive || !unit.location || unit.stuck) return [];
    return mythosMap.neighbors(unit.x, unit.y).filter((spot) => mythosMap.isPlayable(game.map.seed, spot.x, spot.y) && !game.board[spot.y][spot.x]);
  }

  function spellCost(game, player, card) {
    return card.type === "Spell" && game.spellDiscount?.[player - 1] ? 1 : card.cost;
  }

  // True when this player holds a usable card that can counter an enemy's movement.
  function canCounterMovement(game, player) {
    return !game.summonerUsed?.[player - 1] && Boolean(game.basicCards?.[player - 1]?.hand?.some((ref) => {
      const card = get(ref, game);
      return card?.id === "frost-guard-evoker" && isImplemented(card);
    }));
  }

  // Clears the per-turn state when `player` finishes their turn.
  function endTurnEffects(game, player) {
    for (const unit of game.units) {
      if (unit.player !== player) continue;
      if (unit.stuckHold) unit.stuckHold = false;
      else unit.stuck = false;
    }
    game.summonerUsed = [false, false];
    game.spellDiscount = [false, false];
  }

  function movementAllowance(game, unit) {
    const boosts = game.movementBoosts?.[unit.player - 1] || 0;
    const desert = unit.location && game.map?.biomes?.[unit.y]?.[unit.x] === "Desert";
    return unit.move + boosts * (desert ? 2 : 1);
  }

  function validRegionTarget(game, x, y) {
    return Boolean(game.map && mythosMap.isPlayable(game.map.seed, x, y) && game.map.biomes[y]?.[x]);
  }

  function discardChoice(game, player, targetId) {
    const match = typeof targetId === "string" && /^discard:(\d+):(.+)$/.exec(targetId);
    if (!match) return null;
    const index = Number(match[1]);
    const ref = game.basicCards[player - 1].discard[index];
    if (ref !== match[2]) return null;
    if (!ref.startsWith("mythos:")) return get(ref, game) ? { index, ref } : null;
    const unit = game.units.find((item) => item.player === player && !item.alive && !item.location && item.mythosId === ref.slice(7));
    return unit ? { index, ref, unit } : null;
  }

  function cardEvent(game, phase, player, cardId, targets = [], message = "", unit = null) {
    game.cardEventSequence = (game.cardEventSequence || 0) + 1;
    game.cardEvents = [...(game.cardEvents || []), {
      id: game.cardEventSequence, phase, player, cardId, targets, message, ...(unit ? { unit } : {}),
    }].slice(-30);
  }

  function recordDeployment(game, unit) {
    const snapshot = {
      id: unit.id, mythosId: unit.mythosId, name: unit.name, image: unit.image,
      biome: unit.biome, tags: [...(unit.tags || [])], abilities: (unit.abilities || []).map((ability) => ({ ...ability })),
      health: unit.health, move: unit.move, defenseDice: unit.defenseDice, dice: [...unit.dice],
    };
    const targets = [{ x: unit.x, y: unit.y, unitId: unit.id }];
    cardEvent(game, "play", unit.player, `unit:${unit.id}`, targets, "", snapshot);
    cardEvent(game, "effect", unit.player, `unit:${unit.id}`, targets, `${unit.name} deploys.`, snapshot);
  }

  function damageRegion(game, x, y) {
    const biome = game.map.biomes[y][x];
    const region = new Set([`${x},${y}`]);
    const queue = [{ x, y }];
    while (queue.length) {
      const current = queue.shift();
      for (const next of mythosMap.neighbors(current.x, current.y)) {
        const key = `${next.x},${next.y}`;
        if (region.has(key) || !validRegionTarget(game, next.x, next.y) || game.map.biomes[next.y][next.x] !== biome) continue;
        region.add(key);
        queue.push(next);
      }
    }
    const affected = [];
    for (const unit of game.units) {
      if (!unit.alive || !unit.location || !region.has(`${unit.x},${unit.y}`)) continue;
      affected.push({ x: unit.x, y: unit.y, unitId: unit.id });
      if (unit.equipment?.cardId === "wardens-shield") {
        discardEquipment(game, unit);
        continue;
      }
      damageUnit(game, unit, biome === "Woodlands" ? 2 : 1);
    }
    return affected;
  }

  function damageUnit(game, unit, amount) {
    combat.takeDamage(unit, amount);
    if (unit.health) return false;
    defeatUnit(game, unit);
    return true;
  }

  function defeatUnit(game, unit) {
    game.board[unit.y][unit.x] = null;
    unit.alive = false;
    discardEquipment(game, unit);
    if (unit.tokenType) game.tokenDecks[unit.tokenOwner - 1][unit.tokenType] += 1;
    else game.basicCards[unit.player - 1].discard.push(mythosData.mythosRef(unit.mythosId));
    unit.x = null;
    unit.y = null;
    unit.location = null;
  }

  function summonFishingTokens(game, player) {
    const summoned = [];
    const failed = [];
    for (const unit of game.units.filter((item) => item.player === player && item.alive && item.location
      && item.equipment?.cardId === "old-fishing-rod" && game.map.biomes[item.y][item.x] === "Ocean")) {
      const deck = game.tokenDecks?.[player - 1];
      if (!deck || !Number.isInteger(deck.guish)) throw new Error("Missing Guish token deck.");
      const spot = mythosMap.neighbors(unit.x, unit.y).find((cell) => mythosMap.isPlayable(game.map.seed, cell.x, cell.y)
        && !game.board[cell.y][cell.x]);
      if (!deck.guish || !spot) {
        failed.push(`${unit.name}: ${deck.guish ? "no adjacent space" : "no Guish token available"}`);
        continue;
      }
      deck.guish -= 1;
      game.nextTokenId = (game.nextTokenId || 0) + 1;
      const token = { id: `token-${player}-${game.nextTokenId}`, tokenType: "guish", tokenOwner: player,
        mythosId: "9", name: "Guish", image: "assets/monsters/Unused/9Guish_Idle.png", biome: "Ocean", tags: ["Beast", "Token"],
        player, health: 2, maxHealth: 2, dice: ["melee", "melee", "melee"], defenseDice: 4, move: 2, abilities: [],
        alive: true, x: spot.x, y: spot.y, location: `${spot.x},${spot.y}`, bobDuration: 3, bobDelay: 0 };
      game.units.push(token);
      game.board[spot.y][spot.x] = token.id;
      summoned.push(unit.name);
    }
    return { summoned, failed };
  }

  function moveAlong(game, unit, path) {
    for (const spot of path) {
      game.board[unit.y][unit.x] = null;
      unit.x = spot.x;
      unit.y = spot.y;
      unit.location = `${spot.x},${spot.y}`;
      game.board[spot.y][spot.x] = unit.id;
      game.lastMove = { x: spot.x, y: spot.y };
      if (unit.equipment?.cardId !== "cursed-trinket" || game.map.biomes[spot.y][spot.x] !== "Darklands") continue;
      if (damageUnit(game, unit, 2)) return false;
    }
    return true;
  }

  function startChoice(game, player, choice) {
    game.reaction = { stack: [], priority: player, passes: 0, pendingAction: null, choice: { player, ...choice }, nextId: 1 };
  }

  function playSummoner(game, player, handIndex, card, targetId, random = Math.random) {
    const zone = game.basicCards[player - 1];
    if (!isImplemented(card) || game.summonerUsed?.[player - 1]) return false;
    const reaction = game.reaction;
    let unit = null;
    if (card.id === "frost-guard-evoker") {
      const pending = reaction?.pendingAction;
      if (targetId != null || !pending?.action.moves || pending.player === player || reaction.choice || reaction.priority !== player) return false;
      unit = game.units.find((item) => item.id === pending.action.unitId && item.alive && item.location);
      if (!unit) return false;
    } else {
      if (reaction || game.currentPlayer !== player) return false;
      if (game.pendingAttackUnitId && game.pendingAttackUnitId !== game.deployedUnitId) return false;
      if (card.id === "wind-ward-evoker") {
        unit = game.units.find((item) => item.id === targetId && validTarget(card, player, item));
        if (!unit || !moveSpots(game, unit).length) return false;
      } else if (targetId != null) return false;
      if (card.id === "dark-leader-mardoon" && !objectives.deploySpots(game, player).length) return false;
    }
    zone.hand.splice(handIndex, 1);
    zone.discard.push(card.id);
    if (!game.summonerUsed) game.summonerUsed = [false, false];
    game.summonerUsed[player - 1] = true;
    const targets = unit ? [{ x: unit.x, y: unit.y, unitId: unit.id }] : [];
    cardEvent(game, "play", player, card.id, targets);
    let outcome = `Player ${player} plays ${card.name}.`;
    if (card.id === "frost-guard-evoker") {
      unit.stuck = true;
      if (game.map.biomes[unit.y][unit.x] === "Glacial") unit.stuckHold = true;
      reaction.pendingAction = null;
      resumeReaction(game);
      outcome = `${card.name} counters ${unit.name}'s movement${unit.stuckHold ? " and it is stuck through its next turn" : ""}.`;
      cardEvent(game, "effect", player, card.id, targets, outcome);
    } else if (card.id === "kazim-journeyman") {
      if (!game.spellDiscount) game.spellDiscount = [false, false];
      game.spellDiscount[player - 1] = true;
      outcome = `${card.name}: Player ${player}'s next spell this turn costs 1 mana.`;
      cardEvent(game, "effect", player, card.id, [], outcome);
    } else if (card.id === "wind-ward-evoker") {
      startChoice(game, player, { kind: "wind-ward", cardId: card.id, stage: "space", targetId: unit.id,
        options: moveSpots(game, unit).map((spot) => `${spot.x},${spot.y}`) });
    } else if (card.id === "dark-leader-mardoon") {
      const options = zone.deck.map((ref) => game.units.find((item) => ref === mythosData.unitRef(item.id)))
        .filter((item) => item && isDemon(item)).map((item) => item.id);
      if (options.length) startChoice(game, player, { kind: "mardoon", cardId: card.id, stage: "unit", options });
      else {
        zone.deck = shuffle(zone.deck, random);
        outcome = `${card.name} finds no Demon Mythos.`;
        cardEvent(game, "effect", player, card.id, [], outcome);
      }
    } else if (card.id === "alchemist-trainee") {
      const options = [...new Set(zone.deck.filter((ref) => !ref.startsWith("unit:")))].sort();
      if (options.length) startChoice(game, player, { kind: "alchemist", cardId: card.id, stage: "card", options });
      else {
        zone.deck = shuffle(zone.deck, random);
        outcome = `${card.name} finds no basic card.`;
        cardEvent(game, "effect", player, card.id, [], outcome);
      }
    }
    game.message = outcome;
    return true;
  }

  // An Item or Equip fetched by the Alchemist Trainee can be played right away if it has a legal target.
  function canFreePlay(game, player, card) {
    return Boolean(card && isImplemented(card) && (card.type === "Item" || card.type === "Equip")
      && card.tags.some((tag) => tag.toLowerCase() === "alchemist")
      && (!card.target || (["wounded", "ally", "enemy", "any"].includes(card.target) && game.units.some((unit) => validTarget(card, player, unit)))));
  }

  function play(game, player, handIndex, targetId, { free = false } = {}) {
    if (game.gameOver || !Number.isInteger(handIndex)) return false;
    const candidate = get(game.basicCards?.[player - 1]?.hand?.[handIndex], game);
    if (candidate?.type === "Spell") return castSpell(game, player, handIndex, targetId);
    if (candidate?.type === "Summoner") return playSummoner(game, player, handIndex, candidate, targetId);
    if (game.reaction || game.currentPlayer !== player) return false;
    if (game.pendingAttackUnitId && game.pendingAttackUnitId !== game.deployedUnitId) return false;
    const zone = game.basicCards?.[player - 1];
    if (!zone || handIndex < 0 || handIndex >= zone.hand.length) return false;
    const card = get(zone.hand[handIndex], game);
    const cost = free ? 0 : card?.cost;
    if (!isImplemented(card) || game.mana[player - 1] < cost) return false;
    let target = null;
    let region = null;
    let recovered = null;
    let affected = [];
    if (card.target === "region") {
      const match = typeof targetId === "string" && /^hex:([0-6]),([0-6])$/.exec(targetId);
      if (!match || !validRegionTarget(game, Number(match[1]), Number(match[2]))) return false;
      region = { x: Number(match[1]), y: Number(match[2]) };
    } else if (card.target === "discard") {
      recovered = discardChoice(game, player, targetId);
      if (!recovered) return false;
    } else if (card.target) {
      target = game.units.find((unit) => unit.id === targetId && validTarget(card, player, unit));
      if (!target) return false;
    } else if (targetId != null) return false;
    game.mana[player - 1] -= cost;
    zone.hand.splice(handIndex, 1);
    if (card.id === "healing-potion") target.health = Math.min(target.maxHealth, target.health + 2);
    if (card.id === "mana-potion") game.mana[player - 1] += 4;
    if (card.id === "shernade") affected = damageRegion(game, region.x, region.y);
    if (card.id === "blacksmith-tools") {
      zone.discard.splice(recovered.index, 1);
      if (recovered.unit) {
        recovered.unit.health = recovered.unit.maxHealth;
        recovered.unit.damageTaken = 0;
        recovered.unit.desertKingBonus = 0;
        recovered.unit.stuck = false;
        recovered.unit.guardianBlessings = [];
        recovered.unit.manaAbilitiesUsed = [];
        recovered.unit.alive = true;
        zone.hand.push(mythosData.unitRef(recovered.unit.id));
      } else zone.hand.push(recovered.ref);
    }
    if (card.id === "aurcottas") {
      if (!game.movementBoosts) game.movementBoosts = [0, 0];
      game.movementBoosts[player - 1] += 1;
    }
    if (card.type === "Equip") {
      discardEquipment(game, target);
      target.equipment = { cardId: card.id, owner: player };
    } else zone.discard.push(card.id);
    if (target) affected = [{ x: target.x, y: target.y, unitId: target.id }];
    cardEvent(game, "play", player, card.id, affected);
    cardEvent(game, "effect", player, card.id, affected);
    return true;
  }

  function discardEquipment(game, unit) {
    if (!unit.equipment) return;
    const { cardId, owner } = unit.equipment;
    if (cardId === "polymorph") {
      if (!unit.polymorphOriginal) throw new Error("Missing original Mythos for Polymorph.");
      const original = unit.polymorphOriginal;
      const returnToDeck = Boolean(unit.equipment.returnToDeck);
      Object.assign(unit, original);
      delete unit.polymorphOriginal;
      unit.health = unit.alive ? unit.maxHealth : 0;
      unit.damageTaken = 0;
      unit.desertKingBonus = 0;
      unit.stuck = false;
      unit.guardianBlessings = [];
      unit.manaAbilitiesUsed = [];
      unit.doomDefensePlayer = null;
      if (unit.alive && unit.location) {
        combat.onDeployment(game, unit);
        game.recentDeployments = [...new Set([...(game.recentDeployments || []), unit.id])];
      }
      if (returnToDeck) game.basicCards[owner - 1].deck = shuffle([...game.basicCards[owner - 1].deck, cardId]);
      else game.basicCards[owner - 1].discard.push(cardId);
    } else if (cardId.startsWith("token:")) {
      const kind = cardId.slice(6);
      if (!game.tokenDecks?.[owner - 1] || !Number.isInteger(game.tokenDecks[owner - 1][kind])) throw new Error(`Missing token deck for ${kind}.`);
      game.tokenDecks[owner - 1][kind] += 1;
    } else game.basicCards[owner - 1].discard.push(cardId);
    unit.equipment = null;
  }

  function applyStatus(game, unit, kind, owner) {
    if (!["burned", "freezing", "silenced", "decay"].includes(kind) || !unit.alive || !unit.location) return false;
    const deck = game.tokenDecks?.[owner - 1];
    if (!deck || !Number.isInteger(deck[kind])) throw new Error(`Missing token deck for ${kind}.`);
    const sameToken = unit.equipment?.owner === owner && unit.equipment.cardId === `token:${kind}`;
    if (deck[kind] <= 0 && !sameToken) return false;
    discardEquipment(game, unit);
    deck[kind] -= 1;
    unit.equipment = { cardId: `token:${kind}`, owner };
    return true;
  }

  function useTargetedMana(game, unit, ability, target, random = Math.random) {
    const rule = abilities.targetedManaInfo(ability);
    if (!rule || !unit.alive || !unit.location || combat.isSilenced(unit) || game.gameOver || game.currentPlayer !== unit.player
      || (game.pendingAttackUnitId && game.pendingAttackUnitId !== game.deployedUnitId)
      || game.mana[unit.player - 1] < rule.cost || unit.manaAbilitiesUsed?.includes(ability.name)
      || !abilities.targetedManaTargets(game, unit, ability).includes(target)) return null;
    game.mana[unit.player - 1] -= rule.cost;
    unit.manaAbilitiesUsed = [...(unit.manaAbilitiesUsed || []), ability.name];
    if (rule.accuracy && random() >= rule.accuracy) return { hit: false, name: ability.name };
    if (!rule.damage) {
      target.doomDefensePlayer = unit.player;
      const cursed = game.map.biomes[target.y][target.x] === "Darklands" && applyStatus(game, target, "decay", unit.player);
      return { hit: true, name: ability.name, status: cursed ? "Doom Decay" : null,
        tokenExhausted: game.map.biomes[target.y][target.x] === "Darklands" && !cursed };
    }
    const blockable = rule.type !== "magic" || combat.magicCanBeBlocked(target, game);
    const blocked = blockable && combat.defenseDice(target, game) > 0 && random() < 0.5;
    if (!blocked) {
      const recipient = rule.type === "magic" && combat.reflectsMagic(target, game) ? unit : target;
      if (recipient.equipment?.cardId === "wardens-shield") discardEquipment(game, recipient);
      else if (damageUnit(game, recipient, rule.damage)) combat.afterDefeat(unit, recipient);
    }
    const statusAttempted = target.alive && (!rule.chance || random() < rule.chance);
    const status = statusAttempted && applyStatus(game, target, rule.status, unit.player);
    return { hit: true, name: ability.name, blocked, status: status ? rule.status : null, tokenExhausted: statusAttempted && !status };
  }

  function useHeavySlam(game, unit, ability, target, x, y, random = Math.random) {
    if (!abilities.isHeavySlam(ability) || !unit.alive || !unit.location || combat.isSilenced(unit)
      || !abilities.heavySlamTargets(game, unit).includes(target)
      || !abilities.heavySlamDestinations(game, unit).some((spot) => spot.x === x && spot.y === y)) return null;
    if (!moveAlong(game, target, [{ x, y }])) return { defeated: true, curse: true };
    const blocked = combat.defenseDice(target, game) > 0 && random() < 0.5;
    if (!blocked) {
      if (target.equipment?.cardId === "wardens-shield") discardEquipment(game, target);
      else if (damageUnit(game, target, 1)) combat.afterDefeat(unit, target);
    }
    return { blocked, defeated: !target.alive };
  }

  function attachmentName(attachment, game) {
    const labels = { "token:burned": "Burned (curse token)", "token:freezing": "Freezing (curse token)", "token:silenced": "Silenced (curse token)", "token:decay": "Doom Decay (curse token)" };
    return labels[attachment.cardId] || get(attachment.cardId, game)?.name || attachment.cardId;
  }

  function beginReaction(game, player, action) {
    if (game.gameOver || game.reaction || player !== game.currentPlayer) return false;
    game.reaction = { stack: [], priority: 3 - player, passes: 0, pendingAction: { player, action }, choice: null, nextId: 1 };
    return true;
  }

  function castSpell(game, player, handIndex, targetId) {
    if (game.gameOver || ![1, 2].includes(player) || !Number.isInteger(handIndex)) return false;
    const zone = game.basicCards?.[player - 1];
    const card = get(zone?.hand?.[handIndex], game);
    if (!card || card.type !== "Spell" || !isImplemented(card) || game.mana[player - 1] < spellCost(game, player, card)) return false;
    const reaction = game.reaction;
    if (reaction && (reaction.choice || reaction.priority !== player)) return false;
    if (card.id === "counter-spell") {
      if (!reaction?.stack.some((entry) => entry.id === targetId && entry.player !== player)) return false;
    } else if (card.target) {
      const target = game.units.find((unit) => unit.id === targetId);
      if (!validTarget(card, player, target)) return false;
      if (card.id === "quick-switch" && !zone.hand.some((ref) => ref.startsWith("unit:"))) return false;
    } else if (targetId != null) return false;
    if (card.id === "rune-summon" && !objectives.deploySpots(game, player).length) return false;
    const active = reaction || (game.reaction = { stack: [], priority: player, passes: 0, pendingAction: null, choice: null, nextId: 1 });
    game.mana[player - 1] -= spellCost(game, player, card);
    zone.hand.splice(handIndex, 1);
    const entry = { id: `spell-${active.nextId++}`, player, cardId: card.id, targetId: targetId || null };
    if (game.spellDiscount?.[player - 1]) {
      game.spellDiscount[player - 1] = false;
      entry.returnToDeck = game.units.some((unit) => unit.player === player && unit.alive && unit.location && game.map.biomes[unit.y][unit.x] === "Desert");
    }
    active.stack.push(entry);
    active.priority = 3 - player;
    active.passes = 0;
    game.message = `Player ${player} casts ${card.name}.`;
    cardEvent(game, "play", player, card.id);
    return true;
  }

  function resumeReaction(game) {
    const reaction = game.reaction;
    if (!reaction || reaction.choice) return;
    if (!reaction.stack.length && !reaction.pendingAction) {
      game.reaction = null;
      return;
    }
    reaction.priority = game.currentPlayer;
    reaction.passes = 0;
  }

  function discardSpell(game, spell, random) {
    const zone = game.basicCards[spell.player - 1];
    if (spell.returnToDeck) zone.deck = shuffle([...zone.deck, spell.cardId], random);
    else zone.discard.push(spell.cardId);
  }

  function resolveSpell(game, entry, random) {
    const zone = game.basicCards[entry.player - 1];
    const target = game.units.find((unit) => unit.id === entry.targetId);
    const card = get(entry.cardId, game);
    let attached = false;
    let affected = [];
    let outcome = `${card.name} resolves.`;
    if (entry.cardId === "counter-spell") {
      const index = game.reaction.stack.findIndex((spell) => spell.id === entry.targetId && spell.player !== entry.player);
      if (index >= 0) {
        const [countered] = game.reaction.stack.splice(index, 1);
        discardSpell(game, countered, random);
        outcome = `${card.name} counters ${get(countered.cardId, game).name}.`;
      } else outcome = `${card.name} has no valid spell to counter.`;
    } else if (entry.cardId === "inventory") {
      for (let count = 0; count < 2; count++) {
        if (!draw(zone)) {
          game.gameOver = true;
          game.winner = 3 - entry.player;
          outcome = `Player ${game.winner} wins. Player ${entry.player} could not draw a card.`;
          break;
        }
      }
      if (!game.gameOver) game.reaction.choice = { player: entry.player, kind: "inventory" };
    } else if (entry.cardId === "polymorph") {
      if (!validTarget(card, entry.player, target)) outcome = `${card.name} has no valid target.`;
      else {
        discardEquipment(game, target);
        target.polymorphOriginal = {
          name: target.name, image: target.image, biome: target.biome, tags: target.tags,
          move: target.move, maxHealth: target.maxHealth, dice: target.dice,
          defenseDice: target.defenseDice, abilities: target.abilities,
        };
        Object.assign(target, { name: "Fluffle", image: "assets/monsters/Unused/66Fluffle_Idle.png", biome: "", tags: [],
          move: 1, health: 2, maxHealth: 2, dice: ["melee"], defenseDice: 1, abilities: [],
          damageTaken: 0, desertKingBonus: 0, stuck: false, guardianBlessings: [], manaAbilitiesUsed: [], doomDefensePlayer: null });
        target.equipment = { cardId: "polymorph", owner: entry.player, returnToDeck: Boolean(entry.returnToDeck) || game.map.biomes[target.y][target.x] === "Glacial" };
        attached = true;
        affected = [{ x: target.x, y: target.y, unitId: target.id }];
        outcome = `${card.name} transforms its target into Fluffle.`;
      }
    } else if (entry.cardId === "quick-switch") {
      if (!validTarget(card, entry.player, target) || !zone.hand.some((ref) => ref.startsWith("unit:"))) outcome = `${card.name} has no valid target or replacement.`;
      else game.reaction.choice = { player: entry.player, kind: "quick-switch", targetId: target.id };
    } else if (entry.cardId === "rune-summon") {
      if (!objectives.deploySpots(game, entry.player).length) outcome = `${card.name} has no available deployment objective.`;
      else if (!zone.deck.some((ref) => ref.startsWith("unit:"))) {
        zone.deck = shuffle(zone.deck, random);
        outcome = `${card.name} finds no Mythos.`;
      } else game.reaction.choice = { player: entry.player, kind: "rune-summon", stage: "unit" };
    }
    if (!attached) discardSpell(game, entry, random);
    game.message = outcome;
    cardEvent(game, "effect", entry.player, entry.cardId, affected, outcome);
  }

  function passReaction(game, player, random = Math.random) {
    const reaction = game.reaction;
    if (!reaction || game.gameOver || reaction.choice || reaction.priority !== player) return null;
    reaction.passes += 1;
    const declared = reaction.pendingAction?.action;
    // A plain move only waits on the opponent's counter, so their pass alone completes it.
    const needed = !reaction.stack.length && (declared?.kind === "move" || declared?.declaredMove) ? 1 : 2;
    if (reaction.passes < needed) {
      reaction.priority = 3 - player;
      return { passed: true };
    }
    if (reaction.stack.length) {
      resolveSpell(game, reaction.stack.pop(), random);
      if (game.gameOver) game.reaction = null;
      else resumeReaction(game);
      return { resolved: true };
    }
    const action = reaction.pendingAction;
    game.reaction = null;
    return { action };
  }

  function chooseSpell(game, player, choice, random = Math.random) {
    const reaction = game.reaction;
    const pending = reaction?.choice;
    if (!pending || pending.player !== player || game.gameOver) return false;
    const zone = game.basicCards[player - 1];
    if (pending.kind === "inventory") {
      if (!Number.isInteger(choice) || choice < 0 || choice >= zone.hand.length) return false;
      zone.deck.unshift(zone.hand.splice(choice, 1)[0]);
      game.message = `Player ${player} puts a card on the bottom of their deck.`;
    } else if (pending.kind === "quick-switch") {
      const target = game.units.find((unit) => unit.id === pending.targetId && unit.player === player && unit.alive && unit.location);
      const ref = typeof choice === "string" ? mythosData.unitRef(choice) : null;
      const index = zone.hand.indexOf(ref);
      const replacement = game.units.find((unit) => unit.id === choice && unit.player === player && unit.alive && !unit.location);
      if (!target || index < 0 || !replacement) return false;
      const { x, y } = target;
      discardEquipment(game, target);
      target.x = null;
      target.y = null;
      target.location = null;
      target.health = target.maxHealth;
      target.damageTaken = 0;
      target.desertKingBonus = 0;
      target.stuck = false;
      target.guardianBlessings = [];
      target.manaAbilitiesUsed = [];
      target.doomDefensePlayer = null;
      zone.hand.splice(index, 1);
      if (target.tokenType) {
        target.alive = false;
        game.tokenDecks[target.tokenOwner - 1][target.tokenType] += 1;
      } else zone.hand.push(mythosData.unitRef(target.id));
      Object.assign(replacement, { x, y, location: `${x},${y}` });
      game.board[y][x] = replacement.id;
      game.recentDeployments = [...(game.recentDeployments || []).filter((id) => id !== target.id), replacement.id];
      if (game.pendingAttackUnitId === target.id) game.pendingAttackUnitId = replacement.id;
      if (game.deployedUnitId === target.id) game.deployedUnitId = replacement.id;
      combat.onDeployment(game, replacement);
      objectives.updateControl(game);
      game.message = `Player ${player} switches ${target.name} for ${replacement.name}.`;
      cardEvent(game, "effect", player, "quick-switch", [{ x, y, unitId: replacement.id }], game.message);
    } else if ((pending.kind === "rune-summon" || pending.kind === "mardoon") && pending.stage === "unit") {
      const ref = typeof choice === "string" ? mythosData.unitRef(choice) : null;
      if (pending.options && !pending.options.includes(choice)) return false;
      if (!zone.deck.includes(ref) || !game.units.some((unit) => unit.id === choice && unit.player === player && unit.alive && !unit.location)) return false;
      pending.unitId = choice;
      pending.stage = "space";
      return true;
    } else if ((pending.kind === "rune-summon" || pending.kind === "mardoon") && pending.stage === "space") {
      const match = typeof choice === "string" && /^(\d),(\d)$/.exec(choice);
      const unit = game.units.find((item) => item.id === pending.unitId && item.player === player && item.alive && !item.location);
      const index = zone.deck.indexOf(mythosData.unitRef(pending.unitId));
      if (!match || !unit || index < 0 || !objectives.canDeployAt(game, player, Number(match[1]), Number(match[2]))) return false;
      const x = Number(match[1]), y = Number(match[2]);
      zone.deck.splice(index, 1);
      zone.deck = shuffle(zone.deck, random);
      Object.assign(unit, { x, y, location: `${x},${y}` });
      game.board[y][x] = unit.id;
      game.recentDeployments = [...(game.recentDeployments || []), unit.id];
      combat.onDeployment(game, unit);
      objectives.updateControl(game);
      const cardId = pending.cardId || "rune-summon";
      game.message = `Player ${player} deploys ${unit.name} with ${get(cardId, game)?.name || "Rune Summon"}.`;
      cardEvent(game, "effect", player, cardId, [{ x, y, unitId: unit.id }], game.message);
    } else if (pending.kind === "alchemist" && pending.stage === "card") {
      const index = pending.options.includes(choice) ? zone.deck.indexOf(choice) : -1;
      if (index < 0) return false;
      zone.deck.splice(index, 1);
      zone.deck = shuffle(zone.deck, random);
      zone.hand.push(choice);
      game.message = `Player ${player} takes a card from their deck with ${get(pending.cardId, game).name}.`;
      cardEvent(game, "effect", player, pending.cardId, [], game.message);
      if (canFreePlay(game, player, get(choice, game))) {
        pending.stage = "play";
        pending.ref = choice;
        return true;
      }
    } else if (pending.kind === "alchemist" && pending.stage === "play") {
      if (choice !== "keep") {
        const card = get(pending.ref, game);
        game.reaction = null;
        if (!play(game, player, zone.hand.lastIndexOf(pending.ref), card.target ? choice : null, { free: true })) {
          game.reaction = reaction;
          return false;
        }
        game.message = `Player ${player} plays ${card.name} for free.`;
      }
    } else if (pending.kind === "wind-ward") {
      const unit = game.units.find((item) => item.id === pending.targetId);
      const spot = moveSpots(game, unit).find((item) => `${item.x},${item.y}` === choice);
      if (!spot) return false;
      const alive = moveAlong(game, unit, [spot]);
      objectives.updateControl(game);
      game.message = `${get(pending.cardId, game).name} moves ${unit.name}${alive ? "" : ", which is defeated by Cursed Trinket"}.`;
      cardEvent(game, "effect", player, pending.cardId, [{ x: spot.x, y: spot.y, unitId: unit.id }], game.message);
      const goal = mythosMap.positions(game.map.seed).goals[unit.player];
      if (alive && unit.x === goal.x && unit.y === goal.y) {
        game.gameOver = true;
        game.winner = unit.player;
        game.message = `Player ${unit.player} wins. ${unit.name} reaches the opposing goal.`;
      }
    } else return false;
    reaction.choice = null;
    resumeReaction(game);
    return true;
  }

  function viewForPlayer(game, player) {
    const { tokenDecks, ...visibleGame } = game;
    const reaction = game.reaction ? { ...game.reaction,
      choice: game.reaction.choice && (game.reaction.choice.player === player ? game.reaction.choice
        : { player: game.reaction.choice.player, kind: game.reaction.choice.kind, stage: game.reaction.choice.stage }) } : null;
    return {
      ...visibleGame,
      reaction,
      basicCards: game.basicCards.map((zone, index) => ({
        deckCount: zone.deck.length,
        handCount: zone.hand.length,
        hand: index === player - 1 ? zone.hand : null,
        discard: zone.discard,
      })),
    };
  }

  return {
    catalog, byId, deckSize, openingHand, buildCatalog, refresh, useCached, snapshot, get,
    onUpdate: (listener) => listeners.add(listener),
    get source() { return source; }, get lastError() { return lastError; },
    validDraft, validDeck, randomDeck, copyLimit, moveSpots, spellCost, canCounterMovement, endTurnEffects, shuffle, draw, drawTurnAbilities, createZones, isImplemented, validTarget, validRegionTarget, discardChoice, movementAllowance, damageUnit, defeatUnit, summonFishingTokens, moveAlong, play, castSpell, beginReaction, passReaction, chooseSpell, discardEquipment, applyStatus, useTargetedMana, useHeavySlam, attachmentName, recordDeployment, viewForPlayer,
  };
});
