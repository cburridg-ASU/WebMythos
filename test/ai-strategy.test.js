const test = require("node:test");
const assert = require("node:assert/strict");
const AI = require("../ai-strategy");
const objectives = require("../objectives");
const BasicCards = require("../basic-cards");
const MythosData = require("../mythos-data");
const UnifiedCards = require("../unified-cards");
const MapLayout = require("../map-layout");
const { createGame } = require("../server");

MythosData.catalog.push(...require("./fixtures/roster")());
test.before(require("./fixtures/basic-catalog"));

function unit(id, player, x, y, dice = ["melee", "melee", "melee"]) {
  return { id, player, x, y, location: `${x},${y}`, alive: true, move: 2, health: 3, defenseDice: 2, dice };
}

function game(units, owner = 1, mana = [20, 10]) {
  return {
    units, mana,
    positions: { goals: { 1: { x: 6, y: 3 }, 2: { x: 0, y: 3 } } },
    objectives: [
      { x: 0, y: 1, home: 1, owner: 1, bonus: [0, 0] },
      { x: 0, y: 5, home: 1, owner: 1, bonus: [0, 0] },
      { x: 6, y: 1, home: 2, owner: 2, bonus: [0, 0] },
      { x: 6, y: 5, home: 2, owner: 2, bonus: [0, 0] },
      { x: 3, y: 3, home: 0, owner, bonus: [0, 0] },
    ],
  };
}

function options(entries) {
  return (selected) => new Map((entries[selected.id] || []).map((option, index) => [index, option]));
}

test("the AI contests the center during a losing mana race while keeping its goal defender", () => {
  const enemy = unit("center", 1, 3, 3);
  const rusher = unit("rusher", 1, 6, 2);
  const defender = unit("defender", 2, 6, 3);
  const mover = unit("mover", 2, 5, 3);
  const state = game([enemy, rusher, defender, mover]);
  const reachable = options({ defender: [{ x: 4, y: 3 }], mover: [{ x: 4, y: 3 }, { x: 6, y: 2, occupant: rusher, approach: { x: 5, y: 3 } }] });
  const action = AI.centerAction(state, { style: "defensive" }, [defender, mover], [], [], defender, reachable, options({}));
  assert.equal(AI.manaRace(state).threatened, true);
  assert.equal(action.type, "move");
  assert.equal(action.unit, mover);
  assert.deepEqual([action.x, action.y], [4, 3]);
  mover.x = action.x;
  mover.y = action.y;
  objectives.updateControl(state);
  assert.equal(state.objectives.find((objective) => !objective.home).owner, 1, "a tie does not retake the center");
});

test("a threatened goal defender stays put when it is the only unit available", () => {
  const defender = unit("defender", 2, 6, 3);
  const state = game([unit("center", 1, 3, 3), unit("rusher", 1, 6, 2), defender]);
  const action = AI.centerAction(state, { style: "mana" }, [defender], [], [], defender, options({ defender: [{ x: 4, y: 3 }] }), options({}));
  assert.equal(action, null);
});

test("a mana-focused AI takes an unclaimed center even before a mana deficit", () => {
  const mover = unit("mover", 2, 5, 3);
  const state = game([unit("enemy", 1, 0, 1), mover], 0, [0, 1]);
  const action = AI.centerAction(state, { style: "mana" }, [mover], [], [], null, options({ mover: [{ x: 4, y: 3 }] }), options({}));
  assert.equal(action.type, "move");
  assert.deepEqual([action.x, action.y], [4, 3]);
  assert.equal(AI.centerPriority(state, { style: "defensive" }), false);
});

