const MythosCombat = (() => {
  const DIE_SIDES = {
    melee: ["1", "1", "1", "2", "miss", "miss"],
    ranged: ["1", "2", "half", "half", "miss", "miss"],
    magic: ["1", "1", "1", "miss", "miss", "miss"],
    defense: ["block", "block", "block", "miss", "miss", "miss"],
  };
  const DIE_TYPES = ["melee", "ranged", "magic"];
  const passiveText = {
    "destructo disk": "fiascosmagicdicecanbeusedasiftheywererangedattacks",
    "dragon slayer": "thismythosdoesdoubledamagewhenattackingdragonmythos",
    "dragon strike": "whenattackingifthedefendingmythossdefensedicecountisthesameasyourattackdicecountignoretheredefenserolls",
    "frost magic": "whileinaglacialbiomethismythosmeleeattackdicebecomemagicattackdice",
    "stone cold": "whileinaglacialbiomethismythosdefenserollisad20",
    "territorial": "whenincontrolofanadjacentobjectivethismythosdealsdoubledamagewhileattackingbeastmythos",
    "improvised weapon": "whenanadjacentallymythosattackstheyaddthismythosattackdicetotheirownforthisturn",
    "sun bathe": "whenstartingyourturninadesertbiomeheal5hp",
    "dum down": "allymythosandthismythosmayrollblockmagicdicewithdefensedice",
    "enraged": "thismythoshas1meleeattackdiceforeachdamageithastaken",
    "herbal restoration": "whenthismythosturnstartsinawoodlandsbiomedrawacard",
    "king of beasts": "otherbeastmythoshave2attackdice",
    "thorns": "whenthismythosisattackedbymeleeattackdamageitdeals2attackdamagebacktotheattackingmythos",
    "ravage": "whenthismythosdefeatsanenemymythosheal50ofthismythostotalhp",
    "web shot": "afterattackinganenemymythostheyhavea35chancetobestuck",
    "monstrosity": "atthestartofthegamechangethismythossattackdicecountto12meleedicebutthismythoscannotmoveandattackonthesameturn",
    "desert king": "thismythoshas1meleeattackdicethisturnforeachotherdesertmythosinplay",
    "arid gleam": "whileinadesertbiomethismythosisimmunetomagicdamagealsocounterattackwhenanymagicdamageisdealttothismythos",
    "aura break": "allauraabiltieshavenoeffectexceptthisability",
  };
  const updatedPassiveText = {
    "stone cold": "whileinaglacialbiomethismythoshas3defensedice",
    "king of beasts": "allothermythoshave2meleeattackdice",
    "thorns": "ifdefenseblocksameleedieandallincomingdamageisblockeddeal2unblockabledamagetotheattacker",
    "ravage": "whenthismythosdefeatsanenemymythoshealittofullhp",
    "desert king": "whenthismythosisdeployeditgains1meleedieforeachotherdesertmythosonthefield",
    "arid gleam": "whileinadesertbiomereflectincomingmagicdamagetotheattacker",
  };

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
    const name = ability.name?.trim().toLowerCase();
    const text = ability.text?.replace(/[^a-z0-9]/gi, "").toLowerCase();
    const category = ability.cost?.trim().toLowerCase();
    return Boolean(passiveText[name] && (category === "passive" || (name === "desert king" && category === "3 mana"))
      && (text === passiveText[name] || (updatedPassiveText[name] && text === updatedPassiveText[name])));
  }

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
    if (!isAbilityImplemented(ability)) return ability.text;
    const name = ability.name?.trim().toLowerCase();
    if (name === "stone cold") return "While in a Glacial biome, this Mythos has +3 defense dice.";
    if (name === "king of beasts") return "All other Mythos have -2 melee attack dice.";
    if (name === "thorns") return "If defense blocks a melee die and all incoming damage is blocked, deal 2 unblockable damage to the attacker.";
    if (name === "ravage") return "When this Mythos defeats an enemy Mythos, heal it to full HP.";
    if (name === "desert king") return "When this Mythos is deployed, it gains +1 melee die for each other Desert Mythos on the field.";
    if (name === "arid gleam") return "While in a Desert biome, reflect incoming magic damage to the attacker.";
    return ability.text;
  }

  function onGlacial(unit, game) {
    return Boolean(unit.location && game?.map?.biomes?.[unit.y]?.[unit.x] === "Glacial");
  }

  function baseAttackDice(unit, game) {
    const dice = hasAbility(unit, "monstrosity") ? Array(12).fill("melee") : [...unit.dice];
    if (hasAbility(unit, "enraged")) dice.push(...Array(unit.damageTaken || 0).fill("melee"));
    if (hasAbility(unit, "desert king")) dice.push(...Array(unit.desertKingBonus || 0).fill("melee"));
    let reduction = unit.location ? (game?.units || []).filter((other) =>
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
    if (unit.location) {
      for (const ally of game?.units || []) {
        if (ally.id === unit.id || ally.player !== unit.player || !ally.alive || !ally.location
          || hexDistance(unit, ally) !== 1 || !hasAbility(ally, "improvised weapon")) continue;
        dice.push(...applyBurned(ally, baseAttackDice(ally, game)));
      }
    }
    return applyBurned(unit, dice);
  }

  function defenseDice(unit, game) {
    if (unit.equipment?.cardId === "token:freezing") return 0;
    if (unit.equipment?.cardId === "token:decay" || unit.doomDefensePlayer) return 1;
    return unit.defenseDice + (unit.guardianBlessings?.length || 0) * 2
      + (onGlacial(unit, game) && hasAbility(unit, "stone cold") ? 3 : 0);
  }

  function hasRangedMagic(unit, game) {
    return baseAttackDice(unit, game).includes("magic") && hasAbility(unit, "destructo disk");
  }

  function hasRangedAttack(unit, game) {
    return attackDice(unit, game).includes("ranged") || hasRangedMagic(unit, game);
  }

  function ignoresDefense(attacker, defender, game) {
    return Number.isFinite(defender.health) && attackDice(attacker, game).length === defenseDice(defender, game)
      && hasAbility(attacker, "dragon strike");
  }

  function magicCanBeBlocked(defender, game) {
    return Boolean(defender.location && (game?.units || []).some((unit) =>
      unit.player === defender.player && unit.alive && unit.location && hasAbility(unit, "dum down")));
  }

  function reflectsMagic(unit, game) {
    return Boolean(unit.location && game?.map?.biomes?.[unit.y]?.[unit.x] === "Desert" && hasAbility(unit, "arid gleam"));
  }

  function rollSet(dice, range, random, magicAtRange = false) {
    return dice.map((type) => {
      const face = DIE_SIDES[type][Math.floor(random() * 6)];
      const outOfRange = range > 1 && (type === "melee" || (type === "magic" && !magicAtRange));
      return { type, face, canceled: face === "miss" || outOfRange, reason: outOfRange ? "range" : face === "miss" ? "miss" : null };
    });
  }

  function damage(attack, defense, targetDice, blockMagic) {
    const multiplier = (die) => (die.type === "ranged" && targetDice.includes("melee")) || (die.type === "melee" && targetDice.includes("magic")) ? 2 : 1;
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
      + Math.floor(rangedHalves / 2) * (targetDice.includes("melee") ? 2 : 1);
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
    let damageToDefender = damage(attacker, defenseIgnored ? [] : defender, baseAttackDice(defenderUnit, game), magicCanBeBlocked(defenderUnit, game));
    let reflectedMagic = reflectsMagic(defenderUnit, game)
      ? attacker.filter((die) => die.type === "magic" && !die.canceled).reduce((total, die) => total + Number(die.face), 0) : 0;
    damageToDefender -= reflectedMagic;
    if ((defenderUnit.tags || []).some((tag) => tag.toLowerCase() === "dragon")
      && hasAbility(attackerUnit, "dragon slayer")) {
      damageToDefender *= 2;
      reflectedMagic *= 2;
    }
    if (attackerUnit.location && hasAbility(attackerUnit, "territorial")
      && (defenderUnit.tags || []).some((tag) => tag.toLowerCase() === "beast")
      && (game?.objectives || []).some((objective) => objective.owner === attackerUnit.player && hexDistance(attackerUnit, objective) === 1)) {
      damageToDefender *= 2;
      reflectedMagic *= 2;
    }
    const shieldConsumed = damageToDefender > 0 && defenderUnit.equipment?.cardId === "wardens-shield";
    if (shieldConsumed) damageToDefender = 0;
    const thorns = damageToDefender === 0 && hasAbility(defenderUnit, "thorns")
      && attacker.some((die) => die.type === "melee" && die.reason === "block");
    const attackerShieldConsumed = reflectedMagic > 0 && attackerUnit.equipment?.cardId === "wardens-shield";
    if (attackerShieldConsumed) reflectedMagic = 0;
    return { attacker, defender, damageToAttacker: reflectedMagic + (thorns ? 2 : 0), damageToDefender, shieldConsumed, attackerShieldConsumed, reflectedMagic, thorns };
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

  function applyAfterAttack(attacker, defender, random = Math.random) {
    if (!defender.alive || attacker.player === defender.player || !hasAbility(attacker, "web shot") || random() >= 0.35) return false;
    defender.stuck = true;
    return true;
  }

  function afterDefeat(attacker, defender) {
    if (attacker.alive !== false && attacker.health > 0 && defender.alive === false
      && attacker.player !== defender.player && hasAbility(attacker, "ravage")) attacker.health = attacker.maxHealth;
  }

  function applyDamage(attacker, defender, result) {
    takeDamage(attacker, result.damageToAttacker);
    takeDamage(defender, result.damageToDefender);
    const attackerDefeated = attacker.health === 0;
    const defenderDefeated = defender.health === 0;
    if (defenderDefeated && !attackerDefeated && attacker.player !== defender.player && hasAbility(attacker, "ravage")) attacker.health = attacker.maxHealth;
    const outcome = attackerDefeated && defenderDefeated ? "Both Mythos are defeated." : attackerDefeated ? `${attacker.name} is defeated.` : defenderDefeated ? `${defender.name} is defeated.` : result.thorns ? `${defender.name}'s Thorns deals 2 damage to ${attacker.name}.` : result.attackerShieldConsumed ? `${attacker.name}'s Wardens Shield blocks reflected magic.` : result.reflectedMagic ? `${defender.name} takes ${result.damageToDefender} damage and reflects ${result.reflectedMagic} magic damage.` : result.shieldConsumed ? `${defender.name}'s Wardens Shield blocks the damage.` : `${defender.name} takes ${result.damageToDefender} damage.`;
    return { attackerDefeated, defenderDefeated, outcome };
  }

  return { DIE_SIDES, DIE_TYPES, randomStats, isAbilityImplemented, abilityText, hasAbility, isSilenced, auraSuppressed, hasRangedMagic, hasRangedAttack, baseAttackDice, attackDice, defenseDice, ignoresDefense, magicCanBeBlocked, reflectsMagic, resolve, hexDistance, onDeployment, startTurn, takeDamage, afterDefeat, applyAfterAttack, applyDamage };
})();

if (typeof module !== "undefined") module.exports = MythosCombat;