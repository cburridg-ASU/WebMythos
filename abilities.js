(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./map-layout"), require("./combat"));
  else root.MythosAbilities = factory(MythosMap, MythosCombat);
})(typeof globalThis !== "undefined" ? globalThis : this, function (map, combat) {
  // Abilities are recognized by name and the type shown on the sheet (Passive, Movement, "N mana"); the effect text is for display.
  const movement = { "sand crawler": "movement", "dive": "movement", "horn charge": "movement", "feral lunge": "1 mana", "illusive retreat": "movement" };
  const HORN_CHARGE_RANGE = 3;
  const selfMana = { "gaurdians blessing": "2 mana", "whirling edge": "3 mana", "blizzard": "2 mana", "light speed": "charge" };
  const categoryOf = (ability) => ability?.cost?.trim().toLowerCase();
  const manaCost = (ability) => Number(categoryOf(ability)?.match(/^(\d+) mana$/)?.[1]) || 0;
  const targetedMana = {
    "fire ball": { cost: 3, range: 2, accuracy: 0.5, damage: 2, type: "magic", status: "burned" },
    "frost slash": { cost: 2, range: 1, enemy: true, damage: 1, type: "true", status: "freezing" },
    "hydro force": { cost: 3, range: 2, enemy: true, damage: 2, type: "true", status: "silenced" },
    "doom decay": { cost: 1, darklands: true, status: "decay" },
    "dragon strike": { cost: 3, range: 1, enemy: true, damage: "dragons", type: "true" },
    "improvised weapon": { cost: 1, range: 1, ally: true, borrow: true },
    "berry gift": { cost: 1, ally: true, heal: 2, woodlands: true },
    "heat wave": { cost: 2, biomeBlast: true, damage: 1, type: "true" },
    "twin blades": { cost: 2, range: 1, enemy: true, attack: true },
    "spear of wrath": { cost: 0, charge: true, enemy: true, damage: "skylands", type: "true" },
    "dark lure": { cost: 0, charge: true, range: 1, enemy: true, lure: true },
    "swarm": { cost: 2, tile: "swarm" },
    "mobilized mycelium": { cost: 2, tile: "woodlands" },
  };

  function targetedManaInfo(ability) {
    const rule = targetedMana[ability?.name?.trim().toLowerCase()];
    return rule && categoryOf(ability) === (rule.charge ? "charge" : `${rule.cost} mana`) ? rule : null;
  }

  // Charge abilities are spent like mana abilities, but only after the Mythos has ended a turn charging them.
  const isCharged = (unit, ability) => Boolean(unit?.charges?.includes(ability?.name));
  const isChargeAbility = (ability) => categoryOf(ability) === "charge" && Boolean(targetedManaInfo(ability) || selfMana[ability?.name?.trim().toLowerCase()]);
  const needsCharge = (unit, ability) => isChargeAbility(ability) && !isCharged(unit, ability);
  const spendCharge = (unit, ability) => { if (isChargeAbility(ability)) unit.charges = unit.charges.filter((name) => name !== ability.name); };

  function canCharge(game, unit, ability) {
    return isChargeAbility(ability) && !isCharged(unit, ability) && Boolean(unit.alive && unit.location) && unit.equipment?.cardId !== "token:silenced"
      && !game.gameOver && !game.reaction && game.currentPlayer === unit.player
      && !game.hasMoved;
  }

  function charge(game, unit, ability) {
    if (!canCharge(game, unit, ability)) return false;
    unit.charges = [...(unit.charges || []), ability.name];
    return true;
  }

  function openSpots(game, test) {
    const spots = [];
    for (let y = 0; y < map.SIZE; y++) for (let x = 0; x < map.SIZE; x++) {
      if (!map.isPlayable(game.map.seed, x, y) || occupied(game, x, y) || game.objectives?.some((item) => item.home && item.x === x && item.y === y)) continue;
      if (test(x, y)) spots.push({ x, y });
    }
    return spots;
  }

  const lureSpots = (game) => openSpots(game, (x, y) => game.map.biomes[y][x] === "Darklands");

  // Every Insectoid Mythos in hand can be summoned by Swarm.
  function swarmChoices(game, unit) {
    const hand = game.basicCards?.[unit.player - 1]?.hand || [];
    return game.units.filter((item) => item.player === unit.player && !item.location && item.alive !== false && hand.includes(`unit:${item.id}`)
      && (item.tags || []).some((tag) => tag.toLowerCase() === "insectoid"));
  }

  const swarmUnit = (game, unit, choiceId = null) => {
    const choices = swarmChoices(game, unit);
    return choices.find((item) => item.id === choiceId) || (choiceId == null ? choices[0] : undefined);
  };

  // Swarm and Mobilized Mycelium pick an empty space instead of a Mythos.
  function manaTiles(game, unit, ability) {
    const rule = targetedManaInfo(ability);
    if (!rule?.tile || !unit?.location || needsCharge(unit, ability)) return [];
    if (rule.tile === "swarm") return swarmChoices(game, unit).length ? openSpots(game, (x, y) => map.neighbors(unit.x, unit.y).some((spot) => spot.x === x && spot.y === y)) : [];
    return openSpots(game, (x, y) => game.map.biomes[y][x] === "Woodlands");
  }

  function displayText(ability) {
    return combat.abilityText(ability);
  }

  function targetedManaMessage(unit, target, result) {
    if (result.summoned) return `${unit.name} uses ${result.name}, summoning ${result.summoned}.`;
    if (result.lured != null) return `${unit.name} uses ${result.name}, pulling ${target.name} into the Darklands${result.defeated ? " where it is defeated" : ""}.`;
    const start = `${unit.name} uses ${result.name} on ${target.name}`;
    if (!result.hit) return `${start}, but misses.`;
    if (result.attackOutcome) return `${unit.name} uses ${result.name} on ${target.name}. ${result.attackOutcome}`;
    if (result.biome) return `${unit.name} uses ${result.name}, dealing ${result.damage} true damage to every Mythos in the ${result.biome} biome.`;
    const details = [];
    if (result.blocked) details.push("damage blocked");
    if (result.status) details.push(`${result.status} applied`);
    if (result.tokenExhausted) details.push("no curse token available");
    return `${start}${details.length ? ` (${details.join(", ")})` : ""}.`;
  }

  function targetedManaTargets(game, unit, ability) {
    const rule = targetedManaInfo(ability);
    if (!rule || rule.tile || !unit?.location || needsCharge(unit, ability) || (rule.lure && !lureSpots(game).length) || (rule.woodlands && game.map.biomes[unit.y][unit.x] !== "Woodlands")) return [];
    return game.units.filter((target) => target.alive && target.location && (!rule.damage || rule.biomeBlast || target.id !== unit.id)
      && (!rule.ally || (target.player === unit.player && target.id !== unit.id)) && (!rule.heal || target.health < target.maxHealth)
      && (!rule.darklands || game.map.biomes[target.y][target.x] === "Darklands")
      && (!rule.enemy || target.player !== unit.player) && (!rule.range || combat.hexDistance(unit, target) <= rule.range));
  }

  function isAction(ability) {
    return ability?.name?.trim().toLowerCase() === "whirling edge" && categoryOf(ability) === "action";
  }

  function isHeavySlam(ability) {
    return ability?.name?.trim().toLowerCase() === "heavy slam" && categoryOf(ability) === "action";
  }

  function heavySlamDestinations(game, unit) {
    return map.neighbors(unit.x, unit.y).filter((spot) => map.isPlayable(game.map.seed, spot.x, spot.y)
      && !game.units.some((other) => other.alive && other.location && other.x === spot.x && other.y === spot.y));
  }

  function heavySlamTargets(game, unit) {
    if (!heavySlamDestinations(game, unit).length) return [];
    return actionTargets(game, unit).filter((other) => other.player !== unit.player);
  }

  function actionTargets(game, unit) {
    const adjacent = map.neighbors(unit.x, unit.y);
    return game.units.filter((other) => other.alive && other.location && other.id !== unit.id
      && adjacent.some((spot) => spot.x === other.x && spot.y === other.y));
  }

  function isMana(ability) {
    const name = ability?.name?.trim().toLowerCase();
    return Boolean(selfMana[name] && categoryOf(ability) === selfMana[name]);
  }

  // Guardians Blessing affects adjacent allies; Whirling Edge hits every adjacent Mythos and any adjacent center objective.
  function manaTargets(game, unit, ability) {
    const adjacent = actionTargets(game, unit);
    const name = ability?.name?.trim().toLowerCase();
    if (name === "whirling edge") return adjacent;
    // Blizzard sticks every enemy Mythos standing in a Glacial biome.
    if (name === "light speed") return [];
    if (name === "blizzard") return game.units.filter((other) => other.alive && other.location && other.player !== unit.player
      && !other.stuck && game.map.biomes[other.y][other.x] === "Glacial");
    return adjacent.filter((other) => other.player === unit.player);
  }

  function whirlingObjectives(game, unit) {
    return game.objectives.filter((objective) => !objective.home && map.neighbors(unit.x, unit.y).some((spot) => spot.x === objective.x && spot.y === objective.y));
  }

  function canUseSelfMana(game, unit, ability) {
    if (!isMana(ability) || needsCharge(unit, ability)) return false;
    if (ability.name.trim().toLowerCase() === "light speed") return !game.lightSpeed?.[unit.player - 1];
    const whirling = ability.name.trim().toLowerCase() === "whirling edge";
    return manaTargets(game, unit, ability).length > 0 || (whirling && whirlingObjectives(game, unit).length > 0);
  }

  // hooks.damage(target) applies 1 true damage to a Mythos so the caller can handle defeat rules.
  function useMana(game, unit, ability, hooks = {}) {
    const cost = manaCost(ability);
    if (!isMana(ability) || unit.equipment?.cardId === "token:silenced" || !unit.alive || !unit.location || game.gameOver || game.currentPlayer !== unit.player
      || game.mana[unit.player - 1] < cost || unit.manaAbilitiesUsed?.includes(ability.name)
      || !canUseSelfMana(game, unit, ability)) return false;
    const targets = manaTargets(game, unit, ability);
    spendCharge(unit, ability);
    game.mana[unit.player - 1] -= cost;
    unit.manaAbilitiesUsed = [...(unit.manaAbilitiesUsed || []), ability.name];
    if (ability.name.trim().toLowerCase() === "whirling edge") {
      for (const target of targets) hooks.damage?.(target);
      for (const objective of whirlingObjectives(game, unit)) objective.bonus[unit.player - 1] += 1;
    } else if (ability.name.trim().toLowerCase() === "light speed") {
      game.lightSpeed = [...(game.lightSpeed || [false, false])];
      game.lightSpeed[unit.player - 1] = true;
    } else if (ability.name.trim().toLowerCase() === "blizzard") {
      for (const target of targets) target.stuck = true;
    } else for (const target of targets) target.guardianBlessings = [...(target.guardianBlessings || []), unit.player];
    return true;
  }

  function manaMessage(unit, ability) {
    if (ability.name.trim().toLowerCase() === "light speed") return `${unit.name} uses ${ability.name}; the next mana card costs 0.`;
    if (ability.name.trim().toLowerCase() === "blizzard") return `${unit.name} uses ${ability.name}, sticking every enemy Mythos in a Glacial biome.`;
    return ability.name.trim().toLowerCase() === "whirling edge"
      ? `${unit.name} uses ${ability.name}, dealing 1 true damage to adjacent Mythos and objectives.`
      : `${unit.name} uses ${ability.name}, granting adjacent allies +2 defense dice.`;
  }

  function startTurn(game, player) {
    for (const unit of game.units) {
      if (unit.player === player) unit.manaAbilitiesUsed = [];
      if (unit.guardianBlessings) unit.guardianBlessings = unit.guardianBlessings.filter((owner) => owner !== player);
    }
  }

  function endTurn(game, player) {
    for (const unit of game.units) {
      if (unit.doomDefensePlayer === player) unit.doomDefensePlayer = null;
      if (unit.player === player) unit.borrowedDice = null;
    }
  }

  function isMovement(ability) {
    const name = ability?.name?.trim().toLowerCase();
    return Boolean(movement[name] && categoryOf(ability) === movement[name]);
  }

  function occupied(game, x, y) {
    return game.units.some((unit) => unit.alive && unit.location && unit.x === x && unit.y === y);
  }

  function movementPath(game, unit, ability, x, y) {
    if (!isMovement(ability) || game.mana?.[unit.player - 1] < manaCost(ability) || unit.equipment?.cardId === "token:silenced" || !unit.alive || !unit.location || unit.stuck || !map.isPlayable(game.map.seed, x, y)
      || (unit.x === x && unit.y === y) || occupied(game, x, y)) return null;
    const name = ability.name.trim().toLowerCase();
    if (name === "illusive retreat") {
      const home = game.objectives?.find((objective) => objective.home === unit.player);
      return home && home.x === x && home.y === y ? [{ x, y }] : null;
    }
    if (name === "sand crawler") return game.map.biomes[y][x] === "Desert" ? [{ x, y }] : null;
    if (name === "dive") return game.map.biomes[unit.y][unit.x] === "Ocean" && game.map.biomes[y][x] === "Ocean" ? [{ x, y }] : null;
    if (name === "feral lunge") {
      const adjacent = map.neighbors(x, y);
      const withinRange = new Set([`${unit.x},${unit.y}`]);
      let frontier = [{ x: unit.x, y: unit.y }];
      for (let distance = 0; distance < 2; distance++) {
        frontier = frontier.flatMap((spot) => map.neighbors(spot.x, spot.y))
          .filter((spot) => {
            const key = `${spot.x},${spot.y}`;
            if (withinRange.has(key)) return false;
            withinRange.add(key);
            return true;
          });
      }
      return game.units.some((enemy) => enemy.alive && enemy.location && enemy.player !== unit.player
        && withinRange.has(`${enemy.x},${enemy.y}`) && adjacent.some((spot) => spot.x === enemy.x && spot.y === enemy.y)) ? [{ x, y }] : null;
    }

    const q0 = unit.x - (unit.y - (unit.y & 1)) / 2;
    const q1 = x - (y - (y & 1)) / 2;
    const deltaQ = q1 - q0;
    const deltaR = y - unit.y;
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
    for (const [dq, dr] of directions) {
      for (let distance = 1; distance <= HORN_CHARGE_RANGE; distance++) {
        if (deltaQ !== dq * distance || deltaR !== dr * distance) continue;
        let previous = { x: unit.x, y: unit.y };
        const path = [];
        for (let step = 1; step <= distance; step++) {
          if (!map.canContinueMovement(unit, game.map, previous, step - 1)) return null;
          const row = unit.y + dr * step;
          const column = q0 + dq * step + (row - (row & 1)) / 2;
          if (!map.isPlayable(game.map.seed, column, row) || occupied(game, column, row)) return null;
          previous = { x: column, y: row };
          path.push(previous);
        }
        return path;
      }
    }
    return null;
  }

  // Illusive Retreat grants evasion when the Mythos lands in a Glacial or Ocean biome.
  function afterMovement(game, unit, ability) {
    if (ability?.name?.trim().toLowerCase() !== "illusive retreat" || !unit.location) return false;
    unit.evasion = ["Glacial", "Ocean"].includes(game.map.biomes[unit.y][unit.x]);
    return unit.evasion;
  }

  function validMovement(game, unit, ability, x, y) {
    return Boolean(movementPath(game, unit, ability, x, y));
  }

  function movementOptions(game, unit, allowance) {
    const options = new Map();
    const start = { x: unit.x, y: unit.y, steps: 0, danger: 0, path: [] };
    const best = new Map([[`${unit.x},${unit.y}`, start]]);
    const queue = [start];
    while (queue.length) {
      queue.sort((a, b) => a.steps - b.steps || a.danger - b.danger);
      const current = queue.shift();
      if (best.get(`${current.x},${current.y}`) !== current || !map.canContinueMovement(unit, game.map, current, current.steps)) continue;
      for (const spot of map.neighbors(current.x, current.y)) {
        const key = `${spot.x},${spot.y}`;
        const steps = current.steps + 1;
        if (steps > allowance || !map.isPlayable(game.map.seed, spot.x, spot.y)) continue;
        const other = game.units.find((candidate) => candidate.alive && candidate.location && candidate.x === spot.x && candidate.y === spot.y);
        const flying = /skylands/i.test(unit.biome || "");
        // Skylands Mythos fly over occupied hexes, but may only land on empty ones.
        if (other && flying && current.through) {
          if (!best.has(key)) { const passing = { ...spot, steps, danger: current.danger, path: current.path, through: true }; best.set(key, passing); queue.push(passing); }
          continue;
        }
        if (other?.player === unit.player) {
          if (flying && !best.has(key)) { const passing = { ...spot, steps, danger: current.danger, path: current.path, through: true }; best.set(key, passing); queue.push(passing); }
          continue;
        }
        const danger = current.danger + (!other && unit.equipment?.cardId === "cursed-trinket" && game.map.biomes[spot.y][spot.x] === "Darklands" ? 1 : 0);
        const path = other ? current.path : [...current.path, spot];
        const previous = options.get(key);
        if (previous && (previous.steps < steps || (previous.steps === steps && previous.danger <= danger))) continue;
        const option = { ...spot, steps, danger, path, occupant: other || null, approach: other ? { x: current.x, y: current.y } : null };
        options.set(key, option);
        if (!other) {
          best.set(key, option);
          queue.push(option);
        } else if (flying && !best.has(key)) {
          const passing = { ...spot, steps, danger, path: current.path, through: true };
          best.set(key, passing);
          queue.push(passing);
        }
      }
    }
    return options;
  }

  function movementTargets(game, unit, ability) {
    const targets = [];
    for (let y = 0; y < map.SIZE; y++) for (let x = 0; x < map.SIZE; x++) {
      if (validMovement(game, unit, ability, x, y)) targets.push({ x, y });
    }
    return targets;
  }

  function kind(ability) {
    const type = categoryOf(ability) || "passive";
    if (type === "movement") return "movement";
    if (type === "charge") return "charge";
    if (type === "action" || type === "active") return "active";
    return /\d+\s*mana|mana\s*\d+/.test(type) ? "mana" : "passive";
  }

  // Mana abilities lead with their cost, e.g. "3 Fire Ball".
  function label(ability) {
    const mana = kind(ability) === "mana" ? categoryOf(ability).match(/\d+/)?.[0] : null;
    return mana ? `${mana} ${ability.name}` : ability.name;
  }

  return { openSpots, isChargeAbility, isCharged, canCharge, charge, spendCharge, needsCharge, manaTiles, lureSpots, swarmUnit, swarmChoices, afterMovement, kind, label, isAction, isHeavySlam, actionTargets, heavySlamTargets, heavySlamDestinations, isMana, manaTargets, canUseSelfMana, whirlingObjectives, useMana, manaMessage, manaCost, targetedManaInfo, targetedManaTargets, targetedManaMessage, displayText, startTurn, endTurn, isMovement, movementPath, validMovement, movementTargets, movementOptions };
});