test("the AI moves before attacking the center when a permanent point can reverse control", () => {
  const enemy = unit("enemy", 1, 2, 3);
  enemy.health = 1;
  const attacker = unit("attacker", 2, 4, 3, ["ranged", "ranged", "ranged"]);
  const state = game([enemy, attacker]);
  const objective = { x: 3, y: 3, objective: true };
  const rival = { x: 2, y: 3, occupant: enemy, ranged: true };
  const targets = new Map([["enemy", rival], ["center", objective]]);
  const action = AI.centerAction(state, { style: "defensive" }, [attacker], [], [], null, options({ attacker: [{ x: 4, y: 2 }] }), () => targets);
  assert.equal(action.type, "move");
  assert.deepEqual([action.x, action.y], [4, 2]);
  assert.equal(AI.bestTarget(state, attacker, targets, { style: "defensive" }), objective);
});

test("home threats are attacked by the strongest available unit without moving the blocker", () => {
  const enemy = unit("enemy", 1, 6, 2);
  enemy.defenseDice = 0;
  const blocker = unit("blocker", 2, 6, 3);
  const striker = unit("striker", 2, 5, 2, ["magic", "magic", "magic", "magic", "magic", "magic"]);
  const state = game([enemy, blocker, striker]);
  const target = { x: 6, y: 2, occupant: enemy, approach: { x: 5, y: 2 } };
  const result = AI.bestHomeAttack(state, [blocker, striker], blocker, options({ striker: [target] }), options({ blocker: [{ ...target, approach: { x: 6, y: 3 } }] }));
  assert.equal(result.unit, striker);
  assert.equal(result.target.occupant, enemy);
});

test("an unguarded goal can be defended by deploying a unit able to attack its immediate threat", () => {
  const enemy = unit("rusher", 1, 6, 2);
  const bench = unit("bench", 2, null, null, ["magic", "magic", "magic"]);
  bench.location = null;
  const state = game([enemy, bench]);
  const action = AI.bestHomeDeployment(state, [bench], [{ x: 6, y: 1 }, { x: 6, y: 5 }]);
  assert.equal(action.unit, bench);
  assert.deepEqual([action.x, action.y], [6, 1]);
});

test("the mana race ignores players who cannot earn mana", () => {
  const state = game([unit("ai", 2, 6, 3)], 1);
  assert.equal(AI.manaRace(state).threatened, false);
});

test("the player wins an equally timed mana race because their next turn comes first", () => {
  const state = game([unit("enemy", 1, 3, 3), unit("ai", 2, 6, 3)], 1, [26, 28]);
  assert.deepEqual([AI.manaRace(state).playerTurns, AI.manaRace(state).aiTurns], [2, 2]);
  assert.equal(AI.manaRace(state).threatened, true);
  state.mana[1] = 29;
  assert.equal(AI.manaRace(state).threatened, false);
});

test("permanent enemy points do not prevent advancing toward the center", () => {
  const mover = unit("mover", 2, 6, 1);
  const state = game([unit("enemy", 1, 3, 3), mover]);
  state.objectives.find((objective) => !objective.home).bonus[0] = 3;
  const action = AI.centerAction(state, { style: "defensive" }, [mover], [], [], null, options({ mover: [{ x: 5, y: 2 }] }), options({}));
  assert.equal(action.type, "move");
  assert.deepEqual([action.x, action.y], [5, 2]);
});

test("center planning handles no legal moves or reinforcements", () => {
  const defender = unit("defender", 2, 6, 3);
  const state = game([unit("enemy", 1, 3, 3), defender]);
  assert.equal(AI.centerAction(state, { style: "mana" }, [defender], [], [], defender, options({}), options({})), null);
});

function cardGame() {
  const deck = UnifiedCards.fill([], () => 0.5);
  const state = createGame("v2-1234abcd", [deck, deck]);
  state.positions = MapLayout.positions(state.seed);
  state.currentPlayer = 2;
  state.mana = [10, 10];
  return state;
}

function place(state, player, x, y) {
  const selected = state.units.find((item) => item.player === player);
  Object.assign(selected, { x, y, location: `${x},${y}`, health: selected.maxHealth });
  state.board[y][x] = selected.id;
  return selected;
}

