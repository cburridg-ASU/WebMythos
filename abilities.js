(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./map-layout"), require("./combat"));
  else root.MythosAbilities = factory(MythosMap, MythosCombat);
})(typeof globalThis !== "undefined" ? globalThis : this, function (map, combat) {
  const movement = {
    "sand crawler": "movetoanyunoccupieddesertbiomespace",
    "dive": "mustbeinanoceanbiomeyoumaymovetoanyotheroceanbiome",
    "horn charge": "moveupto5spacesinastraightline",
    "feral lunge": "rangeof2moveadjacenttoanenemymythos",
  };
  const normalize = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const targetedMana = {
    "fire ball": { text: "accuracy50rangeof2deal1magicdamageandthetargetisnowburned", display: "Accuracy 50%, range 2: deal 2 magic damage and burn the target.", cost: 3, range: 2, accuracy: 0.5, damage: 2, type: "magic", status: "burned" },
    "frost slash": { text: "deal1meleedamagetoanenemymythos35chancethetargetisnowfreezing", cost: 2, range: 1, enemy: true, damage: 1, type: "melee", status: "freezing", chance: 0.35 },
    "hydro force": { text: "accuracy50rangeof3deal1rangeddamageandthetargetisnowsilenced", display: "Accuracy 50%, range 3: deal 2 ranged damage and silence the target.", cost: 2, range: 3, accuracy: 0.5, damage: 2, type: "ranged", status: "silenced" },
    "doom decay": { text: "setamythosdefensedicecountto1forthisturnifthattargetisinadarklandsbiometheyarenowcursed", display: "Set a Mythos's defense to 1 this turn. On Darklands, curse it to keep its defense at 1.", cost: 3 },
  };

  function targetedManaInfo(ability) {
    const rule = targetedMana[ability?.name?.trim().toLowerCase()];
    return rule && (normalize(ability.text) === rule.text || (rule.display && normalize(ability.text) === normalize(rule.display)))
      && ability.cost?.trim().toLowerCase() === `${rule.cost} mana` ? rule : null;
  }

  function displayText(ability) {
    return targetedManaInfo(ability)?.display || combat.abilityText(ability);
  }

  function targetedManaMessage(unit, target, result) {
    const start = `${unit.name} uses ${result.name} on ${target.name}`;
    if (!result.hit) return `${start}, but misses.`;
    const details = [];
    if (result.blocked) details.push("damage blocked");
    if (result.status) details.push(`${result.status} applied`);
    if (result.tokenExhausted) details.push("no curse token available");
    return `${start}${details.length ? ` (${details.join(", ")})` : ""}.`;
  }

  function targetedManaTargets(game, unit, ability) {
    const rule = targetedManaInfo(ability);
    if (!rule || !unit?.location) return [];
    return game.units.filter((target) => target.alive && target.location && (!rule.damage || target.id !== unit.id)
      && (!rule.enemy || target.player !== unit.player) && (!rule.range || combat.hexDistance(unit, target) <= rule.range));
  }

  function isAction(ability) {
    return ability?.name?.trim().toLowerCase() === "whirling edge" && ability.cost?.trim().toLowerCase() === "action"
      && ["deald6attackdamagetoalladjacentmythos", "deal1truedamagetoalladjacentmythos"].includes(normalize(ability.text));
  }

  function isHeavySlam(ability) {
    return ability?.name?.trim().toLowerCase() === "heavy slam" && ability.cost?.trim().toLowerCase() === "action"
      && normalize(ability.text) === "movetargetenemymythostoanemptyadjacentspacetothismythosthendeal1meleedamage";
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
    return ability?.name?.trim().toLowerCase() === "gaurdians blessing" && ability.cost?.trim().toLowerCase() === "2 mana"
      && normalize(ability.text) === "giveadjacentallies2defdicefor1turn";
  }

  function manaTargets(game, unit) {
    return actionTargets(game, unit).filter((other) => other.player === unit.player);
  }

  function useMana(game, unit, ability) {
    if (!isMana(ability) || unit.equipment?.cardId === "token:silenced" || !unit.alive || !unit.location || game.gameOver || game.currentPlayer !== unit.player
      || (game.pendingAttackUnitId && game.pendingAttackUnitId !== game.deployedUnitId)
      || game.mana[unit.player - 1] < 2 || unit.manaAbilitiesUsed?.includes(ability.name)) return false;
    const targets = manaTargets(game, unit);
    if (!targets.length) return false;
    game.mana[unit.player - 1] -= 2;
    unit.manaAbilitiesUsed = [...(unit.manaAbilitiesUsed || []), ability.name];
    for (const target of targets) target.guardianBlessings = [...(target.guardianBlessings || []), unit.player];
    return true;
  }

  function startTurn(game, player) {
    for (const unit of game.units) {
      if (unit.player === player) unit.manaAbilitiesUsed = [];
      if (unit.guardianBlessings) unit.guardianBlessings = unit.guardianBlessings.filter((owner) => owner !== player);
    }
  }

  function endTurn(game, player) {
    for (const unit of game.units) if (unit.doomDefensePlayer === player) unit.doomDefensePlayer = null;
  }

  function isMovement(ability) {
    const name = ability?.name?.trim().toLowerCase();
    return Boolean(movement[name] && ability.cost?.trim().toLowerCase() === "movement"
      && normalize(ability.text) === movement[name]);
  }

  function occupied(game, x, y) {
    return game.units.some((unit) => unit.alive && unit.location && unit.x === x && unit.y === y);
  }

  function movementPath(game, unit, ability, x, y) {
    if (!isMovement(ability) || unit.equipment?.cardId === "token:silenced" || !unit.alive || !unit.location || unit.stuck || !map.isPlayable(game.map.seed, x, y)
      || (unit.x === x && unit.y === y) || occupied(game, x, y)) return null;
    const name = ability.name.trim().toLowerCase();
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
      for (let distance = 1; distance <= 5; distance++) {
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
        if (other?.player === unit.player) continue;
        const danger = current.danger + (!other && unit.equipment?.cardId === "cursed-trinket" && game.map.biomes[spot.y][spot.x] === "Darklands" ? 1 : 0);
        const path = other ? current.path : [...current.path, spot];
        const previous = options.get(key);
        if (previous && (previous.steps < steps || (previous.steps === steps && previous.danger <= danger))) continue;
        const option = { ...spot, steps, danger, path, occupant: other || null, approach: other ? { x: current.x, y: current.y } : null };
        options.set(key, option);
        if (!other) {
          best.set(key, option);
          queue.push(option);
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

  return { isAction, isHeavySlam, actionTargets, heavySlamTargets, heavySlamDestinations, isMana, manaTargets, useMana, targetedManaInfo, targetedManaTargets, targetedManaMessage, displayText, startTurn, endTurn, isMovement, movementPath, validMovement, movementTargets, movementOptions };
});
