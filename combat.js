const MythosCombat = (() => {
  const DIE_SIDES = {
    melee: ["melee", "melee", "melee", "melee", "defense", "miss"],
    ranged: ["ranged", "ranged", "ranged", "defense", "miss", "miss"],
    magic: ["magic", "magic", "magic", "miss", "miss", "miss"],
    defense: ["defense", "defense", "defense", "miss", "miss", "miss"],
  };
  const DIE_TYPES = Object.keys(DIE_SIDES);
  const CANCELLATIONS = [
    ["magic", "defense"],
    ["magic", "ranged"],
    ["ranged", "melee"],
    ["melee", "magic"],
    ["defense", "melee"],
    ["defense", "ranged"],
  ];

  function randomStats(random = Math.random) {
    const health = 2 + Math.floor(random() * 4);
    const count = 2 + Math.floor(random() * 5);
    const dice = [DIE_TYPES[Math.floor(random() * 3)]];
    while (dice.length < count) dice.push(DIE_TYPES[Math.floor(random() * DIE_TYPES.length)]);
    return { health, maxHealth: health, dice };
  }

  function rollSet(dice, range, extraDefense, random) {
    const set = extraDefense ? [...dice, "defense"] : [...dice];
    return set.map((type, index) => {
      const face = DIE_SIDES[type][Math.floor(random() * 6)];
      const outOfRange = (type === "melee" || type === "magic") && range > 1;
      return { type, face, bonus: extraDefense && index === set.length - 1, canceled: face === "miss" || outOfRange, reason: face === "miss" ? "miss" : outOfRange ? "range" : null };
    });
  }

  function cancelPair(first, second, stronger, weaker) {
    while (true) {
      const counter = first.find((die) => !die.canceled && die.face === stronger);
      const target = second.find((die) => !die.canceled && die.face === weaker);
      if (!counter || !target) return;
      counter.canceled = true;
      target.canceled = true;
      counter.reason = target.face;
      target.reason = counter.face;
    }
  }

  function resolve(attackerDice, defenderDice, range, random = Math.random) {
    const attacker = rollSet(attackerDice, range, false, random);
    const defender = rollSet(defenderDice, range, true, random);
    for (const [stronger, weaker] of CANCELLATIONS) {
      cancelPair(attacker, defender, stronger, weaker);
      cancelPair(defender, attacker, stronger, weaker);
    }
    const hits = (rolls) => rolls.filter((die) => !die.canceled && die.face !== "defense").length;
    return { attacker, defender, damageToAttacker: hits(defender), damageToDefender: hits(attacker) };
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
    const outcome = attackerDefeated && defenderDefeated ? "Both Mythos are defeated." : attackerDefeated ? `${attacker.name} is defeated.` : defenderDefeated ? `${defender.name} is defeated.` : `${attacker.name} takes ${result.damageToAttacker} damage; ${defender.name} takes ${result.damageToDefender}.`;
    return { attackerDefeated, defenderDefeated, outcome };
  }

  return { DIE_SIDES, DIE_TYPES, CANCELLATIONS, randomStats, resolve, hexDistance, applyDamage };
})();

if (typeof module !== "undefined") module.exports = MythosCombat;