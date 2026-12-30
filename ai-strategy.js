const MythosAI = (() => {
  const objectives = typeof module !== "undefined" ? require("./objectives") : MythosObjectives;
  const combat = typeof module !== "undefined" ? require("./combat") : MythosCombat;
  const cards = typeof module !== "undefined" ? require("./basic-cards") : BasicCards;
  const abilities = typeof module !== "undefined" ? require("./abilities") : MythosAbilities;
  const map = typeof module !== "undefined" ? require("./map-layout") : MythosMap;

  // How far an enemy can really travel in one turn, counting movement abilities it has available.
  function reach(unit) {
    const names = (unit.abilities || []).map((ability) => ability.name.trim().toLowerCase());
    return unit.move + (names.includes("horn charge") ? 3 : 0);
  }

  // Charges the opponent is holding tell the AI what it can do next turn.
  function enemyChargeThreat(game, player) {
    return game.units.filter((unit) => unit.player !== player && unit.alive && unit.location)
      .reduce((total, unit) => total + (unit.charges?.length || 0), 0);
  }

  function manaCards(game, player) {
    return game.basicCards[player - 1].hand.map((ref) => cards.get(ref, game)).filter((card) => card && !card.unit && card.cost > 0 && cards.isImplemented(card));
  }

  function unitValue(unit) {
    return unit.health * 2 + unit.dice.length + unit.defenseDice / 2 + unit.move;
  }

  function styleBonus(style, role) {
    const weights = {
      defensive: { defense: 6, offense: 0, resource: 0, movement: 0, summon: 2 },
      aggressive: { defense: 0, offense: 6, resource: 0, movement: 4, summon: 2 },
      mana: { defense: 1, offense: 0, resource: 7, movement: 3, summon: 3 },
    };
    return weights[style]?.[role] || 0;
  }

  function savesManaWin(game, player, cost, style) {
    if (style !== "mana" || cost <= 0) return false;
    if (!game.basicCards[player - 1].deck.length) return false;
    const home = game.positions.goals[3 - player];
    const guarded = game.units.some((unit) => unit.player === player && unit.alive && unit.location && unit.x === home.x && unit.y === home.y);
    if (!guarded && game.units.some((unit) => unit.player !== player && unit.alive && unit.location && combat.hexDistance(unit, home) <= reach(unit))) return false;
    const nextGain = objectives.manaGain(game, player);
    const mana = game.mana[player - 1];
    return nextGain > 0 && mana + nextGain >= objectives.WIN_MANA && mana - cost + nextGain < objectives.WIN_MANA;
  }

  function cardCandidate(game, player, used = new Set(), style = "defensive") {
    const zone = game.basicCards[player - 1];
    const allies = game.units.filter((unit) => unit.player === player && unit.alive && unit.location);
    const enemies = game.units.filter((unit) => unit.player !== player && unit.alive && unit.location);
    const strongest = (units) => [...units].sort((a, b) => (b.dice.length + b.health) - (a.dice.length + a.health))[0];
    if (game.reaction) {
      if (game.reaction.choice || game.reaction.priority !== player) return null;
      const target = [...game.reaction.stack].reverse().find((entry) => entry.player !== player);
      const index = zone.hand.findIndex((id) => {
        const card = cards.get(id, game);
        return card?.id === "counter-spell" && cards.isImplemented(card) && cards.cardCost(game, player, card) <= game.mana[player - 1];
      });
      if (target && index >= 0) return { action: { index, targetId: target.id }, score: 100 };
      const pending = game.reaction.pendingAction;
      const guard = zone.hand.findIndex((id) => cards.get(id, game)?.id === "frost-guard-evoker");
      return guard >= 0 && pending?.action.moves && pending.player !== player && !game.summonerUsed?.[player - 1]
        && cards.isImplemented(cards.get(zone.hand[guard], game)) ? { action: { index: guard, targetId: null }, score: 90 } : null;
    }
    if (game.currentPlayer !== player) return null;
    let best = null;
    for (let index = 0; index < zone.hand.length; index++) {
      const card = cards.get(zone.hand[index], game);
      if (!card || !cards.isImplemented(card) || cards.cardCost(game, player, card) > game.mana[player - 1]) continue;
      if (card.type === "Summoner" && game.summonerUsed?.[player - 1]) continue;
      const manaWin = card.id === "mana-potion" && game.mana[player - 1] - card.cost + 4 >= objectives.WIN_MANA;
      if (used.has(card.id) && !manaWin) continue;
      if (card.id !== "mana-potion" && savesManaWin(game, player, cards.cardCost(game, player, card), style)) continue;
      let targetId = null;
      let role;
      let score = 10;
      if (card.id === "dark-leader-mardoon") {
        const demon = game.units.some((unit) => zone.deck.includes(`unit:${unit.id}`) && (unit.tags || []).some((tag) => tag.toLowerCase() === "demon"));
        if (!demon || !objectives.deploySpots(game, player).length) continue;
        role = "summon";
        score = 14;
      } else if (card.id === "alchemist-trainee") {
        if (!zone.deck.some((ref) => !ref.startsWith("unit:"))) continue;
        role = "resource";
      } else if (card.id === "wind-ward-evoker") {
        const goal = game.positions.goals[player];
        const home = game.positions.goals[3 - player];
        const ally = allies.find((unit) => cards.validTarget(card, player, unit)
          && cards.moveSpots(game, unit).some((spot) => combat.hexDistance(spot, goal) < combat.hexDistance(unit, goal)));
        const threat = enemies.find((unit) => cards.validTarget(card, player, unit) && combat.hexDistance(unit, home) <= unit.move
          && cards.moveSpots(game, unit).some((spot) => combat.hexDistance(spot, home) > combat.hexDistance(unit, home)));
        const target = threat || ally;
        if (!target) continue;
        targetId = target.id;
        role = threat ? "defense" : "movement";
      } else if (card.id === "kazim-journeyman") {
        const spell = zone.hand.some((ref) => {
          const other = cards.get(ref, game);
          return other?.type === "Spell" && other.id !== "counter-spell" && cards.isImplemented(other) && other.cost > 1;
        });
        if (!spell || game.mana[player - 1] < 1) continue;
        role = "resource";
        score = 20;
      } else if (card.type === "Summoner") {
        continue;
      } else if (card.id === "mana-potion") {
        if (card.cost >= 4) continue;
        role = "resource";
        if (manaWin) score = 2000;
      } else if (card.id === "healing-potion") {
        const target = allies.filter((unit) => cards.validTarget(card, player, unit)).sort((a, b) => a.health - b.health)[0];
        if (!target) continue;
        targetId = target.id;
        role = "defense";
        score += Math.min(2, target.maxHealth - target.health) * 2;
      } else if (card.id === "hunters-bow" || card.id === "wardens-shield" || card.id === "old-fishing-rod") {
        const target = strongest(allies.filter((unit) => !unit.equipment));
        if (!target) continue;
        targetId = target.id;
        role = card.id === "wardens-shield" ? "defense" : card.id === "hunters-bow" ? "offense" : "summon";
      } else if (card.id === "cursed-trinket") {
        const target = strongest(enemies.filter((unit) => !unit.equipment));
        if (!target) continue;
        targetId = target.id;
        role = "offense";
      } else if (card.id === "aurcottas") {
        if (!allies.some((unit) => !unit.stuck && unit.id !== game.deployedUnitId && !(game.recentDeployments || []).includes(unit.id))) continue;
        role = "movement";
      } else if (card.id === "blacksmith-tools") {
        const discardIndex = zone.discard.findIndex((ref, i) => !used.has(ref) && cards.discardChoice(game, player, `discard:${i}:${ref}`));
        if (discardIndex < 0) continue;
        targetId = `discard:${discardIndex}:${zone.discard[discardIndex]}`;
        role = "resource";
      } else if (card.id === "shernade") {
        let best = null;
        for (const enemy of enemies) {
          const biome = game.map.biomes[enemy.y][enemy.x];
          const queue = [{ x: enemy.x, y: enemy.y }];
          const region = new Set([`${enemy.x},${enemy.y}`]);
          for (let i = 0; i < queue.length; i++) {
            for (const spot of map.neighbors(queue[i].x, queue[i].y)) {
              const key = `${spot.x},${spot.y}`;
              if (!region.has(key) && cards.validRegionTarget(game, spot.x, spot.y) && game.map.biomes[spot.y][spot.x] === biome) {
                region.add(key);
                queue.push(spot);
              }
            }
          }
          const occupants = game.units.filter((unit) => unit.alive && unit.location && region.has(`${unit.x},${unit.y}`));
          if (occupants.some((unit) => unit.player === player)) continue;
          const score = occupants.length;
          if (score > 0 && (!best || score > best.score)) best = { enemy, score };
        }
        if (!best) continue;
        targetId = `hex:${best.enemy.x},${best.enemy.y}`;
        role = "offense";
        score += best.score;
      } else if (card.id === "polymorph") {
        const target = strongest(enemies.filter((unit) => !unit.polymorphOriginal && (unit.dice.length > 1 || unit.maxHealth > 2)));
        if (!target) continue;
        targetId = target.id;
        role = "offense";
      } else if (card.id === "quick-switch") {
        const target = allies.filter((unit) => unit.health < unit.maxHealth).sort((a, b) => a.health - b.health)[0];
        if (!target || !zone.hand.some((ref) => ref.startsWith("unit:"))) continue;
        targetId = target.id;
        role = "defense";
        score += Math.min(2, target.maxHealth - target.health) * 2;
      } else if (card.id === "rune-summon") {
        if (!zone.deck.some((ref) => ref.startsWith("unit:")) || !objectives.deploySpots(game, player).length) continue;
        role = "summon";
      } else if (card.id === "inventory") {
        if (zone.deck.length < 2) continue;
        role = "resource";
      } else continue;
      score += styleBonus(style, role);
      if (style === "mana" && card.id !== "mana-potion") score -= cards.cardCost(game, player, card);
      if (!best || score > best.score) best = { action: { index, targetId }, score };
    }
    return best;
  }

  function cardAction(game, player, used = new Set(), style = "defensive") {
    return cardCandidate(game, player, used, style)?.action || null;
  }

  function spellChoice(game, player, style = "defensive") {
    const choice = game.reaction?.choice;
    if (!choice || choice.player !== player) return null;
    const zone = game.basicCards[player - 1];
    if (choice.kind === "inventory") {
      const index = zone.hand.findIndex((ref) => !ref.startsWith("unit:"));
      return index < 0 ? 0 : index;
    }
    if (choice.kind === "mardoon" && choice.stage === "unit") {
      const candidates = game.units.filter((unit) => choice.options.includes(unit.id));
      candidates.sort((a, b) => b.dice.length + b.health - a.dice.length - a.health);
      return candidates[0]?.id ?? null;
    }
    if (choice.kind === "alchemist" && choice.stage === "card") {
      const wounded = game.units.some((unit) => unit.player === player && unit.alive && unit.location && unit.health < unit.maxHealth);
      return (wounded && choice.options.find((ref) => ref === "healing-potion"))
        || choice.options.find((ref) => ref === "mana-potion") || choice.options[0];
    }
    if (choice.kind === "alchemist") {
      const card = cards.get(choice.ref, game);
      if (!card.target) return card.id === "mana-potion" ? "play" : "keep";
      const target = game.units.filter((unit) => unit.player === player && cards.validTarget(card, player, unit)).sort((a, b) => a.health - b.health)[0];
      return target?.id ?? "keep";
    }
    if (choice.kind === "wind-ward") {
      const unit = game.units.find((item) => item.id === choice.targetId);
      const goal = game.positions.goals[player];
      const home = game.positions.goals[3 - player];
      // Pull own Mythos toward the enemy goal; push enemies away from the home base.
      const value = (spot) => {
        const [x, y] = spot.split(",").map(Number);
        return unit.player === player ? -combat.hexDistance({ x, y }, goal) : combat.hexDistance({ x, y }, home);
      };
      return [...choice.options].sort((a, b) => value(b) - value(a))[0] ?? null;
    }
    if (choice.kind === "quick-switch" || (choice.kind === "rune-summon" && choice.stage === "unit")) {
      const refs = choice.kind === "quick-switch" ? zone.hand : zone.deck;
      const candidates = game.units.filter((unit) => unit.player === player && unit.alive && !unit.location && refs.includes(`unit:${unit.id}`));
      const value = (unit) => style === "defensive" ? unit.health * 2 + unit.defenseDice
        : style === "aggressive" ? unit.dice.length * 2 + unit.move : unit.health + unit.dice.length + unit.move;
      candidates.sort((a, b) => value(b) - value(a));
      return candidates[0]?.id ?? null;
    }
    if ((choice.kind === "rune-summon" || choice.kind === "mardoon") && choice.stage === "space") {
      const center = game.objectives.find((objective) => objective.home === 0 && objective.owner !== player);
      const destination = style === "defensive" ? game.positions.goals[3 - player]
        : style === "mana" && center ? center : game.positions.goals[player];
      const spot = objectives.deploySpots(game, player).sort((a, b) => combat.hexDistance(a, destination) - combat.hexDistance(b, destination))[0];
      return spot ? `${spot.x},${spot.y}` : null;
    }
    if (choice.kind === "ability") return abilityChoice(game, player, choice);
    return null;
  }

  function abilityChoice(game, player, choice) {
    const goal = game.positions.goals[player];
    if (choice.stage === "space") {
      const spots = choice.options.map((key) => { const [x, y] = key.split(",").map(Number); return { key, x, y }; });
      return spots.sort((a, b) => combat.hexDistance(a, goal) - combat.hexDistance(b, goal))[0]?.key ?? null;
    }
    if (choice.effect === "nemato-shock") {
      const [striker, mover] = [choice.sourceId, choice.moverId].map((id) => game.units.find((unit) => unit.id === id));
      return cards.shockWorthwhile(game, striker, mover) ? "strike" : "skip";
    }
    if (choice.effect === "loot-box") return "hand";
    if (choice.effect === "be-my-guest") return "self";
    if (choice.effect === "necromancy") {
      const source = game.units.find((unit) => unit.id === choice.sourceId);
      return source && source.health * 2 > source.maxHealth ? "skip" : choice.options[0].value;
    }
    if (choice.effect === "reaping" && choice.ref != null) {
      const allies = game.units.filter((unit) => choice.options.some((option) => option.value === unit.id));
      return allies.sort((a, b) => unitValue(b) - unitValue(a))[0]?.id ?? null;
    }
    return choice.options[0]?.value ?? null;
  }

  // Enemy Mythos minus friendly Mythos sharing the target's biome; Heat Wave hits both.
  function biomeBalance(game, target, player) {
    const biome = game.map.biomes[target.y][target.x];
    return game.units.filter((item) => item.alive && item.location && game.map.biomes[item.y][item.x] === biome)
      .reduce((total, item) => total + (item.player === player ? -1 : 1), 0);
  }

  function abilityCandidate(game, player, style = "defensive") {
    if (game.gameOver || game.reaction || game.currentPlayer !== player) return null;
    const deploymentChoice = game.pendingAttackUnitId && game.pendingAttackUnitId === game.deployedUnitId;
    let best = null;
    function consider(action, score, role, cost = 0) {
      if (savesManaWin(game, player, cost, style)) return;
      score += styleBonus(style, role) - (style === "mana" ? cost : 0);
      if (!best || score > best.score) best = { action, score };
    }
    for (const unit of game.units.filter((item) => item.player === player && item.alive && item.location && !combat.isSilenced(item))) {
      for (const ability of unit.abilities || []) {
        const rule = abilities.targetedManaInfo(ability);
        const key = ability.name.trim().toLowerCase();
        const enemyHome = game.positions.goals[3 - player];
        const enemies = game.units.filter((item) => item.player !== player && item.alive && item.location);
        if (abilities.needsCharge(unit, ability)) {
          // Charging ends the turn, so it is only worth it when the payoff is likely next turn.
          if (!abilities.canCharge(game, unit, ability)) continue;
          const near = enemies.filter((enemy) => combat.hexDistance(unit, enemy) <= 3);
          if (key === "spear of wrath" && enemies.length) consider({ kind: "charge", unitId: unit.id, name: ability.name }, 5 + enemies.filter((enemy) => /skylands/i.test(enemy.biome || "")).length * 2, "offense");
          else if (key === "dark lure" && near.length && abilities.lureSpots(game).length) consider({ kind: "charge", unitId: unit.id, name: ability.name }, 5 + near.length, "offense");
          else if (key === "pheonix flame" && near.length) consider({ kind: "charge", unitId: unit.id, name: ability.name }, 5 + near.length, "defense");
          else if (key === "nimbus aura" && !unit.nimbus && !near.length) consider({ kind: "charge", unitId: unit.id, name: ability.name }, 4, "movement");
          else if (key === "light speed") {
            const priciest = Math.max(0, ...manaCards(game, player).map((card) => card.cost));
            if (priciest >= 3 && game.mana[player - 1] < priciest) consider({ kind: "charge", unitId: unit.id, name: ability.name }, 4 + priciest, "resource");
          }
          continue;
        }
        if (!unit.manaAbilitiesUsed?.includes(ability.name) && rule?.tile && game.mana[player - 1] >= rule.cost) {
          const tiles = abilities.manaTiles(game, unit, ability);
          const own = game.positions.goals[player];
          const threatened = enemies.some((enemy) => combat.hexDistance(enemy, enemyHome) <= reach(enemy) + 1);
          const target = threatened ? enemyHome : own;
          const spot = [...tiles].sort((a, b) => combat.hexDistance(a, target) - combat.hexDistance(b, target))[0];
          if (spot && rule.tile === "swarm") {
            const pick = [...abilities.swarmChoices(game, unit)].sort((a, b) => unitValue(b) - unitValue(a))[0];
            consider({ kind: "mana", unitId: unit.id, name: ability.name, x: spot.x, y: spot.y, choiceId: pick.id }, 10 + (threatened ? 2 : 0), "summon", rule.cost);
          } else if (spot) consider({ kind: "mana", unitId: unit.id, name: ability.name, x: spot.x, y: spot.y }, 9 + (threatened ? 3 : 0), threatened ? "defense" : "summon", rule.cost);
          continue;
        }
        if (!unit.manaAbilitiesUsed?.includes(ability.name) && rule?.lure) {
          for (const target of abilities.targetedManaTargets(game, unit, ability)) {
            const spot = [...abilities.lureSpots(game)].sort((a, b) => combat.hexDistance(b, enemyHome) - combat.hexDistance(a, enemyHome))[0];
            const gain = spot ? combat.hexDistance(spot, enemyHome) - combat.hexDistance(target, enemyHome) : 0;
            if (gain >= 2) consider({ kind: "mana", unitId: unit.id, name: ability.name, targetId: target.id, x: spot.x, y: spot.y }, 10 + gain + (combat.hexDistance(target, enemyHome) <= reach(target) ? 6 : 0), "defense");
          }
          continue;
        }
        if (key === "light speed" && !unit.manaAbilitiesUsed?.includes(ability.name) && abilities.canUseSelfMana(game, unit, ability)) {
          const priciest = Math.max(0, ...manaCards(game, player).filter((card) => game.mana[player - 1] < card.cost).map((card) => card.cost));
          if (priciest >= 2) consider({ kind: "mana", unitId: unit.id, name: ability.name }, 9 + priciest, "resource");
          continue;
        }
        if (!unit.manaAbilitiesUsed?.includes(ability.name) && (rule?.shove || rule?.snatch)) {
          const goal = game.positions.goals[player];
          for (const target of abilities.targetedManaTargets(game, unit, ability)) {
            if (rule.shove && target.player === player) continue;
            // Shove pushes an enemy away from its goal; Snatch pulls an ally toward ours.
            const rank = (spot) => rule.shove ? combat.hexDistance(spot, enemyHome) : -combat.hexDistance(spot, goal);
            const spot = abilities.destinations(game, unit, ability, target).sort((a, b) => rank(b) - rank(a))[0];
            const gain = spot ? rank(spot) - rank(target) + (rule.shove ? combat.hexDistance(unit, goal) - combat.hexDistance(target, goal) : 0) : 0;
            if (gain >= 2) consider({ kind: "mana", unitId: unit.id, name: ability.name, targetId: target.id, x: spot.x, y: spot.y }, 9 + gain, "movement");
          }
          continue;
        }
        if (!unit.manaAbilitiesUsed?.includes(ability.name)) {
          const cost = rule && abilities.abilityCost(game, unit, ability);
          if (rule && game.mana[player - 1] >= cost) {
            const friendly = Boolean(rule.heal || rule.bubble);
            const targets = abilities.targetedManaTargets(game, unit, ability).filter((item) => (item.player === player) === friendly
              && (!rule.bubble || !item.equipment || item.equipment.cardId.startsWith("token:"))
              && (!rule.biomeBlast || biomeBalance(game, item, player) > 0));
            for (const target of targets) {
              if (friendly) {
                consider({ kind: "mana", unitId: unit.id, name: ability.name, targetId: target.id },
                  rule.heal ? 9 + Math.min(rule.heal, target.maxHealth - target.health) : 7, "defense", cost);
                continue;
              }
              const home = game.positions.goals[3 - player];
              const threat = combat.hexDistance(target, home) <= reach(target) ? 8 : 0;
              const damage = /skylands/i.test(target.biome || "") ? 3 : 1;
              const kill = rule.charge && damage >= target.health ? 6 : 0;
              consider({ kind: "mana", unitId: unit.id, name: ability.name, targetId: target.id }, 11 + threat + kill, "offense", cost);
            }
          } else if (abilities.isMana(ability) && game.mana[player - 1] >= abilities.manaCost(ability) && abilities.canUseSelfMana(game, unit, ability)) {
            const offensive = ["whirling edge", "blizzard", "earth tremor"].includes(key);
            consider({ kind: "mana", unitId: unit.id, name: ability.name }, key === "be my guest" ? 6 : 11, offensive ? "offense" : "defense", abilities.manaCost(ability));
          }
        }
        if (game.pendingAttackUnitId && !deploymentChoice && game.pendingAttackUnitId !== unit.id) continue;
        if (abilities.isAction(ability)) {
          const targets = abilities.actionTargets(game, unit);
          if (targets.filter((item) => item.player !== player).length > targets.filter((item) => item.player === player).length)
            consider({ kind: "action", unitId: unit.id, name: ability.name }, 10 + targets.filter((item) => item.player !== player).length, "offense");
        }
        if (abilities.isHeavySlam(ability)) {
          const target = abilities.heavySlamTargets(game, unit)[0];
          const spot = abilities.heavySlamDestinations(game, unit)[0];
          if (target && spot) consider({ kind: "heavy", unitId: unit.id, name: ability.name, targetId: target.id, x: spot.x, y: spot.y }, 11, "offense");
        }
        if (abilities.isMovement(ability) && !unit.stuck && unit.id !== game.deployedUnitId && !(game.recentDeployments || []).includes(unit.id)
          && (!game.pendingAttackUnitId || deploymentChoice)) {
          const center = game.objectives.find((objective) => objective.home === 0 && objective.owner !== player);
          const destination = style === "mana" && center ? center : game.positions.goals[player];
          const before = combat.hexDistance(unit, destination);
          const spots = abilities.movementTargets(game, unit, ability)
            .sort((a, b) => combat.hexDistance(a, destination) - combat.hexDistance(b, destination));
          for (const spot of spots) {
            const distance = combat.hexDistance(spot, destination);
            const wins = spot.x === game.positions.goals[player].x && spot.y === game.positions.goals[player].y;
            if (wins || distance <= before - 2)
              consider({ kind: "movement", unitId: unit.id, name: ability.name, x: spot.x, y: spot.y }, wins ? 1000 : 9 + Math.min(3, before - distance), "movement");
          }
        }
      }
    }
    return best;
  }

  function abilityAction(game, player, style = "defensive") {
    return abilityCandidate(game, player, style)?.action || null;
  }

  function turnAction(game, player, used, style) {
    const card = cardCandidate(game, player, used, style);
    const ability = abilityCandidate(game, player, style);
    if (card && (!ability || card.score >= ability.score)) return { type: "card", ...card.action };
    return ability ? { type: "ability", ...ability.action } : null;
  }

  function attackPower(unit, target, range, game) {
    let magic = 0;
    let blockable = 0;
    const targetDice = combat.baseAttackDice(target, game);
    for (const die of combat.attackDice(unit, game)) {
      if (die === "magic" && (range === 1 || combat.hasRangedMagic(unit, game))) magic += 0.5;
      if (die === "melee" && range === 1) blockable += (5 / 6) * (targetDice.includes("magic") ? 2 : 1);
      if (die === "ranged") blockable += (2 / 3) * (targetDice.includes("melee") ? 2 : 1);
    }
    if (combat.reflectsMagic(target, game)) magic = 0;
    if (combat.magicCanBeBlocked(target, game)) { blockable += magic; magic = 0; }
    const damage = magic + Math.max(0, blockable - (combat.ignoresDefense(unit, target, game) ? 0 : combat.defenseDice(target, game) * 0.5));
    return (target.tags || []).some((tag) => tag.toLowerCase() === "dragon")
      && combat.hasAbility(unit, "dragon slayer")
      ? damage * 2 : damage;
  }

  function attackRange(game, unit, target) {
    if (!target.ranged) return 1;
    if (!target.approach) return 2;
    const home = game.positions.goals[1];
    if (unit.x === home.x && unit.y === home.y) return 2;
    return attackPower(unit, target.occupant, 1, game) > attackPower(unit, target.occupant, 2, game) ? 1 : 2;
  }

  function manaRace(game) {
    const turns = (player) => {
      const gain = objectives.manaGain(game, player);
      return gain ? Math.ceil(Math.max(0, objectives.WIN_MANA - game.mana[player - 1]) / gain) : Infinity;
    };
    const center = game.objectives.find((objective) => objective.home === 0);
    const playerTurns = turns(1);
    const aiTurns = turns(2);
    return { center, playerTurns, aiTurns, threatened: Boolean(center && center.owner === 1 && Number.isFinite(playerTurns) && playerTurns <= aiTurns) };
  }

  function centerPriority(game, memory) {
    const race = manaRace(game);
    if (!race.center) return false;
    const ownPoints = objectives.points(game, race.center, 2);
    const enemyPoints = objectives.points(game, race.center, 1);
    const owner = ownPoints > enemyPoints ? 2 : enemyPoints > ownPoints ? 1 : race.center.owner;
    return owner !== 2 && (race.threatened || memory.style === "mana");
  }

  // Rates every attack the units could start this turn: any at all, and whether one is not a losing trade.
  function attackOutlook(game, units, collectOptions) {
    const outlook = { any: false, favorable: false };
    for (const unit of units) {
      for (const option of collectOptions(unit).values()) {
        if (option.objective) {
          if (objectives.objectiveAt(game, option.x, option.y).owner === unit.player) continue;
          outlook.any = outlook.favorable = true;
          continue;
        }
        const enemy = option.occupant;
        if (!enemy || enemy.player === unit.player) continue;
        outlook.any = true;
        const range = attackRange(game, unit, option);
        const dealt = attackPower(unit, enemy, range, game);
        const taken = attackPower(enemy, unit, range, game);
        if (dealt >= enemy.health || (taken < unit.health && dealt >= taken)) outlook.favorable = true;
      }
    }
    return outlook;
  }

  function bestTarget(game, unit, targets, memory) {
    const { center } = manaRace(game);
    const prioritizeCenter = centerPriority(game, memory);
    let best = null;
    let bestScore = -Infinity;
    for (const target of targets.values()) {
      if (target.occupant?.player === unit.player || (!target.occupant && !target.objective)) continue;
      let score;
      if (target.objective) {
        const objective = objectives.objectiveAt(game, target.x, target.y);
        score = objective.owner === 2 ? -50 : 5;
        if (prioritizeCenter && objective === center) {
          score += 50;
          if (objectives.points(game, center, 2) + 1 > objectives.points(game, center, 1)) score += 200;
        }
      } else {
        const enemy = target.occupant;
        score = (enemy.health <= 1 ? 100 : 0) - enemy.health * 10 + unit.health;
        const home = game.positions.goals[1];
        const guarded = game.units.some((ally) => ally.player === 2 && ally.alive && ally.location && ally.x === home.x && ally.y === home.y);
        if (!guarded && combat.hexDistance(enemy, home) <= enemy.move) score += 120;
        if (prioritizeCenter && combat.hexDistance(enemy, center) <= 1) score += 60;
      }
      if (score > bestScore) { best = target; bestScore = score; }
    }
    return best;
  }

  function bestHomeDeployment(game, bench, spawns) {
    const home = game.positions.goals[1];
    let best = null;
    for (const unit of bench) {
      for (const spot of spawns) {
        for (const enemy of game.units) {
          if (enemy.player !== 1 || !enemy.alive || !enemy.location || combat.hexDistance(enemy, home) > enemy.move) continue;
          const distance = combat.hexDistance(spot, enemy);
          if (distance !== 1 && !(distance === 2 && combat.hasRangedAttack(unit, game))) continue;
          const power = attackPower(unit, enemy, distance, game);
          if (!best || power > best.power) best = { type: "deploy", unit, x: spot.x, y: spot.y, power };
        }
      }
    }
    return best;
  }

  function bestHomeAttack(game, units, blocker, reachable, attackTargets, immediateOnly = false) {
    const home = game.positions.goals[1];
    let best = null;
    for (const unit of units) {
      const options = unit === blocker ? attackTargets(unit) : reachable(unit);
      for (const target of options.values()) {
        const enemy = target.occupant;
        if (!enemy || enemy.player !== 1 || combat.hexDistance(enemy, home) > enemy.move + (immediateOnly ? 0 : 2)) continue;
        const power = attackPower(unit, enemy, attackRange(game, unit, target), game);
        if (!best || power > best.power || (power === best.power && enemy.health < best.target.occupant.health)) {
          best = { type: "attack", unit, target, power };
        }
      }
    }
    return best;
  }

  function centerAction(game, memory, units, bench, spawns, blocker, reachable, attackTargets) {
    if (!centerPriority(game, memory)) return null;
    const { center, playerTurns } = manaRace(game);
    const enemyPoints = objectives.points(game, center, 1);
    const ownPoints = objectives.points(game, center, 2);
    const home = game.positions.goals[1];
    const immediateGoalThreat = game.units.some((unit) => unit.player === 1 && unit.alive && unit.location
      && combat.hexDistance(unit, home) <= unit.move);
    const keepBlocker = blocker && (immediateGoalThreat || playerTurns > 2) ? blocker : null;
    let capture = null;
    let contribution = null;
    let approach = null;
    let objectiveMove = null;
    let centerAttack = null;

    for (const unit of units) {
      const attacks = attackTargets(unit);
      const options = unit === keepBlocker ? attacks : reachable(unit);
      for (const option of options.values()) {
        if (option.occupant) {
          const enemy = option.occupant;
          if (enemy.player !== 1 || combat.hexDistance(enemy, center) > 1) continue;
          const power = attackPower(unit, enemy, attackRange(game, unit, option), game);
          if (!centerAttack || power > centerAttack.power) centerAttack = { type: "attack", unit, target: option, power };
          continue;
        }
        if (option.objective || unit === keepBlocker) continue;
        const before = combat.hexDistance(unit, center);
        const after = combat.hexDistance(option, center);
        const objectiveOpen = !objectives.unitAt(game, center.x, center.y);
        const canAttackObjective = objectiveOpen && (after === 1 || (after === 2 && combat.hasRangedAttack(unit, game)));
        if (canAttackObjective) {
          const power = attackPower(unit, { dice: [], defenseDice: objectives.DEFENSE_DICE }, after, game);
          const points = ownPoints - (before <= 1 ? 1 : 0) + (after <= 1 ? 1 : 0);
          const flipsControl = points + 1 > enemyPoints;
          const previousFlips = objectiveMove && objectiveMove.points + 1 > enemyPoints;
          if (!objectiveMove || (flipsControl && !previousFlips) || (flipsControl === previousFlips && power > objectiveMove.power)) {
            objectiveMove = { type: "move", unit, x: option.x, y: option.y, power, points };
          }
        }
        if (before > 1 && after <= 1) {
          const action = { type: "move", unit, x: option.x, y: option.y, distance: after };
          if (ownPoints + 1 > enemyPoints && (!capture || after < capture.distance)) capture = action;
          if (!contribution || after < contribution.distance) contribution = action;
        } else if (before > 1 && after < before && (!approach || after < approach.distance)) {
          approach = { type: "move", unit, x: option.x, y: option.y, distance: after };
        }
      }
    }

    for (const spot of spawns) {
      if (combat.hexDistance(spot, center) > 1 || !bench.length) continue;
      const unit = bench.reduce((best, candidate) => candidate.dice.length > best.dice.length ? candidate : best);
      const action = { type: "deploy", unit, x: spot.x, y: spot.y, distance: combat.hexDistance(spot, center) };
      if (ownPoints + 1 > enemyPoints && (!capture || action.distance < capture.distance)) capture = action;
      if (!contribution || action.distance < contribution.distance) contribution = action;
    }

    if (capture) return capture;
    if (objectiveMove && objectiveMove.points + 1 > enemyPoints) return objectiveMove;
    if (contribution) return contribution;
    if (centerAttack && ownPoints > enemyPoints - 1 && centerAttack.power >= centerAttack.target.occupant.health) return centerAttack;
    if (objectiveMove) return objectiveMove;
    if (centerAttack) return centerAttack;
    if (approach) return approach;
    if (bench.length && spawns.length) {
      const spot = spawns.reduce((best, candidate) => combat.hexDistance(candidate, center) < combat.hexDistance(best, center) ? candidate : best);
      const unit = bench.reduce((best, candidate) => candidate.dice.length > best.dice.length ? candidate : best);
      return { type: "deploy", unit, x: spot.x, y: spot.y };
    }
    return null;
  }

  return { attackOutlook, reach, enemyChargeThreat, cardAction, spellChoice, abilityAction, turnAction, attackPower, attackRange, manaRace, centerPriority, bestTarget, bestHomeAttack, bestHomeDeployment, centerAction };
})();

if (typeof module !== "undefined") module.exports = MythosAI;
