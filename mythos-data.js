const MythosData = (() => {
  const defaults = { health: 2, move: 2, defenseDice: 2, dice: ["melee", "melee", "melee"] };
  const entries = [
    [1, "Dum Roc"], [2, "Hyemire"], [3, "Tatsu"], [4, "Stagger"], [5, "Leawi"],
    [8, "Crystoderm"], [11, "Runactanid"], [17, "Sherm"], [18, "Devouworm"], [19, "Barbearian"],
    [27, "Foliodile"], [28, "Ramberg"], [32, "Suraxu"], [33, "Armordillo"], [35, "Boanoko"],
    [37, "Geckodon"], [38, "Shiverine"], [44, "Turborus"], [45, "Iglortoise"], [47, "Topaz"],
    [50, "Spine"], [51, "Denferno"], [54, "Polyp"], [55, "Static Imp"], [56, "Necross"],
    [63, "Layer 118"], [71, "Fiasco"], [72, "Yaga"], [74, "Slab"], [75, "King Krill"],
    [85, "Saber Stegosaur"], [86, "Baroosa"], [88, "Sirius"], [89, "Mantark"], [94, "Graviter"],
    [96, "Dragoon Magi"], [97, "Elcian"], [100, "Hydrake"], [103, "Kash"], [107, "Akontista"],
  ];
  const catalog = entries.map(([id, name, baseStats = {}]) => ({
    id: String(id), name, image: `assets/monsters/Used/${id}${name}_Idle.png`,
    baseStats: { ...defaults, ...baseStats },
  }));
  const types = ["melee", "ranged", "magic"];
  const teamSize = 6;
  const limits = { attack: [2, 8], defense: [2, 8], health: [2, 5], move: [1, 3] };

  function validDraft(team) {
    return Array.isArray(team) && team.length <= teamSize && team.every((member) =>
      member && typeof member === "object" && catalog.some((item) => item.id === member.mythosId)
      && Array.isArray(member.dice) && member.dice.length >= limits.attack[0] && member.dice.length <= limits.attack[1] && member.dice.every((type) => types.includes(type))
      && Number.isInteger(member.defenseDice) && member.defenseDice >= limits.defense[0] && member.defenseDice <= limits.defense[1]
      && Number.isInteger(member.health) && member.health >= limits.health[0] && member.health <= limits.health[1]
      && Number.isInteger(member.move) && member.move >= limits.move[0] && member.move <= limits.move[1]
      && typeof member.ability === "string" && member.ability.length <= 80
    );
  }

  function validTeam(team) {
    return validDraft(team) && team.length === teamSize;
  }

  function makeUnit(member, player, index) {
    const mythos = catalog.find((item) => item.id === member.mythosId);
    return {
      name: mythos.name, image: mythos.image, mythosId: mythos.id,
      player, id: `mythos-${player}-${index}`, move: member.move,
      health: member.health, maxHealth: member.health, dice: [...member.dice],
      defenseDice: member.defenseDice, ability: member.ability,
      bobDuration: 2.4 + Math.random() * 2, bobDelay: -Math.random() * 4,
      alive: true, x: null, y: null, location: null,
    };
  }

  return { catalog, types, teamSize, limits, validDraft, validTeam, makeUnit };
})();

if (typeof module !== "undefined") module.exports = MythosData;
