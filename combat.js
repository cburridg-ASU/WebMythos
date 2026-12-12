const MythosCombat = (() => {
  const DIE_SIDES = {
    melee: ["1", "1", "1", "2", "miss", "miss"],
    ranged: ["1", "2", "half", "half", "miss", "miss"],
    magic: ["1", "1", "1", "miss", "miss", "miss"],
    defense: ["block", "block", "block", "miss", "miss", "miss"],
  };
  const DIE_TYPES = ["melee", "ranged", "magic"];

  function randomStats(random = Math.random) {
    const health = 2 + Math.floor(random() * 2);
    const count = 3 + Math.floor(random() * 6);
    const defenseDice = 2 + Math.floor(random() * 6);
    const primary = DIE_TYPES[Math.floor(random() * DIE_TYPES.length)];
    const dice = Array(count).fill(primary);
    if (random() < 0.05) {
      const otherTypes = DIE_TYPES.filter((type) => type !== primary);
      const secondary = otherTypes[Math.floor(random() * otherTypes.length)];
      const secondaryCount = 1 + Math.floor(random() * Math.floor((count - 1) / 2));
      dice.fill(secondary, count - secondaryCount);
    }
    return { health, maxHealth: health, dice, defenseDice };
  }

  function rollSet(dice, range, random) {
    return dice.map((type) => {
      const face = DIE_SIDES[type][Math.floor(random() * 6)];
      const outOfRange = (type === "melee" || type === "magic") && range > 1;
      return { type, face, canceled: face === "miss" || outOfRange, reason: outOfRange ? "range" : face === "miss" ? "miss" : null };
    });
  }

  function damage(attack, defense, targetDice) {
    const multiplier = (die) => (die.type === "ranged" && targetDice.includes("melee")) || (die.type === "melee" && targetDice.includes("magic")) ? 2 : 1;
    const value = (die) => (die.face === "half" ? 0.5 : Number(die.face)) * multiplier(die);
    const blockable = attack.filter((die) => !die.canceled && die.type !== "magic")
      .sort((a, b) => value(b) - value(a));
    for (const block of defense.filter((die) => die.face === "block")) {
      const target = blockable.shift();
      if (!target) break;
      target.canceled = true;
      target.reason = "block";
      block.reason = "blocked attack";
    }
    const hits = attack.filter((die) => !die.canceled);
    const rangedHalves = hits.filter((die) => die.type === "ranged" && die.face === "half").length;
    return hits.filter((die) => die.face !== "half").reduce((total, die) => total + value(die), 0)
      + Math.floor(rangedHalves / 2) * (targetDice.includes("melee") ? 2 : 1);
  }

  function resolve(attackerUnit, defenderUnit, range, random = Math.random) {
    const attacker = rollSet(attackerUnit.dice, range, random);
    const defender = rollSet(Array(defenderUnit.defenseDice).fill("defense"), range, random);
    const damageToDefender = damage(attacker, defender, defenderUnit.dice);
    return { attacker, defender, damageToAttacker: 0, damageToDefender };
  }

  function hexDistance(first, second) {
    const firstColumn = first.x - (first.y - (first.y & 1)) / 2;
    const secondColumn = second.x - (second.y - (second.y & 1)) / 2;
    const columnDifference = firstColumn - secondColumn;
    const rowDifference = first.y - second.y;
    return (Math.abs(columnDifference) + Math.abs(rowDifference) + Math.abs(columnDifference + rowDifference)) / 2;
  }

  function applyDamage(attacker, defender, result) {
    attacker.health = Math.max(0, attacker.health - result.damageToAttacker);
    defender.health = Math.max(0, defender.health - result.damageToDefender);
    const attackerDefeated = attacker.health === 0;
    const defenderDefeated = defender.health === 0;
    const outcome = attackerDefeated && defenderDefeated ? "Both Mythos are defeated." : attackerDefeated ? `${attacker.name} is defeated.` : defenderDefeated ? `${defender.name} is defeated.` : `${defender.name} takes ${result.damageToDefender} damage.`;
    return { attackerDefeated, defenderDefeated, outcome };
  }

  return { DIE_SIDES, DIE_TYPES, randomStats, resolve, hexDistance, applyDamage };
})();

if (typeof module !== "undefined") module.exports = MythosCombat;