test("AI chooses legal beneficial cards, avoids friendly targets, and stops reusing recovered cards", () => {
  const state = cardGame();
  const ally = place(state, 2, 2, 3);
  const enemy = place(state, 1, 3, 3);
  ally.health = Math.max(1, ally.maxHealth - 1);
  state.basicCards[1].hand = ["healing-potion", "cursed-trinket"];
  const heal = AI.cardAction(state, 2);
  assert.equal(heal.targetId, ally.id);
  assert.equal(BasicCards.play(state, 2, heal.index, heal.targetId), true);
  assert.equal(ally.health, ally.maxHealth);
  const curse = AI.cardAction(state, 2, new Set(["healing-potion"]));
  assert.equal(curse.targetId, enemy.id);
  assert.equal(BasicCards.play(state, 2, curse.index, curse.targetId), true);
  state.basicCards[1].hand = ["blacksmith-tools"];
  state.basicCards[1].discard = ["healing-potion"];
  assert.equal(AI.cardAction(state, 2, new Set(["healing-potion"])), null);
});

test("AI counters opposing spells and makes legal private inventory and summon choices", () => {
  const state = cardGame();
  state.basicCards[0].hand = ["inventory"];
  state.basicCards[1].hand = ["counter-spell"];
  assert.equal(BasicCards.play(state, 1, 0), true);
  const counter = AI.cardAction(state, 2);
  assert.equal(counter.targetId, state.reaction.stack[0].id);
  assert.equal(BasicCards.play(state, 2, counter.index, counter.targetId), true);
  assert.equal(AI.cardAction(state, 2), null);

  state.reaction = null;
  state.basicCards[1].hand = ["inventory"];
  state.basicCards[1].deck = ["mana-potion", "healing-potion"];
  assert.equal(BasicCards.play(state, 2, 0), true);
  BasicCards.passReaction(state, 1);
  BasicCards.passReaction(state, 2);
  assert.equal(BasicCards.chooseSpell(state, 2, AI.spellChoice(state, 2)), true);
  assert.equal(state.reaction, null);

  const summoned = state.units.find((item) => item.player === 2);
  state.basicCards[1].hand = ["rune-summon"];
  state.basicCards[1].deck = [UnifiedCards.unitRef(summoned.id)];
  assert.equal(BasicCards.play(state, 2, 0), true);
  BasicCards.passReaction(state, 1);
  BasicCards.passReaction(state, 2);
  assert.equal(BasicCards.chooseSpell(state, 2, AI.spellChoice(state, 2)), true);
  assert.equal(BasicCards.chooseSpell(state, 2, AI.spellChoice(state, 2)), true);
  assert.ok(summoned.location);
});

test("AI chooses a friendly Quick Switch replacement and avoids friendly Shernade damage", () => {
  const state = cardGame();
  const ally = place(state, 2, 2, 3);
  const enemy = place(state, 1, 3, 3);
  const replacement = state.units.find((item) => item.player === 2 && item !== ally);
  state.map.biomes.forEach((row) => row.fill("Woodlands"));
  ally.health = Math.max(1, ally.maxHealth - 1);
  state.basicCards[1].hand = ["shernade", "quick-switch", UnifiedCards.unitRef(replacement.id)];
  const action = AI.cardAction(state, 2);
  assert.equal(action.targetId, ally.id);
  assert.equal(BasicCards.play(state, 2, action.index, action.targetId), true);
  BasicCards.passReaction(state, 1);
  BasicCards.passReaction(state, 2);
  assert.equal(BasicCards.chooseSpell(state, 2, AI.spellChoice(state, 2)), true);
  assert.equal(replacement.location, "2,3");
  assert.equal(enemy.alive, true);
});

