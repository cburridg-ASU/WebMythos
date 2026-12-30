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
    ["counter-spell", "Counter Spell_Spell.png", "Counter Sigil", "Counter Spell"],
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
    "counter-spell": { text: "Counter incoming basic card", type: "Spell", target: "spell" },
    "inventory": { text: "Draw 2 cards, then put 1 card on the bottom of your deck", type: "Spell", target: null },
    "polymorph": { text: "Curse a Mythos - the cursed Mythos becomes a fluffle with 1 speed 1 attack dice 1 defense dice and 2 HP, return this card to your deck instead of the discard if it is used on a mythos in a glacial biome", type: "Spell", target: "any" },
    "quick-switch": { text: "Switch an in play Mythos with a Mythos from your hand", type: "Spell", target: "ally" },
    "rune-summon": { text: "Search your deck for a Mythos and deploy it to the battlefield", type: "Spell", target: null },
    "dark-leader-mardoon": { text: "Summon a Demon Mythos from your deck", type: "Summoner", target: null },
    "alchemist-trainee": { text: "Search your deck for a basic card, if it's an alchemist card you may play it for 0 mana", type: "Summoner", target: null },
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

  // Forage draws a card at the end of its owner's turn; an empty deck simply draws nothing.
  function drawEndTurnAbilities(game, player) {
    const drawn = [];
    for (const unit of game.units) {
      if (unit.player !== player || !unit.alive || !unit.location || game.map.biomes[unit.y][unit.x] !== "Woodlands"
        || !combat.hasAbility(unit, "forage") || !draw(game.basicCards[player - 1])) continue;
      drawn.push(unit.name);
    }
    return drawn;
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

  // True when this player holds a usable card that can counter an enemy's movement.
  function canCounterMovement(game, player) {
    return !game.summonerUsed?.[player - 1] && Boolean(game.basicCards?.[player - 1]?.hand?.some((ref) => {
      const card = get(ref, game);
      return card?.id === "frost-guard-evoker" && isImplemented(card);
    }));
  }

  // Mythos that can spend Slab Claw to counter an enemy basic card.
  function clawUnits(game, player) {
    if (!(game.mana?.[player - 1] >= 1)) return [];
    return (game.units || []).filter((unit) => unit.player === player && unit.alive && unit.location && combat.hasAbility(unit, "slab claw", game)
      && !unit.manaAbilitiesUsed?.some((name) => name.trim().toLowerCase() === "slab claw"));
  }

  function counterWithClaw(game, player, unitId, entryId, random = Math.random) {
    const reaction = game.reaction;
    if (game.gameOver || !reaction || reaction.choice || reaction.priority !== player) return false;
    const unit = clawUnits(game, player).find((item) => item.id === unitId);
    const index = reaction.stack.findIndex((entry) => entry.id === entryId && entry.player !== player);
    if (!unit || index < 0) return false;
    const [countered] = reaction.stack.splice(index, 1);
    game.mana[player - 1] -= 1;
    unit.manaAbilitiesUsed = [...(unit.manaAbilitiesUsed || []), unit.abilities.find((ability) => ability.name.trim().toLowerCase() === "slab claw").name];
    discardSpell(game, countered, random);
    game.message = `${unit.name}'s Slab Claw counters ${get(countered.cardId, game).name}.`;
    cardEvent(game, "effect", player, `unit:${unit.id}`, unitTargets(unit), game.message, unitSnapshot(unit));
    resumeReaction(game);
    return true;
  }

  // True when this player could answer an enemy card right now, so that card has to wait for a response.
  function canCounterCard(game, player) {
    return clawUnits(game, player).length > 0 || Boolean(game.basicCards?.[player - 1]?.hand?.some((ref) => {
      const card = get(ref, game);
      return card?.id === "counter-spell" && isImplemented(card) && game.mana[player - 1] >= cardCost(game, player, card);
    }));
  }

  // Clears the per-turn state when `player` finishes their turn. Returns true if Ravage grants them another turn.
  function endTurnEffects(game, player) {
    let extraTurn = false;
    for (const unit of game.units) {
      if (unit.player !== player) continue;
      extraTurn ||= Boolean(unit.extraTurn);
      unit.extraTurn = false;
      if (unit.equipment?.cardId === "bubble") discardEquipment(game, unit);
      if (unit.stuckHold) unit.stuckHold = false;
      else unit.stuck = false;
    }
    game.summonerUsed = [false, false];
    game.spellDiscount = [false, false];
    game.harmonized = [false, false];
    return extraTurn;
  }

  // Doom Decay deals 1 damage at the start of its Mythos owner's next two turns.
  function startTurnAbilities(game, player) {
    const messages = [];
    for (const unit of game.units.filter((item) => item.player === player && item.alive && item.location && item.equipment?.cardId === "token:decay")) {
      if (!unit.location || unit.equipment?.cardId !== "token:decay") continue;
      unit.equipment.ticks = (unit.equipment.ticks ?? 2) - 1;
      const name = unit.name;
      const defeated = damageUnit(game, unit, 1);
      if (!defeated && unit.equipment.ticks <= 0) discardEquipment(game, unit);
      messages.push(`Doom Decay deals 1 damage to ${name}.`);
    }
    return messages;
  }

  function movementAllowance(game, unit) {
    const boosts = game.movementBoosts?.[unit.player - 1] || 0;
    const desert = unit.location && game.map?.biomes?.[unit.y]?.[unit.x] === "Desert";
    const rocking = unit.startedInMountains && combat.hasAbility(unit, "rock and roll", game) ? 1 : 0;
    return unit.move + rocking + boosts * (desert ? 2 : 1);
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

  function cardName(game, ref) {
    return ref.startsWith("unit:") ? game.units.find((unit) => mythosData.unitRef(unit.id) === ref)?.name || "Mythos" : get(ref, game)?.name || ref;
  }

  function discardedMythos(game, player) {
    const found = [];
    const used = new Set();
    for (const ref of game.basicCards[player - 1].discard) {
      if (!ref.startsWith("mythos:")) continue;
      const unit = game.units.find((item) => item.player === player && !item.alive && !item.location && !used.has(item.id) && item.mythosId === ref.slice(7));
      if (!unit) continue;
      used.add(unit.id);
      found.push({ value: unit.id, label: unit.name });
    }
    return found;
  }

  // Moves a discarded Mythos out of the discard pile, ready to be used again.
  function reviveMythos(game, player, unitId) {
    const unit = game.units.find((item) => item.id === unitId && item.player === player && !item.alive && !item.location);
    const index = unit ? game.basicCards[player - 1].discard.indexOf(mythosData.mythosRef(unit.mythosId)) : -1;
    if (index < 0) return null;
    game.basicCards[player - 1].discard.splice(index, 1);
    abilities.resetUnit(unit);
    unit.alive = true;
    return unit;
  }

  const spotKey = (spot) => `${spot.x},${spot.y}`;
  const alliesOf = (game, unit) => game.units.filter((item) => item.id !== unit.id && item.player === unit.player && item.alive && item.location);

  // "When played" abilities that need the player to decide something.
  function deploymentChoice(game, unit, fromHand, random) {
    const zone = game.basicCards?.[unit.player - 1];
    if (!zone || !unit.location) return;
    const has = (name) => combat.hasAbility(unit, name, game);
    const ask = (effect, label, stage, options, extra = {}) =>
      startChoice(game, unit.player, { kind: "ability", effect, label, stage, options, sourceId: unit.id, ...extra });
    const strikeTargets = has("triple strike") ? tripleStrikeTargets(game, unit) : [];
    if (strikeTargets.length > 1) {
      ask("triple-strike", "Triple Strike: choose an adjacent enemy.", "pick",
        strikeTargets.map((item) => ({ value: item.id, label: `${item.name} (${item.health} HP)` })));
    } else if (has("loot box") && zone.deck.length) {
      const names = zone.deck.slice(-2).reverse().map((ref) => cardName(game, ref)).join(" and ");
      ask("loot-box", `Loot Box: you see ${names}.`, "pick", [
        { value: "hand", label: `Take ${names} into your hand` }, { value: "discard", label: "Discard" }, { value: "bottom", label: "Put on the bottom of your deck" }]);
    } else if (has("overgrowth") && fromHand) {
      const copy = game.units.find((item) => item.id !== unit.id && item.player === unit.player && item.mythosId === unit.mythosId
        && item.alive && !item.location && zone.deck.includes(mythosData.unitRef(item.id)));
      const spots = copy ? abilities.openSpots(game, (x, y) => mythosMap.neighbors(unit.x, unit.y).some((cell) => cell.x === x && cell.y === y)) : [];
      if (spots.length) ask("overgrowth", "Overgrowth", "space", spots.map(spotKey), { copyId: copy.id });
    } else if (has("necromancy")) {
      const options = discardedMythos(game, unit.player);
      if (options.length) ask("necromancy", `Necromancy: switch ${unit.name} with a discarded Mythos?`, "pick", [...options, { value: "skip", label: `Keep ${unit.name}` }]);
    } else if (has("reaping")) {
      const options = [...new Set(zone.hand.filter((ref) => !ref.startsWith("unit:") && get(ref, game)?.type === "Summoner"))]
        .map((ref) => ({ value: ref, label: `Discard ${cardName(game, ref)}` }));
      if (options.length && alliesOf(game, unit).length) ask("reaping", "Reaping: discard a Summoner to give an ally +2 magic attack dice?", "pick", [...options, { value: "skip", label: "Skip" }]);
    } else if (has("grave robber")) {
      const options = discardedMythos(game, unit.player);
      if (options.length) ask("grave-robber", "Grave Robber: choose a discarded Mythos to shuffle into your deck.", "pick", options);
    } else if (has("crystalize mana")) {
      const gain = combat.inBiome(unit, game, "Glacial") ? 2 : 1;
      game.mana[unit.player - 1] += gain;
      cardEvent(game, "effect", unit.player, `unit:${unit.id}`, unitTargets(unit), `${unit.name} crystalizes ${gain} mana.`, unitSnapshot(unit));
    }
  }

  function resolveAbilityChoice(game, player, pending, choice, random) {
    const zone = game.basicCards[player - 1];
    const source = game.units.find((unit) => unit.id === pending.sourceId);
    if (pending.stage === "space") {
      if (!pending.options.includes(choice)) return false;
    } else if (!pending.options.some((option) => option.value === choice)) return false;
    if (pending.effect === "triple-strike") {
      const target = game.units.find((unit) => unit.id === choice && unit.alive && unit.location);
      if (!target || !source) return false;
      game.message = tripleStrike(game, source, target);
      objectives.updateControl(game);
    } else if (pending.effect === "nemato-shock") {
      const mover = game.units.find((unit) => unit.id === pending.moverId);
      if (choice === "strike" && source?.location && mover?.location) {
        const duel = performDuel(game, source, mover, 1, random);
        game.message = `${source.name}'s Nemato Shock strikes ${mover.name}. ${duel.outcome}`;
      } else game.message = `${source?.name || "Mythos"} holds back Nemato Shock.`;
      objectives.updateControl(game);
      // A move onto the goal only wins once every striker has answered.
      if (!askShock(game, pending.moverId, pending.queue) && !game.gameOver && mover?.alive && mover.location) {
        const goal = mythosMap.positions(game.map.seed).goals[mover.player];
        if (mover.x === goal.x && mover.y === goal.y) {
          game.gameOver = true;
          game.winner = mover.player;
          game.message = `Player ${mover.player} wins. ${mover.name} reaches the opposing goal.`;
        }
      }
    } else if (pending.effect === "loot-box") {
      const cards = zone.deck.splice(-2).reverse();
      if (choice === "hand") zone.hand.push(...cards);
      else if (choice === "bottom") zone.deck.unshift(...cards);
      else for (const ref of cards) {
        const unit = ref.startsWith("unit:") && game.units.find((item) => mythosData.unitRef(item.id) === ref);
        if (unit) unit.alive = false;
        zone.discard.push(unit ? mythosData.mythosRef(unit.mythosId) : ref);
      }
      game.message = `Player ${player} opens a Loot Box.`;
    } else if (pending.effect === "be-my-guest") {
      const drawer = choice === "self" ? player : 3 - player;
      draw(game.basicCards[drawer - 1]);
      game.message = `Player ${drawer} draws a card with Be My Guest.`;
    } else if (pending.effect === "overgrowth") {
      const copy = game.units.find((item) => item.id === pending.copyId && item.alive && !item.location);
      const index = copy ? zone.deck.indexOf(mythosData.unitRef(copy.id)) : -1;
      const [x, y] = choice.split(",").map(Number);
      if (index < 0 || game.board[y][x]) return false;
      zone.deck.splice(index, 1);
      zone.deck = shuffle(zone.deck, random);
      placeUnit(game, copy, x, y);
      objectives.updateControl(game);
      game.message = `Overgrowth summons another ${copy.name}.`;
    } else if (pending.effect === "necromancy") {
      if (choice === "skip") return true;
      if (!source?.location) return false;
      const { x, y } = source;
      const risen = reviveMythos(game, player, choice);
      if (!risen) return false;
      discardEquipment(game, source);
      abilities.resetUnit(source);
      zone.deck = shuffle([...zone.deck, mythosData.unitRef(source.id)], random);
      Object.assign(risen, { x, y, location: `${x},${y}` });
      game.board[y][x] = risen.id;
      game.recentDeployments = [...(game.recentDeployments || []).filter((id) => id !== source.id), risen.id];
      if (game.pendingAttackUnitId === source.id) game.pendingAttackUnitId = risen.id;
      if (game.deployedUnitId === source.id) game.deployedUnitId = risen.id;
      combat.onDeployment(game, risen);
      game.message = `${source.name} raises ${risen.name} and returns to the deck.`;
      recordDeployment(game, risen);
      objectives.updateControl(game);
    } else if (pending.effect === "reaping") {
      if (pending.stage === "pick" && pending.ref == null) {
        if (choice === "skip") return true;
        if (!zone.hand.includes(choice) || !source) return false;
        Object.assign(pending, { ref: choice, label: "Reaping: choose an ally.", options: alliesOf(game, source).map((unit) => ({ value: unit.id, label: unit.name })) });
        return true;
      }
      const ally = game.units.find((unit) => unit.id === choice && unit.alive && unit.location);
      const index = zone.hand.indexOf(pending.ref);
      if (!ally || index < 0) return false;
      zone.discard.push(...zone.hand.splice(index, 1));
      ally.bonusDice = ["magic", "magic"];
      game.message = `${ally.name} gains 2 magic attack dice from Reaping.`;
    } else if (pending.effect === "grave-robber") {
      const unit = reviveMythos(game, player, choice);
      if (!unit) return false;
      zone.deck = shuffle([...zone.deck, mythosData.unitRef(unit.id)], random);
      game.message = `Grave Robber shuffles ${unit.name} back into the deck.`;
    } else return false;
    cardEvent(game, "effect", player, `unit:${source?.id}`, source?.location ? unitTargets(source) : [], game.message, source && unitSnapshot(source));
    return true;
  }

  // Adjacent enemies, weakest first.
  const tripleStrikeTargets = (game, unit) => game.units
    .filter((item) => item.alive && item.location && item.player !== unit.player && combat.hexDistance(unit, item) === 1)
    .sort((a, b) => a.health - b.health);

  function tripleStrike(game, unit, target) {
    if (target.equipment?.cardId === "wardens-shield") discardEquipment(game, target);
    else if (damageUnit(game, target, 3)) combat.afterDefeat(unit, target);
    return `${unit.name}'s Triple Strike hits ${target.name} for 3 true damage.`;
  }

  // Evocate fetches two spells from the deck; Triple Strike hits one adjacent enemy for 3 true damage.
  function deploymentAbilities(game, unit, random = Math.random, { fromHand = false } = {}) {
    const messages = [];
    if (combat.hasAbility(unit, "evocate")) {
      const zone = game.basicCards[unit.player - 1];
      const found = [];
      for (let index = zone.deck.length - 1; index >= 0 && found.length < 2; index--) {
        if (get(zone.deck[index], game)?.type === "Spell") found.push(index);
      }
      for (const index of found) zone.hand.push(zone.deck.splice(index, 1)[0]);
      if (found.length) {
        zone.deck = shuffle(zone.deck, random);
        messages.push(`${unit.name} evocates ${found.length} spell${found.length > 1 ? "s" : ""} into hand.`);
      }
    }
    if (combat.hasAbility(unit, "triple strike") && unit.location) {
      // With several targets the owner is asked by deploymentChoice instead.
      const targets = tripleStrikeTargets(game, unit);
      if (targets.length === 1) messages.push(tripleStrike(game, unit, targets[0]));
    }
    for (const message of messages) cardEvent(game, "effect", unit.player, `unit:${unit.id}`, [{ x: unit.x, y: unit.y, unitId: unit.id }], message, unitSnapshot(unit));
    deploymentChoice(game, unit, fromHand, random);
    return messages;
  }

  function unitSnapshot(unit) {
    return {
      id: unit.id, mythosId: unit.mythosId, name: unit.name, image: unit.image,
      biome: unit.biome, tags: [...(unit.tags || [])], abilities: (unit.abilities || []).map((ability) => ({ ...ability })),
      health: unit.health, move: unit.move, defenseDice: unit.defenseDice, dice: [...unit.dice],
    };
  }

  function recordDeployment(game, unit, options) {
    const snapshot = unitSnapshot(unit);
    const targets = [{ x: unit.x, y: unit.y, unitId: unit.id }];
    cardEvent(game, "play", unit.player, `unit:${unit.id}`, targets, "", snapshot);
    cardEvent(game, "effect", unit.player, `unit:${unit.id}`, targets, `${unit.name} deploys.`, snapshot);
    deploymentAbilities(game, unit, Math.random, options);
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
    const before = unit.health;
    combat.takeDamage(unit, amount);
    if (unit.health) {
      afterDamage(game, unit, before);
      return false;
    }
    defeatUnit(game, unit);
    return true;
  }

  function defeatUnit(game, unit) {
    if (!unit.location) return;
    const spot = { x: unit.x, y: unit.y };
    const explodes = combat.hasAbility(unit, "explosion", game);
    const flame = !unit.tokenType && !combat.isSilenced(unit)
      && unit.charges?.find((name) => name.trim().toLowerCase() === "pheonix flame");
    const snapshot = explodes || flame ? unitSnapshot(unit) : null;
    game.board[spot.y][spot.x] = null;
    unit.alive = false;
    discardEquipment(game, unit);
    if (flame) {
      const zone = game.basicCards[unit.player - 1];
      abilities.resetUnit(unit);
      unit.alive = true;
      zone.deck = shuffle([...zone.deck, mythosData.unitRef(unit.id)]);
      cardEvent(game, "effect", unit.player, `unit:${unit.id}`, [spot], `${unit.name} rises from Pheonix Flame and returns to the deck.`, snapshot);
    } else {
      if (unit.tokenType) {
        const deck = game.tokenDecks?.[unit.tokenOwner - 1];
        if (Number.isInteger(deck?.[unit.tokenType])) deck[unit.tokenType] += 1;
      } else game.basicCards[unit.player - 1].discard.push(mythosData.mythosRef(unit.mythosId));
      unit.x = null;
      unit.y = null;
      unit.location = null;
    }
    if (explodes) explode(game, unit, spot, snapshot);
    checkWipeout(game);
  }

  // Explosion: 2 true damage to every adjacent Mythos and to an adjacent center objective.
  function explode(game, source, spot, snapshot) {
    const targets = [];
    for (const victim of game.units.filter((item) => item.alive && item.location && combat.hexDistance(item, spot) === 1)) {
      if (!victim.location) continue;
      targets.push({ x: victim.x, y: victim.y, unitId: victim.id });
      if (victim.equipment?.cardId === "wardens-shield") discardEquipment(game, victim);
      else damageUnit(game, victim, 2);
    }
    for (const objective of game.objectives || []) {
      if (objective.home || combat.hexDistance(objective, spot) !== 1) continue;
      objective.bonus[source.player - 1] += 2;
      targets.push({ x: objective.x, y: objective.y });
    }
    if (game.objectives) objectives.updateControl(game);
    cardEvent(game, "effect", source.player, `unit:${source.id}`, targets, `${snapshot.name}'s Explosion deals 2 damage to everything adjacent.`, snapshot);
  }

  // Every attack goes through here so attack abilities behave the same for declared attacks, strikes and abilities.
  function performDuel(game, attacker, defender, range = 1, random = Math.random, { followUp = false } = {}) {
    const enemy = attacker.player !== defender.player;
    if (enemy && defender.equipment && combat.isEquipCard(defender.equipment) && combat.hasAbility(attacker, "slippy fins", game)) discardEquipment(game, defender);
    if (enemy && combat.hasAbility(attacker, "nightmare", game) && [attacker, defender].some((unit) => combat.inBiome(unit, game, "Darklands"))) {
      defender.doomDefensePlayer = attacker.player;
    }
    const pickers = enemy ? [attacker, defender].map((unit) => combat.hasAbility(unit, "pick pocket", game)) : [false, false];
    const beatdown = !followUp && enemy && combat.hasAbility(attacker, "beatdown", game);
    const result = combat.resolve(attacker, defender, range, random, game);
    if (result.shieldConsumed) discardEquipment(game, defender);
    if (result.attackerShieldConsumed) discardEquipment(game, attacker);
    const before = [attacker.health, defender.health];
    const applied = combat.applyDamage(attacker, defender, result);
    const duel = { ...result, outcome: applied.outcome, attackerHealth: attacker.health, defenderHealth: defender.health };
    for (const fighter of [attacker, defender]) if (fighter.health === 0 && fighter.alive) defeatUnit(game, fighter);
    afterDamage(game, attacker, before[0]);
    afterDamage(game, defender, before[1]);
    if (defender.location && combat.applyAfterAttack(attacker, defender, result.damageToDefender > 0)) duel.outcome += ` ${defender.name} is stuck.`;
    for (const [picker, victim, dealt, active] of [[attacker, defender, result.damageToDefender, pickers[0]], [defender, attacker, result.damageToAttacker, pickers[1]]]) {
      if (!active || !(dealt > 0) || !(game.mana?.[victim.player - 1] > 0)) continue;
      game.mana[victim.player - 1] -= 1;
      game.mana[picker.player - 1] += 1;
      duel.outcome += ` ${picker.name} steals 1 mana.`;
    }
    if (beatdown && result.damageToDefender > 0 && attacker.health > 0 && attacker.location && defender.health > 0 && defender.location) {
      const second = performDuel(game, attacker, defender, range, random, { followUp: true });
      duel.damageToAttacker += second.damageToAttacker;
      duel.damageToDefender += second.damageToDefender;
      duel.attackerHealth = second.attackerHealth;
      duel.defenderHealth = second.defenderHealth;
      duel.outcome += ` Beatdown attacks again: ${second.outcome}`;
    }
    return duel;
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
    // Nimbus Aura is used up by its owner's next movement.
    if (path.length && unit.nimbus && unit.player === game.currentPlayer) {
      for (const ally of game.units) if (ally.player === unit.player) ally.nimbus = false;
    }
    return true;
  }

  function startReaction(game, player) {
    return game.reaction || (game.reaction = { stack: [], priority: player, passes: 0, pendingAction: null, choice: null, nextId: 1 });
  }

  function startChoice(game, player, choice) {
    Object.assign(startReaction(game, player), { priority: player, choice: { player, ...choice } });
  }

  // Puts a card on the response stack and hands priority to the opponent.
  function stackCard(game, player, card, targetId) {
    const reaction = startReaction(game, player);
    const entry = { id: `spell-${reaction.nextId++}`, player, cardId: card.id, targetId: targetId || null };
    reaction.stack.push(entry);
    reaction.priority = 3 - player;
    reaction.passes = 0;
    return entry;
  }

  // What a Summoner card acts on, or null when it has no legal use.
  function summonerSubject(game, player, card, targetId) {
    if (card.id === "frost-guard-evoker") {
      const pending = game.reaction?.pendingAction;
      if (targetId != null || !pending?.action.moves || pending.player === player) return null;
      const unit = game.units.find((item) => item.id === pending.action.unitId && item.alive && item.location);
      return unit ? { unit } : null;
    }
    if (card.id === "wind-ward-evoker") {
      const unit = game.units.find((item) => item.id === targetId && validTarget(card, player, item));
      return unit && moveSpots(game, unit).length ? { unit } : null;
    }
    if (targetId != null || (card.id === "dark-leader-mardoon" && !objectives.deploySpots(game, player).length)) return null;
    return { unit: null };
  }

  const unitTargets = (unit) => (unit ? [{ x: unit.x, y: unit.y, unitId: unit.id }] : []);

  function playSummoner(game, player, handIndex, card, targetId, random = Math.random) {
    const zone = game.basicCards[player - 1];
    if (!isImplemented(card) || game.summonerUsed?.[player - 1]) return false;
    const reaction = game.reaction;
    if (card.id === "frost-guard-evoker" ? !reaction || reaction.choice || reaction.priority !== player
      : reaction || game.currentPlayer !== player) return false;
    const subject = summonerSubject(game, player, card, targetId);
    if (!subject) return false;
    zone.hand.splice(handIndex, 1);
    if (!game.summonerUsed) game.summonerUsed = [false, false];
    game.summonerUsed[player - 1] = true;
    cardEvent(game, "play", player, card.id, unitTargets(subject.unit));
    if (canCounterCard(game, 3 - player)) {
      stackCard(game, player, card, targetId);
      game.message = `Player ${player} plays ${card.name}.`;
    } else {
      zone.discard.push(card.id);
      summonerEffect(game, player, card, subject.unit, random);
    }
    return true;
  }

  function summonerEffect(game, player, card, unit, random) {
    const zone = game.basicCards[player - 1];
    const targets = unitTargets(unit);
    let outcome = `Player ${player} plays ${card.name}.`;
    if (card.id === "frost-guard-evoker") {
      unit.stuck = true;
      if (game.map.biomes[unit.y][unit.x] === "Glacial") unit.stuckHold = true;
      // The countered move still uses up the turn's movement.
      game.hasMoved = true;
      game.pendingAttackUnitId = unit.id;
      game.reaction.pendingAction = null;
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
    const zone = game.basicCards?.[player - 1];
    if (!zone || handIndex < 0 || handIndex >= zone.hand.length) return false;
    const card = get(zone.hand[handIndex], game);
    if (!isImplemented(card)) return false;
    const cost = free ? 0 : cardCost(game, player, card);
    if (game.mana[player - 1] < cost) return false;
    const subject = itemSubject(game, player, card, targetId);
    if (!subject) return false;
    game.mana[player - 1] -= cost;
    if (!free) spendLightSpeed(game, player, card);
    zone.hand.splice(handIndex, 1);
    if (canCounterCard(game, 3 - player)) {
      stackCard(game, player, card, targetId);
      game.message = `Player ${player} plays ${card.name}.`;
      cardEvent(game, "play", player, card.id, subject.region ? [subject.region] : unitTargets(subject.target));
    } else {
      const affected = itemEffect(game, player, card, subject);
      cardEvent(game, "play", player, card.id, affected);
      cardEvent(game, "effect", player, card.id, affected);
    }
    return true;
  }

  // What an Item or Equip acts on, or null when the chosen target is not legal.
  function itemSubject(game, player, card, targetId) {
    if (card.target === "region") {
      const match = typeof targetId === "string" && /^hex:([0-6]),([0-6])$/.exec(targetId);
      if (!match || !validRegionTarget(game, Number(match[1]), Number(match[2]))) return null;
      return { region: { x: Number(match[1]), y: Number(match[2]) } };
    }
    if (card.target === "discard") {
      const recovered = discardChoice(game, player, targetId);
      return recovered ? { recovered } : null;
    }
    if (card.target) {
      const target = game.units.find((unit) => unit.id === targetId && validTarget(card, player, unit));
      return target ? { target } : null;
    }
    return targetId == null ? {} : null;
  }

  // Applies an already paid-for Item or Equip and returns the hexes it touched.
  function itemEffect(game, player, card, { target = null, region = null, recovered = null }) {
    const zone = game.basicCards[player - 1];
    let affected = [];
    if (card.id === "healing-potion") target.health = Math.min(target.maxHealth, target.health + 2);
    if (card.id === "mana-potion") game.mana[player - 1] += 4;
    if (card.id === "shernade") affected = damageRegion(game, region.x, region.y);
    if (card.id === "blacksmith-tools") {
      zone.discard.splice(recovered.index, 1);
      if (recovered.unit) {
        abilities.resetUnit(recovered.unit);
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
    return target ? unitTargets(target) : affected;
  }

  // Resolves a non-Spell card that waited on the stack without being countered.
  function resolveStackedCard(game, entry, card, random) {
    const summoner = card.type === "Summoner";
    const subject = (summoner ? summonerSubject : itemSubject)(game, entry.player, card, entry.targetId);
    if (summoner || !subject) game.basicCards[entry.player - 1].discard.push(card.id);
    if (!subject) {
      game.message = `${card.name} has no valid target.`;
      cardEvent(game, "effect", entry.player, card.id, [], game.message);
    } else if (summoner) summonerEffect(game, entry.player, card, subject.unit, random);
    else {
      const affected = itemEffect(game, entry.player, card, subject);
      game.message = `Player ${entry.player}'s ${card.name} resolves.`;
      cardEvent(game, "effect", entry.player, card.id, affected, game.message);
    }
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
    } else if (cardId !== "bubble") game.basicCards[owner - 1].discard.push(cardId); // A bubble has no card behind it.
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
    unit.equipment = { cardId: `token:${kind}`, owner, ...(kind === "decay" ? { ticks: 2 } : {}) };
    return true;
  }

  function dragonCount(game, player) {
    return game.units.filter((item) => item.player === player && item.alive && item.location
      && (item.tags || []).some((tag) => tag.toLowerCase() === "dragon")).length;
  }

  const SHROOM_TOKENS = {
    guard: { name: "Shroom Guard", image: "assets/monsters/Unused/16Shroom Brute_Idle.png", mythosId: "16", health: 2, dice: [], defenseDice: 8, move: 1 },
    troop: { name: "Shroom Troop", image: "assets/monsters/Unused/15Shroomling_Idle.png", mythosId: "15", health: 2, dice: ["melee", "melee", "melee", "melee"], defenseDice: 2, move: 2 },
  };

  function placeUnit(game, unit, x, y) {
    Object.assign(unit, { x, y, location: `${x},${y}`, alive: true });
    game.board[y][x] = unit.id;
    game.recentDeployments = [...new Set([...(game.recentDeployments || []), unit.id])];
    combat.onDeployment(game, unit);
    recordDeployment(game, unit);
  }

  // Mobilized Mycelium alternates between a Guard and a Troop so a player ends up with both.
  function summonShroom(game, owner, x, y) {
    const mine = game.units.filter((item) => item.tokenType === "shroom" && item.player === owner && item.alive && item.location);
    const guards = mine.filter((item) => item.name === SHROOM_TOKENS.guard.name).length;
    const stats = guards <= mine.length - guards ? SHROOM_TOKENS.guard : SHROOM_TOKENS.troop;
    game.nextTokenId = (game.nextTokenId || 0) + 1;
    const token = { id: `token-${owner}-${game.nextTokenId}`, tokenType: "shroom", tokenOwner: owner, biome: "Woodlands", tags: ["Fungi", "Token"],
      player: owner, maxHealth: stats.health, abilities: [], alive: false, x: null, y: null, location: null, bobDuration: 3, bobDelay: 0, ...structuredClone(stats) };
    game.units.push(token);
    placeUnit(game, token, x, y);
    return token;
  }

  function summonFromHand(game, unit, x, y, choiceId = null) {
    const hand = game.basicCards[unit.player - 1].hand;
    const summoned = abilities.swarmUnit(game, unit, choiceId);
    hand.splice(hand.indexOf(`unit:${summoned.id}`), 1);
    placeUnit(game, summoned, x, y);
    return summoned;
  }

  // Snotosis: after surviving damage the owner may pull another copy (same name) from the deck or discard pile next to this Mythos.
  function afterDamage(game, unit, healthBefore) {
    if (!unit.alive || !unit.location || unit.health >= healthBefore || !combat.hasAbility(unit, "snotosis", game)) return;
    game.pendingSummons = [...(game.pendingSummons || []), { player: unit.player, sourceId: unit.id }];
  }

  function snotosisOptions(game, entry) {
    const source = game.units.find((item) => item.id === entry.sourceId);
    if (!source?.alive || !source.location) return null;
    const zone = game.basicCards[entry.player - 1];
    const copies = game.units.filter((item) => item.id !== source.id && item.player === source.player && item.mythosId === source.mythosId && !item.location);
    const deck = copies.filter((item) => zone.deck.includes(`unit:${item.id}`)).map((item) => item.id);
    const discard = copies.filter((item) => item.alive === false && zone.discard.includes(mythosData.mythosRef(item.mythosId))).map((item) => item.id);
    const spots = abilities.openSpots(game, (x, y) => mythosMap.neighbors(source.x, source.y).some((cell) => cell.x === x && cell.y === y));
    return spots.length && (deck.length || discard.length) ? { deck, discard, spots } : null;
  }

  function summonCopy(game, entry, from, x, y) {
    const options = snotosisOptions(game, entry);
    const zone = game.basicCards[entry.player - 1];
    const copy = options && game.units.find((item) => item.id === options[from]?.[0]);
    if (!copy || !options.spots.some((spot) => spot.x === x && spot.y === y)) return false;
    if (from === "deck") zone.deck.splice(zone.deck.indexOf(`unit:${copy.id}`), 1);
    else zone.discard.splice(zone.discard.indexOf(mythosData.mythosRef(copy.mythosId)), 1);
    copy.health = copy.maxHealth;
    copy.damageTaken = 0;
    placeUnit(game, copy, x, y);
    objectives.updateControl(game);
    game.message = `${game.message || ""} Snotosis summons ${copy.name} from the ${from}.`.trim();
    return true;
  }

  // Queued summons stop the turn from ending until their owner has chosen a source and an open space.
  function beginSummons(game, endingPlayer, autoPlayers = []) {
    game.summonChoice = null;
    while (game.pendingSummons?.length && !game.gameOver) {
      const entry = game.pendingSummons.shift();
      const options = snotosisOptions(game, entry);
      if (!options) continue;
      const from = options.deck.length && options.discard.length ? null : options.deck.length ? "deck" : "discard";
      if (autoPlayers.includes(entry.player)) {
        summonCopy(game, entry, from || "deck", options.spots[0].x, options.spots[0].y);
        continue;
      }
      game.summonChoice = { player: entry.player, sourceId: entry.sourceId, endingPlayer, from, deck: options.deck, discard: options.discard, spots: options.spots };
      return true;
    }
    return false;
  }

  function resolveSummon(game, player, from, x, y) {
    const choice = game.summonChoice;
    if (!choice || choice.player !== player || (choice.from && choice.from !== from) || !["deck", "discard"].includes(from)) return false;
    if (!summonCopy(game, { player, sourceId: choice.sourceId }, from, x, y)) return false;
    game.summonChoice = null;
    return true;
  }

  // A player whose last Mythos on the board is defeated loses.
  function checkWipeout(game) {
    if (game.gameOver) return;
    for (const player of [1, 2]) {
      if (game.units.some((item) => item.player === player && item.alive && item.location)) continue;
      game.gameOver = true;
      game.winner = 3 - player;
      game.message = `Player ${game.winner} wins. Player ${player} has no Mythos left on the board.`;
      return;
    }
  }

  // Nemato Shock: the owner may attack an enemy that ends its move newly adjacent.
  // Returns true when a striker's owner now has to answer.
  function reactionStrikes(game, mover, from, excludeId = null) {
    return askShock(game, mover.id, shockers(game, mover, from).map((unit) => unit.id).filter((id) => id !== excludeId));
  }

  function askShock(game, moverId, queue) {
    const mover = game.units.find((item) => item.id === moverId);
    while (queue.length && !game.gameOver && mover?.alive && mover.location) {
      const id = queue.shift();
      const striker = game.units.find((item) => item.id === id);
      if (!striker?.alive || !striker.location || combat.hexDistance(striker, mover) !== 1) continue;
      startChoice(game, striker.player, { kind: "ability", effect: "nemato-shock", stage: "pick", sourceId: id, moverId, queue,
        label: `${striker.name}: use Nemato Shock on ${mover.name}? (${striker.health} HP vs ${mover.health} HP)`,
        options: [{ value: "strike", label: `Attack ${mover.name}` }, { value: "skip", label: "Skip" }] });
      return true;
    }
    return false;
  }

  function shockers(game, mover, from) {
    return game.units.filter((item) => item.alive && item.location && item.player !== mover.player && combat.hasAbility(item, "nemato shock", game)
      && mover.alive && mover.location && combat.hexDistance(item, mover) === 1 && combat.hexDistance(item, from) !== 1);
  }

  // Estimates whether striking is a good trade, for the AI.
  function shockWorthwhile(game, striker, mover) {
    if (combat.hasAbility(mover, "thorns", game)) return false;
    let dealt = 0;
    let taken = 0;
    for (let trial = 0; trial < 30; trial++) {
      const duel = combat.resolve(striker, mover, 1, Math.random, game);
      dealt += Math.min(duel.damageToDefender, mover.health);
      taken += Math.min(duel.damageToAttacker, striker.health);
    }
    return dealt > taken && taken / 30 < striker.health;
  }

  function cardCost(game, player, card) {
    if (game.lightSpeed?.[player - 1] && card.cost > 0) return 0;
    return card.type === "Spell" && game.spellDiscount?.[player - 1] ? 1 : card.cost;
  }

  function spendLightSpeed(game, player, card) {
    if (card.cost > 0 && game.lightSpeed?.[player - 1]) game.lightSpeed = game.lightSpeed.map((value, index) => (index === player - 1 ? false : value));
  }

  function useTargetedMana(game, unit, ability, target, random = Math.random, spot = null) {
    const rule = abilities.targetedManaInfo(ability);
    const cost = rule && abilities.abilityCost(game, unit, ability);
    if (!rule || !unit.alive || !unit.location || combat.isSilenced(unit) || game.gameOver || game.currentPlayer !== unit.player
      || game.mana[unit.player - 1] < cost || unit.manaAbilitiesUsed?.includes(ability.name)
      || (rule.tile === "swarm" && spot?.choiceId != null && !abilities.swarmUnit(game, unit, spot.choiceId))
      || (rule.tile ? !abilities.manaTiles(game, unit, ability).some((tile) => tile.x === spot?.x && tile.y === spot?.y) : !abilities.targetedManaTargets(game, unit, ability).includes(target))
      || (abilities.needsSpot(rule) && !abilities.destinations(game, unit, ability, target).some((tile) => tile.x === spot?.x && tile.y === spot?.y))) return null;
    abilities.spendCharge(unit, ability);
    game.mana[unit.player - 1] -= cost;
    unit.manaAbilitiesUsed = [...(unit.manaAbilitiesUsed || []), ability.name];
    if (rule.harmonize) {
      if (!game.harmonized) game.harmonized = [false, false];
      game.harmonized[unit.player - 1] = true;
    }
    if (rule.accuracy && random() >= rule.accuracy) return { hit: false, name: ability.name };
    if (rule.tile) {
      const summoned = rule.tile === "swarm" ? summonFromHand(game, unit, spot.x, spot.y, spot.choiceId) : summonShroom(game, unit.player, spot.x, spot.y);
      return { hit: true, name: ability.name, summoned: summoned.name };
    }
    if (rule.lure) {
      const survived = moveAlong(game, target, [{ x: spot.x, y: spot.y }]);
      return { hit: true, name: ability.name, lured: survived, defeated: !survived };
    }
    if (rule.shove || rule.snatch) {
      const from = { x: target.x, y: target.y };
      moveAlong(game, target, [{ x: spot.x, y: spot.y }]);
      if (rule.shove && unit.location && !game.board[from.y][from.x]) moveAlong(game, unit, [from]);
      game.hasMoved = true;
      if (unit.location) game.pendingAttackUnitId = unit.id;
      for (const mover of [unit, target]) checkGoal(game, mover);
      return { hit: true, name: ability.name, relocated: true, defeated: !target.alive };
    }
    if (rule.attack) {
      const duel = performDuel(game, unit, target, 1, random);
      return { hit: true, name: ability.name, attackOutcome: duel.outcome };
    }
    if (rule.bubble) {
      discardEquipment(game, target);
      target.equipment = { cardId: "bubble", owner: unit.player };
      return { hit: true, name: ability.name };
    }
    if (rule.biomeBlast) {
      const biome = game.map.biomes[target.y][target.x];
      const damage = rule.damage + (combat.inBiome(target, game, "Mountains") ? 1 : 0);
      for (const victim of game.units.filter((item) => item.alive && item.location && game.map.biomes[item.y][item.x] === biome)) {
        if (!victim.location || combat.shielded(victim, unit, game)) continue;
        if (victim.equipment?.cardId === "wardens-shield") discardEquipment(game, victim);
        else if (damageUnit(game, victim, damage)) combat.afterDefeat(unit, victim);
      }
      return { hit: true, name: ability.name, biome, damage };
    }
    if (rule.borrow) {
      target.borrowedDice = combat.baseAttackDice(unit, game);
      return { hit: true, name: ability.name };
    }
    if (rule.heal) {
      target.health = Math.min(target.maxHealth, target.health + rule.heal);
      return { hit: true, name: ability.name };
    }
    if (!rule.damage) {
      const plagued = applyStatus(game, target, rule.status, unit.player);
      return { hit: true, name: ability.name, status: plagued ? "plagued" : null, tokenExhausted: !plagued };
    }
    const blockable = rule.type === "magic" ? combat.magicCanBeBlocked(target, game) : rule.type !== "true";
    const blocked = blockable && combat.defenseDice(target, game) > 0 && random() < 0.5;
    if (!blocked) {
      const recipient = rule.type === "magic" && combat.reflectsMagic(target, game) ? unit : target;
      if (recipient.equipment?.cardId === "wardens-shield") discardEquipment(game, recipient);
      else if (damageUnit(game, recipient, rule.damage === "dragons" ? dragonCount(game, unit.player)
        : rule.damage === "skylands" ? ((target.biome || "").toLowerCase().includes("skylands") ? 3 : 1) : rule.damage)) combat.afterDefeat(unit, recipient);
    }
    const statusAttempted = target.alive && (!rule.chance || random() < rule.chance);
    const status = statusAttempted && applyStatus(game, target, rule.status, unit.player);
    return { hit: true, name: ability.name, blocked, status: status ? rule.status : null, tokenExhausted: statusAttempted && !status };
  }

  function checkGoal(game, unit) {
    if (game.gameOver || !unit.alive || !unit.location) return;
    const goal = mythosMap.positions(game.map.seed).goals[unit.player];
    if (unit.x !== goal.x || unit.y !== goal.y) return;
    game.gameOver = true;
    game.winner = unit.player;
    game.message = `Player ${unit.player} wins. ${unit.name} reaches the opposing goal.`;
  }

  // Mana abilities that are not aimed at a single target.
  function useSelfMana(game, unit, ability) {
    return abilities.useMana(game, unit, ability, {
      damage: (victim, amount = 1) => {
        if (!victim.location) return;
        if (victim.equipment?.cardId === "wardens-shield") discardEquipment(game, victim);
        else if (damageUnit(game, victim, amount)) combat.afterDefeat(unit, victim);
      },
      choice: () => startChoice(game, unit.player, { kind: "ability", effect: "be-my-guest", label: "Be My Guest: who draws a card?", stage: "pick",
        sourceId: unit.id, options: [{ value: "self", label: "You draw" }, { value: "opponent", label: "Your opponent draws" }] }),
    });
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
    const labels = { "token:burned": "Burned (curse token)", "token:freezing": "Freezing (curse token)", "token:silenced": "Silenced (curse token)", "token:decay": "Doom Decay (curse token)", bubble: "Bubble" };
    return labels[attachment.cardId] || get(attachment.cardId, game)?.name || attachment.cardId;
  }

  function beginReaction(game, player, action) {
    if (game.gameOver || game.reaction || player !== game.currentPlayer) return false;
    game.reaction = { stack: [], priority: 3 - player, passes: 0, pendingAction: { player, action }, choice: null, nextId: 1 };
    return true;
  }

  // Last resort when a pending choice or reaction cannot be answered, so the turn is never locked.
  function abandonChoice(game, wholeReaction = false) {
    if (!game.reaction) return;
    if (wholeReaction) game.reaction = null;
    else {
      game.reaction.choice = null;
      resumeReaction(game);
    }
  }

  function castSpell(game, player, handIndex, targetId) {
    if (game.gameOver || ![1, 2].includes(player) || !Number.isInteger(handIndex)) return false;
    const zone = game.basicCards?.[player - 1];
    const card = get(zone?.hand?.[handIndex], game);
    if (!card || card.type !== "Spell" || !isImplemented(card) || game.mana[player - 1] < cardCost(game, player, card)) return false;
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
    game.mana[player - 1] -= cardCost(game, player, card);
    spendLightSpeed(game, player, card);
    zone.hand.splice(handIndex, 1);
    const entry = stackCard(game, player, card, targetId);
    if (game.spellDiscount?.[player - 1]) {
      game.spellDiscount[player - 1] = false;
      entry.returnToDeck = game.units.some((unit) => unit.player === player && unit.alive && unit.location && game.map.biomes[unit.y][unit.x] === "Desert");
    }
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
    if (card.type !== "Spell") return resolveStackedCard(game, entry, card, random);
    let attached = false;
    let affected = [];
    let outcome = `${card.name} resolves.`;
    if (entry.cardId === "counter-spell") {
      const index = game.reaction.stack.findIndex((spell) => spell.id === entry.targetId && spell.player !== entry.player);
      if (index >= 0) {
        const [countered] = game.reaction.stack.splice(index, 1);
        discardSpell(game, countered, random);
        outcome = `${card.name} counters ${get(countered.cardId, game).name}.`;
      } else outcome = `${card.name} has no valid card to counter.`;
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
      abilities.resetUnit(target);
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
      deploymentAbilities(game, replacement, random, { fromHand: true });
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
      if (!match || !unit || index < 0 || !objectives.canDeployAt(game, player, Number(match[1]), Number(match[2]), unit)) return false;
      const x = Number(match[1]), y = Number(match[2]);
      zone.deck.splice(index, 1);
      zone.deck = shuffle(zone.deck, random);
      Object.assign(unit, { x, y, location: `${x},${y}` });
      game.board[y][x] = unit.id;
      game.recentDeployments = [...(game.recentDeployments || []), unit.id];
      combat.onDeployment(game, unit);
      deploymentAbilities(game, unit);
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
        // The free card is now waiting for a response in its own window.
        if (game.reaction) return true;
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
    } else if (pending.kind === "ability") {
      const firstReapingStep = pending.effect === "reaping" && pending.ref == null && choice !== "skip";
      if (!resolveAbilityChoice(game, player, pending, choice, random)) return false;
      if (firstReapingStep) return true;
    } else return false;
    // Resolving one choice can deploy a Mythos that asks for another.
    if (reaction.choice === pending) reaction.choice = null;
    resumeReaction(game);
    return true;
  }

  function viewForPlayer(game, player) {
    const { tokenDecks, ...visibleGame } = game;
    if (game.summonChoice && game.summonChoice.player !== player) visibleGame.summonChoice = { player: game.summonChoice.player };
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
    validDraft, validDeck, randomDeck, copyLimit, moveSpots, canCounterMovement, endTurnEffects, shuffle, draw, startTurnAbilities, performDuel, useSelfMana, clawUnits, counterWithClaw, drawEndTurnAbilities, createZones, isImplemented, validTarget, validRegionTarget, discardChoice, movementAllowance, damageUnit, defeatUnit, summonFishingTokens, moveAlong, play, castSpell, beginReaction, abandonChoice, passReaction, chooseSpell, discardEquipment, applyStatus, useTargetedMana, afterDamage, beginSummons, resolveSummon, checkWipeout, reactionStrikes, shockers, shockWorthwhile, cardCost, useHeavySlam, attachmentName, recordDeployment, deploymentAbilities, viewForPlayer,
  };
});
