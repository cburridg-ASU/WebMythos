const MythosObjectives = (() => {
  const combat = typeof module !== "undefined" ? require("./combat") : MythosCombat;
  const SIZE = 7;
  const WIN_MANA = 30;
  const DEFENSE_DICE = 3;
  const START_MANA = [0, 1];

  function hexDistance(first, second) {
    const firstColumn = first.x - (first.y - (first.y & 1)) / 2;
    const secondColumn = second.x - (second.y - (second.y & 1)) / 2;
    const columnDifference = firstColumn - secondColumn;
    const rowDifference = first.y - second.y;
    return (Math.abs(columnDifference) + Math.abs(rowDifference) + Math.abs(columnDifference + rowDifference)) / 2;
  }

  // owner is the controlling player (0 = nobody); bonus holds permanent points earned by damaging the objective.
  function createObjectives(positions) {
    const home = [1, 2].flatMap((player) => positions.spawns[player].map((spot) => ({
      ...spot, home: player, owner: player, bonus: [0, 0],
    })));
    return [...home, { ...positions.center, home: 0, owner: 0, bonus: [0, 0] }];
  }

  function startMana() {
    return [...START_MANA];
  }

  function objectiveAt(game, x, y) {
    return game.objectives.find((objective) => objective.x === x && objective.y === y) || null;
  }

  function unitAt(game, x, y) {
    return game.units.find((unit) => unit.alive && unit.location && unit.x === x && unit.y === y) || null;
  }

  function points(game, objective, player) {
    const present = game.units.filter((unit) => unit.player === player && unit.alive && unit.location && hexDistance(unit, objective) <= 1).length;
    return present + objective.bonus[player - 1];
  }

  // The player with strictly the most points controls an objective; ties keep the current controller.
  function updateControl(game) {
    for (const objective of game.objectives) {
      const one = points(game, objective, 1);
      const two = points(game, objective, 2);
      if (one > two) objective.owner = 1;
      else if (two > one) objective.owner = 2;
    }
  }

  function controlled(game, player) {
    return game.objectives.filter((objective) => objective.owner === player);
  }

  function canDeployAt(game, player, x, y, unit = null) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || unitAt(game, x, y)) return false;
    const objective = objectiveAt(game, x, y);
    if (objective && (objective.home === player || objective.owner === player)) return true;
    // Sea Dweller can surface in open ocean when every deployment space is taken.
    return Boolean(unit && game.map?.biomes?.[y]?.[x] === "Ocean" && combat.hasAbility(unit, "sea dweller", game) && !deploySpots(game, player).length);
  }

  function deploySpots(game, player, unit = null) {
    const spots = game.objectives.filter((objective) => canDeployAt(game, player, objective.x, objective.y));
    if (spots.length || !unit) return spots;
    const ocean = [];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (canDeployAt(game, player, x, y, unit)) ocean.push({ x, y });
    return ocean;
  }

  // 1 mana while either home objective has no opposing Mythos standing on it, plus 1 for controlling the center.
  // A player with no Mythos on the board gains nothing.
  function manaGain(game, player) {
    const inPlay = game.units.some((unit) => unit.player === player && unit.alive && unit.location);
    if (!inPlay) return 0;
    const homeOpen = game.objectives.some((objective) => objective.home === player && unitAt(game, objective.x, objective.y)?.player !== (player === 1 ? 2 : 1));
    const center = game.objectives.some((objective) => objective.home === 0 && objective.owner === player);
    return (homeOpen ? 1 : 0) + (center ? 1 : 0);
  }

  // Called when a player's turn begins. Returns the winner, if any.
  function startTurn(game, player) {
    updateControl(game);
    game.mana[player - 1] += manaGain(game, player);
    return game.mana[player - 1] >= WIN_MANA ? player : null;
  }

  // Only the center objective can be attacked, and not while a Mythos stands on it; it can be attacked from range 1, or range 2 with a ranged die.
  function attackableObjectives(game, unit) {
    if (!unit.location || !combat.attackDice(unit, game).some((die) => ["melee", "ranged", "magic"].includes(die))) return [];
    return game.objectives.filter((objective) => {
      if (objective.home) return false;
      if (unitAt(game, objective.x, objective.y)) return false;
      const distance = hexDistance(unit, objective);
      return distance === 1 || (distance === 2 && combat.hasRangedAttack(unit, game));
    });
  }

  // Damage to an objective adds a permanent point for the attacker.
  function attack(game, MythosCombat, unit, objective, random = Math.random) {
    const range = hexDistance(unit, objective);
    const result = MythosCombat.resolve(unit, { defenseDice: objective.owner && MythosCombat.commandersTactics?.(game, objective.owner) ? 10 : DEFENSE_DICE, dice: [] }, range, random, game);
    const hit = result.damageToDefender > 0;
    if (hit) objective.bonus[unit.player - 1] += 1;
    updateControl(game);
    return { ...result, range, hit };
  }

  function duelResult(unit, objective, result, outcome) {
    return {
      objective: true, attackerPosition: { x: unit.x, y: unit.y }, defenderPosition: { x: objective.x, y: objective.y },
      attackerRolls: result.attacker, defenderRolls: result.defender, damageToAttacker: 0, damageToDefender: result.damageToDefender,
      attackerHealth: unit.health, attackerMaxHealth: unit.maxHealth, defenderHealth: null, defenderMaxHealth: null,
      range: result.range, attackerName: unit.name, defenderName: "Objective", attackerPlayer: unit.player,
      defenderPlayer: unit.player === 1 ? 2 : 1, attackerImage: unit.image, defenderImage: null, outcome,
    };
  }

  return { SIZE, WIN_MANA, DEFENSE_DICE, createObjectives, startMana, objectiveAt, unitAt, points, updateControl, controlled, manaGain, canDeployAt, deploySpots, startTurn, attackableObjectives, attack, duelResult };
})();

if (typeof module !== "undefined") module.exports = MythosObjectives;