test("AI selects usable mana, action, and movement abilities while respecting turn restrictions", () => {
  const state = cardGame();
  const ally = place(state, 2, 2, 3);
  const enemy = place(state, 1, 3, 3);
  const fire = { name: "Fire Ball", cost: "3 Mana", text: "accuracy 50%, range of 2, deal 1 magic damage and the target is now burned" };
  const whirling = { name: "Whirling Edge", cost: "Action", text: "Deal d6 attack damage to all adjacent mythos" };
  const horn = { name: "Horn Charge", cost: "Movement", text: "Move up to 5 spaces in a straight line." };
  ally.abilities = [fire];
  assert.deepEqual(AI.abilityAction(state, 2), { kind: "mana", unitId: ally.id, name: fire.name, targetId: enemy.id });
  ally.manaAbilitiesUsed = [fire.name];
  assert.equal(AI.abilityAction(state, 2), null);
  ally.abilities = [whirling];
  assert.equal(AI.abilityAction(state, 2).kind, "action");
  state.pendingAttackUnitId = "another-unit";
  assert.equal(AI.abilityAction(state, 2), null);
  state.pendingAttackUnitId = null;
  ally.abilities = [horn];
  const movement = AI.abilityAction(state, 2);
  assert.equal(movement.kind, "movement");
  assert.ok(require("../abilities").validMovement(state, ally, horn, movement.x, movement.y));
  state.recentDeployments = [ally.id];
  assert.equal(AI.abilityAction(state, 2), null);
});

test("AI styles prioritize different cards regardless of hand order", () => {
  const state = cardGame();
  place(state, 2, 2, 3);
  state.basicCards[1].hand = ["hunters-bow", "mana-potion", "wardens-shield"];
  for (const [style, expected] of [["defensive", "wardens-shield"], ["aggressive", "hunters-bow"], ["mana", "mana-potion"]]) {
    const action = AI.turnAction(state, 2, new Set(), style);
    assert.equal(action.type, "card");
    assert.equal(state.basicCards[1].hand[action.index], expected, style);
  }
});

test("AI compares abilities against cards using its style", () => {
  const state = cardGame();
  const ally = place(state, 2, 2, 3);
  const enemy = place(state, 1, 3, 3);
  enemy.move = 1;
  state.positions.goals[1] = { x: 6, y: 3 };
  ally.health = Math.max(1, ally.maxHealth - 1);
  ally.abilities = [{ name: "Fire Ball", cost: "3 Mana", text: "accuracy 50%, range of 2, deal 1 magic damage and the target is now burned" }];
  state.basicCards[1].hand = ["healing-potion"];
  assert.equal(AI.turnAction(state, 2, new Set(), "defensive").type, "card");
  const aggressive = AI.turnAction(state, 2, new Set(), "aggressive");
  assert.equal(aggressive.type, "ability");
  assert.equal(aggressive.targetId, enemy.id);
});

test("mana-focused AI saves an imminent mana win unless its goal is threatened", () => {
  const state = cardGame();
  const ally = place(state, 2, 2, 3);
  const enemy = place(state, 1, 3, 3);
  enemy.move = 1;
  state.positions.goals[1] = { x: 6, y: 3 };
  ally.abilities = [{ name: "Fire Ball", cost: "3 Mana", text: "accuracy 50%, range of 2, deal 1 magic damage and the target is now burned" }];
  state.basicCards[1].hand = ["hunters-bow"];
  state.mana[1] = 29;
  assert.equal(AI.turnAction(state, 2, new Set(), "mana"), null);
  assert.ok(AI.turnAction(state, 2, new Set(), "aggressive"));
  const deck = state.basicCards[1].deck;
  state.basicCards[1].deck = [];
  assert.ok(AI.turnAction(state, 2, new Set(), "mana"));
  state.basicCards[1].deck = deck;
  state.positions.goals[1] = { x: 4, y: 3 };
  assert.ok(AI.turnAction(state, 2, new Set(), "mana"));
  state.basicCards[1].hand.unshift("mana-potion");
  const winning = AI.turnAction(state, 2, new Set(["mana-potion"]), "mana");
  assert.equal(state.basicCards[1].hand[winning.index], "mana-potion");
});

