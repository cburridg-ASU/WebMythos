const MythosCombat = (() => {
  const DIE_SIDES = {
    melee: ["1", "1", "1", "2", "miss", "miss"],
    ranged: ["1", "2", "half", "half", "miss", "miss"],
    magic: ["1", "1", "1", "miss", "miss", "miss"],
    defense: ["block", "block", "block", "miss", "miss", "miss"],
  };
  const DIE_TYPES = ["melee", "ranged", "magic"];
  // Abilities are recognized by name and the Passive type from the sheet; the effect text is for display.
  const passives = new Set(["destructo disk", "dragon slayer", "frost magic", "stone cold", "territorial", "dum down", "enraged",
    "forage", "king of beasts", "thorns", "ravage", "web shot", "monstrosity", "desert king", "arid gleam", "stone skin", "sun bathe", "aura break", "evocate", "triple strike", "commanders tactics", "under handed attack", "nemato shock", "snotosis",
    "crystilline shine", "loot box", "explosion", "nightmare", "rock and roll", "slippy fins", "full moon", "daylight", "overgrowth", "necromancy", "pick pocket", "beatdown",
    "atlantian prince", "covering spines", "sea dweller", "reaping", "grave robber", "crystalize mana", "brutal assault"]);

  function randomStats(random = Math.random) {
    const health = 2 + Math.floor(random() * 2);
    const count = 3 + Math.floor(random() * 4);
    const defenseDice = 2 + Math.floor(random() * 4);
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

  function isAbilityImplemented(ability) {
    const name = ability?.name?.trim().toLowerCase();
    // Pheonix Flame is only charged; it then works on its own when the Mythos would be defeated.
    if (name === "pheonix flame") return ability.cost?.trim().toLowerCase() === "charge";
    // Slab Claw is spent from the response window rather than the ability list.
    if (name === "slab claw") return ability.cost?.trim().toLowerCase() === "1 mana";
    return Boolean(passives.has(name) && ability.cost?.trim().toLowerCase() === "passive");
  }

  // The map calls the biome "Mountain" while the card text says "Mountains".
  function inBiome(unit, game, ...names) {
    const biome = unit?.location && game?.map?.biomes?.[unit.y]?.[unit.x];
    return Boolean(biome) && names.includes(biome === "Mountain" ? "Mountains" : biome);
  }

  // Crystilline Shine ignores attacks and abilities that come from further than one space away.
  function shielded(target, source, game) {
    return Boolean(source?.location && hasAbility(target, "crystilline shine") && inBiome(target, game, "Mountains", "Ocean") && hexDistance(source, target) > 1);
  }

  // Equip cards (not curse tokens or Polymorph) that this player has in play.
  function equipmentCount(game, player) {
    return (game?.units || []).filter((unit) => unit.alive && unit.location && unit.equipment?.owner === player && isEquipCard(unit.equipment)).length;
  }

  const isEquipCard = (equipment) => Boolean(equipment) && equipment.cardId !== "polymorph" && !equipment.cardId.startsWith("token:");

  function isSilenced(unit) {
    return unit.equipment?.cardId === "token:silenced";
  }

  function auraSuppressed(game, ability) {
    const name = ability?.name?.trim().toLowerCase() || "";
    return name.includes("aura") && name !== "aura break" && Boolean(game?.units?.some((unit) =>
      unit.alive && unit.location && !isSilenced(unit) && (unit.abilities || []).some((item) =>
        item.name?.trim().toLowerCase() === "aura break" && isAbilityImplemented(item))));
  }

  function hasAbility(unit, name, game) {
    return !isSilenced(unit) && (unit.abilities || []).some((ability) =>
      ability.name?.trim().toLowerCase() === name && isAbilityImplemented(ability) && !auraSuppressed(game, ability));
  }

  function abilityText(ability) {
    return ability.text;
  }

  function onGlacial(unit, game) {
    return Boolean(unit.location && game?.map?.biomes?.[unit.y]?.[unit.x] === "Glacial");
  }

  function adjacentObjectives(unit, game) {
    return unit.location && hasAbility(unit, "territorial") ? (game?.objectives || []).filter((objective) => hexDistance(unit, objective) === 1) : [];
  }

  function nearObjective(unit, game) {
    return adjacentObjectives(unit, game).length > 0;
  }

  function baseAttackDice(unit, game) {
    const dice = [...unit.dice];
    if (nearObjective(unit, game)) dice.push(...Array(3).fill("melee"));
    if (hasAbility(unit, "enraged")) dice.push(...Array(unit.damageTaken || 0).fill("melee"));
    if (unit.location && hasAbility(unit, "under handed attack")) dice.push(...Array((game?.units || []).filter((other) =>
      other.id !== unit.id && other.alive && other.location && (/membran?e/i.test(other.name || "") || (other.tags || []).some((tag) => /membran?e/i.test(tag)))).length).fill("melee"));
    if (hasAbility(unit, "desert king")) dice.push(...Array(unit.desertKingBonus || 0).fill("melee"));
    if (unit.location && hasAbility(unit, "atlantian prince")) dice.push(...Array(equipmentCount(game, unit.player)).fill("melee"));
    if (unit.bonusDice?.length) dice.push(...unit.bonusDice);
    let reduction = unit.location && (unit.tags || []).some((tag) => tag.toLowerCase() === "beast") ? (game?.units || []).filter((other) =>
      other.id !== unit.id && other.alive && other.location && hasAbility(other, "king of beasts")).length * 2 : 0;
    for (let index = dice.length - 1; index >= 0 && reduction > 0; index--) {
      if (dice[index] === "melee") {
        dice.splice(index, 1);
        reduction--;
      }
    }
    return onGlacial(unit, game) && hasAbility(unit, "frost magic")
      ? dice.map((die) => die === "melee" ? "magic" : die) : dice;
  }

  function applyBurned(unit, dice) {
    if (unit.equipment?.cardId !== "token:burned") return dice;
    const remaining = [...dice];
    for (let count = Math.floor(dice.length / 2); count > 0; count--) {
      const type = DIE_TYPES.reduce((best, candidate) =>
        remaining.filter((die) => die === candidate).length > remaining.filter((die) => die === best).length ? candidate : best);
      remaining.splice(remaining.indexOf(type), 1);
    }
    return remaining;
  }

  function attackDice(unit, game) {
    const dice = [...baseAttackDice(unit, game)];
    if (unit.equipment?.cardId === "hunters-bow") dice.push("ranged", "ranged");
    if (unit.borrowedDice?.length) dice.push(...unit.borrowedDice);
    return applyBurned(unit, dice);
  }

  // Commanders Tactics: a commander standing in Woodlands raises its allies' (and the controlled objectives') defense to 10.
  function commandersTactics(game, player) {
    return (game?.units || []).some((other) => other.player === player && other.alive && other.location && game.map?.biomes?.[other.y]?.[other.x] === "Woodlands"
      && hasAbility(other, "commanders tactics", game));
  }

  function defenseDice(unit, game) {
    const dice = baseDefenseDice(unit, game);
    return unit.player && commandersTactics(game, unit.player) ? Math.max(dice, 10) : dice;
  }

  function baseDefenseDice(unit, game) {
    if (unit.equipment?.cardId === "token:freezing") return 0;
    if (unit.doomDefensePlayer) return 1;
    return unit.defenseDice + (unit.guardianBlessings?.length || 0) * 2
      + (unit.location && hasAbility(unit, "atlantian prince") ? equipmentCount(game, unit.player) : 0)
      + (onGlacial(unit, game) && hasAbility(unit, "stone cold") ? 3 : 0)
      + (adjacentObjectives(unit, game).some((objective) => game.map?.biomes?.[objective.y]?.[objective.x] === "Woodlands") ? 3 : 0);
  }

  function hasRangedMagic(unit, game) {
    return baseAttackDice(unit, game).includes("magic") && hasAbility(unit, "destructo disk");
  }

  function hasRangedAttack(unit, game) {
    return attackDice(unit, game).includes("ranged") || hasRangedMagic(unit, game);
  }

  function ignoresDefense(attacker, defender, game) {
    return false;
  }

  function magicCanBeBlocked(defender, game) {
    return Boolean(defender.location && (game?.units || []).some((unit) =>
      unit.player === defender.player && unit.alive && unit.location && hasAbility(unit, "dum down")));
  }

  function reflectsMagic(unit, game) {
    return Boolean(unit.location && hasAbility(unit, "arid gleam"));
  }

  function rollSet(dice, range, random, magicAtRange = false) {
    return dice.map((type) => {
      const face = DIE_SIDES[type][Math.floor(random() * 6)];
      const outOfRange = range > 1 && (type === "melee" || (type === "magic" && !magicAtRange));
      return { type, face, canceled: face === "miss" || outOfRange, reason: outOfRange ? "range" : face === "miss" ? "miss" : null };
    });
  }

  function damage(attack, defense, targetDice, blockMagic, skybound = false) {
    // Skylands Mythos take double damage from ranged dice.
    const multiplier = (die) => ((die.type === "ranged" && targetDice.includes("melee")) || (die.type === "melee" && targetDice.includes("magic")) ? 2 : 1) * (skybound && die.type === "ranged" ? 2 : 1);
    const value = (die) => (die.face === "half" ? 0.5 : Number(die.face)) * multiplier(die);
    const blockable = attack.filter((die) => !die.canceled && (die.type !== "magic" || blockMagic))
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
      + Math.floor(rangedHalves / 2) * (targetDice.includes("melee") ? 2 : 1) * (skybound ? 2 : 1);
  }

  function resolve(attackerUnit, defenderUnit, range, random = Math.random, game = null) {
    const dice = attackDice(attackerUnit, game);
    const attacker = rollSet(dice, range, random, hasRangedMagic(attackerUnit, game));
    const defender = rollSet(Array(defenseDice(defenderUnit, game)).fill("defense"), range, random);
    const defenseIgnored = ignoresDefense(attackerUnit, defenderUnit, game);
    if (defenseIgnored) {
      for (const die of defender) {
        die.canceled = true;
        die.reason = "ignored";
      }
    }
    let damageToDefender = damage(attacker, defenseIgnored ? [] : defender, baseAttackDice(defenderUnit, game), magicCanBeBlocked(defenderUnit, game), /\bsky/i.test(`${defenderUnit.biome || ""} ${(defenderUnit.tags || []).join(" ")}`));
    let reflectedMagic = reflectsMagic(defenderUnit, game)
      ? attacker.filter((die) => die.type === "magic" && !die.canceled).reduce((total, die) => total + Number(die.face), 0) : 0;
    damageToDefender -= reflectedMagic;
    if ((defenderUnit.tags || []).some((tag) => tag.toLowerCase() === "dragon")
      && hasAbility(attackerUnit, "dragon slayer")) {
      damageToDefender *= 2;
      reflectedMagic *= 2;
    }
    if (hasAbility(attackerUnit, "brutal assault") && defenderUnit.health < defenderUnit.maxHealth) damageToDefender *= 2;
    if (damageToDefender > 0 && hasAbility(defenderUnit, "stone skin") && inBiome(defenderUnit, game, "Mountains")
      && attacker.some((die) => die.type === "melee" && !die.canceled)) damageToDefender = Math.max(0, damageToDefender - 2);
    if (range > 1 && shielded(defenderUnit, attackerUnit, game)) damageToDefender = 0;
    const evaded = damageToDefender > 0 && Boolean(defenderUnit.evasion);
    if (evaded) damageToDefender = 0;
    const shieldConsumed = damageToDefender > 0 && defenderUnit.equipment?.cardId === "wardens-shield";
    if (shieldConsumed) damageToDefender = 0;
    const thorns = hasAbility(defenderUnit, "thorns")
      && attacker.some((die) => die.type === "melee" && die.reason === "block");
    const attackerShieldConsumed = reflectedMagic > 0 && attackerUnit.equipment?.cardId === "wardens-shield";
    if (attackerShieldConsumed) reflectedMagic = 0;
    const spines = hasAbility(defenderUnit, "covering spines")
      && attacker.some((die) => die.type === "melee" && die.reason === "block");
    return { attacker, defender, damageToAttacker: reflectedMagic + (thorns ? 2 : 0) + (spines ? 2 : 0), damageToDefender, shieldConsumed, attackerShieldConsumed, reflectedMagic, thorns, spines, evaded };
  }

  function hexDistance(first, second) {
    const firstColumn = first.x - (first.y - (first.y & 1)) / 2;
    const secondColumn = second.x - (second.y - (second.y & 1)) / 2;
    const columnDifference = firstColumn - secondColumn;
    const rowDifference = first.y - second.y;
    return (Math.abs(columnDifference) + Math.abs(rowDifference) + Math.abs(columnDifference + rowDifference)) / 2;
  }

  function startTurn(game, player) {
    const healed = [];
    for (const unit of game.units) {
      if (unit.player === player) unit.evasion = false;
      if (unit.player === player) unit.startedInDesert = inBiome(unit, game, "Desert");
      if (unit.player === player) unit.startedInMountains = inBiome(unit, game, "Mountains");
      if (unit.player !== player || !unit.alive || !unit.location || unit.health >= unit.maxHealth
        || game.map.biomes[unit.y][unit.x] !== "Desert" || !hasAbility(unit, "sun bathe")) continue;
      unit.health = Math.min(unit.maxHealth, unit.health + 5);
      healed.push(unit.name);
    }
    return healed;
  }

  function onDeployment(game, unit) {
    if (!hasAbility(unit, "desert king")) return;
    unit.desertKingBonus = game.units.filter((other) => other.id !== unit.id && other.alive && other.location
      && (other.biome || "").toLowerCase().includes("desert")).length;
  }

  function takeDamage(unit, amount) {
    const dealt = Math.min(unit.health, amount);
    unit.health -= dealt;
    if (dealt > 0) unit.damageTaken = (unit.damageTaken || 0) + dealt;
  }

  function applyAfterAttack(attacker, defender, damageDealt = false) {
    if (!damageDealt || !defender.alive || attacker.player === defender.player || !hasAbility(attacker, "web shot")) return false;
    defender.stuck = true;
    return true;
  }

  // Ravage: the victor's HP is set to 3 (never lowered) and its owner takes another turn.
  function ravage(attacker) {
    attacker.health = Math.min(attacker.maxHealth, Math.max(attacker.health, 3));
    attacker.extraTurn = true;
  }

  function afterDefeat(attacker, defender) {
    if (attacker.alive !== false && attacker.health > 0 && defender.alive === false
      && attacker.player !== defender.player && hasAbility(attacker, "ravage")) ravage(attacker);
  }

  // Monstrosity: no moving and attacking on the same turn unless the turn began in a Desert.
  function monstrosityLocked(unit) {
    return hasAbility(unit, "monstrosity") && !unit.startedInDesert;
  }

  function applyDamage(attacker, defender, result) {
    takeDamage(attacker, result.damageToAttacker);
    takeDamage(defender, result.damageToDefender);
    if (result.evaded) defender.evasion = false;
    const attackerDefeated = attacker.health === 0;
    const defenderDefeated = defender.health === 0;
    if (defenderDefeated && !attackerDefeated && attacker.player !== defender.player && hasAbility(attacker, "ravage")) ravage(attacker);
    const outcome = attackerDefeated && defenderDefeated ? "Both Mythos are defeated." : attackerDefeated ? `${attacker.name} is defeated.` : defenderDefeated ? `${defender.name} is defeated.` : result.evaded ? `${defender.name} evades the attack.` : result.thorns ? `${defender.name}'s Thorns deals 2 damage to ${attacker.name}.` : result.spines ? `${defender.name}'s Covering Spines deals 2 damage to ${attacker.name}.` : result.attackerShieldConsumed ? `${attacker.name}'s Wardens Shield blocks reflected magic.` : result.reflectedMagic ? `${defender.name} takes ${result.damageToDefender} damage and reflects ${result.reflectedMagic} magic damage.` : result.shieldConsumed ? `${defender.name}'s Wardens Shield blocks the damage.` : `${defender.name} takes ${result.damageToDefender} damage.`;
    return { attackerDefeated, defenderDefeated, outcome };
  }

  return { inBiome, shielded, equipmentCount, isEquipCard, commandersTactics, DIE_SIDES, DIE_TYPES, randomStats, isAbilityImplemented, abilityText, hasAbility, isSilenced, auraSuppressed, hasRangedMagic, hasRangedAttack, baseAttackDice, attackDice, defenseDice, ignoresDefense, magicCanBeBlocked, reflectsMagic, resolve, hexDistance, onDeployment, startTurn, takeDamage, afterDefeat, monstrosityLocked, applyAfterAttack, applyDamage };
})();

if (typeof module !== "undefined") module.exports = MythosCombat;