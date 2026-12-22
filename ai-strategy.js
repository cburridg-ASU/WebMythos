const MythosAI = (() => {
  const objectives = typeof module !== "undefined" ? require("./objectives") : MythosObjectives;
  const combat = typeof module !== "undefined" ? require("./combat") : MythosCombat;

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

  return { attackPower, attackRange, manaRace, centerPriority, bestTarget, bestHomeAttack, bestHomeDeployment, centerAction };
})();

if (typeof module !== "undefined") module.exports = MythosAI;