test("AI spell choices favor durable or attacking Mythos according to style", () => {
  const state = cardGame();
  const candidates = state.units.filter((item) => item.player === 2).slice(0, 2);
  Object.assign(candidates[0], { health: 6, defenseDice: 4, dice: ["melee"], move: 1 });
  Object.assign(candidates[1], { health: 2, defenseDice: 1, dice: ["melee", "melee", "magic"], move: 4 });
  state.basicCards[1].hand = candidates.map((item) => UnifiedCards.unitRef(item.id));
  state.reaction = { choice: { player: 2, kind: "quick-switch" } };
  assert.equal(AI.spellChoice(state, 2, "defensive"), candidates[0].id);
  assert.equal(AI.spellChoice(state, 2, "aggressive"), candidates[1].id);
});

test("mana and aggressive styles choose movement destinations for their objectives", () => {
  const state = cardGame();
  const ally = place(state, 2, 5, 3);
  const enemy = place(state, 1, 0, 3);
  enemy.move = 0;
  state.positions.goals[2] = { x: 0, y: 3 };
  state.map.biomes.forEach((row) => row.fill("Desert"));
  ally.abilities = [{ name: "Sand Crawler", cost: "Movement", text: "Move to any un occupied desert biome space" }];
  const center = state.objectives.find((objective) => objective.home === 0);
  center.owner = 1;
  const mana = AI.abilityAction(state, 2, "mana");
  const aggressive = AI.abilityAction(state, 2, "aggressive");
  assert.ok(require("../combat").hexDistance(mana, center) < require("../combat").hexDistance(aggressive, center));
  assert.ok(require("../combat").hexDistance(aggressive, state.positions.goals[2]) < require("../combat").hexDistance(mana, state.positions.goals[2]));
});

test("AI charges Spear of Wrath, then spends the charge on its target", () => {
  const state = cardGame();
  const ally = place(state, 2, 2, 3);
  const enemy = place(state, 1, 5, 3);
  const spear = { name: "Spear of Wrath", cost: "Charge", text: "x" };
  ally.abilities = [spear];
  assert.deepEqual(AI.abilityAction(state, 2), { kind: "charge", unitId: ally.id, name: spear.name });
  require("../abilities").charge(state, ally, spear);
  state.currentPlayer = 2;
  assert.deepEqual(AI.abilityAction(state, 2), { kind: "mana", unitId: ally.id, name: spear.name, targetId: enemy.id });
});

test("AI plays Swarm with its strongest insectoid and counts Horn Charge in enemy reach", () => {
  const state = cardGame();
  const ally = place(state, 2, 2, 3);
  const swarm = { name: "Swarm", cost: "2 Mana", text: "x" };
  ally.abilities = [swarm];
  const bugs = state.units.filter((item) => item.player === 2 && item !== ally).slice(0, 2);
  bugs.forEach((bug, index) => { bug.tags = ["Insectoid"]; bug.health = 2 + index; });
  state.basicCards[1].hand = bugs.map((bug) => UnifiedCards.unitRef(bug.id));
  state.mana[1] = 2;
  const action = AI.abilityAction(state, 2);
  assert.equal(action.name, "Swarm");
  assert.ok(bugs.some((bug) => bug.id === action.choiceId));
  assert.equal(AI.reach({ move: 2, abilities: [{ name: "Horn Charge" }] }), 5);
});

test("attack outlook separates favorable attacks from losing trades", () => {
  const strong = unit("strong", 1, 3, 3, ["melee", "melee", "melee", "melee"]);
  const weak = unit("weak", 2, 2, 3, ["melee"]);
  weak.health = 1;
  const state = game([strong, weak]);
  const reach = options({ weak: [{ x: 3, y: 3, occupant: strong, approach: { x: 2, y: 3 } }] });
  assert.deepEqual(AI.attackOutlook(state, [weak], reach), { any: true, favorable: false });
  assert.deepEqual(AI.attackOutlook(state, [weak], options({})), { any: false, favorable: false });
  strong.health = 1;
  weak.dice = ["melee", "melee", "melee"];
  assert.equal(AI.attackOutlook(state, [weak], reach).favorable, true);
});
