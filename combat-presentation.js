const CombatPresentation = (() => {
  function plan(duel) {
    const blocks = duel.defenderRolls
      .map((roll, index) => ({ roll, index }))
      .filter(({ roll }) => roll.face === "block");
    const usedBlocks = blocks.filter(({ roll }) => roll.reason === "blocked attack");
    let blockIndex = 0;
    const projectiles = duel.attackerRolls.map((roll) => {
      const kind = roll.reason === "range" ? "range" : roll.reason === "miss" ? "miss" : roll.reason === "block" ? "block" : "hit";
      const defenseIndex = kind === "block" ? usedBlocks[blockIndex++]?.index : undefined;
      return { roll, kind, defenseIndex };
    });
    const waves = [];
    projectiles.forEach((projectile, index) => {
      let wave = waves.find((item) => item.type === projectile.roll.type);
      if (!wave) {
        wave = { type: projectile.roll.type, dice: [] };
        waves.push(wave);
      }
      wave.dice.push({ ...projectile, index });
    });
    const outcome = duel.damageToDefender > 0
      ? (!duel.objective && duel.defenderHealth <= 0 ? "defeated" : "hit")
      : projectiles.some((item) => item.kind === "hit") ? "no-damage"
        : projectiles.some((item) => item.kind === "block") ? "blocked"
          : projectiles.length && projectiles.every((item) => item.kind === "range") ? "range" : "miss";
    return { projectiles, waves, unusedBlocks: blocks.filter(({ roll }) => roll.reason !== "blocked attack"), outcome };
  }

  function describe(duel, outcome) {
    if (outcome === "blocked") return `${duel.defenderName} blocked the attack.`;
    if (outcome === "miss") return `${duel.attackerName}'s attack missed ${duel.defenderName}.`;
    if (outcome === "range") return `${duel.attackerName}'s attack was out of range.`;
    if (outcome === "no-damage") return `${duel.defenderName} takes no damage.`;
    return duel.outcome;
  }

  return { plan, describe };
})();

if (typeof module !== "undefined") module.exports = CombatPresentation;
