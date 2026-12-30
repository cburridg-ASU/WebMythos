# Mythos Ability Rules: Working Draft

This is the working rules document for implementation and discussion. Rules below are design decisions, not a claim that every effect is implemented. Items marked **TBD** need a game-design decision.

The [Mythos Realms sheet](https://docs.google.com/spreadsheets/d/1S3fSQR-i-sxILwAlXhNDKQAJgQ7Kpgm_5P4pXBn_tdY) is the authoring source: edit descriptions there, then request implementation in code using this document. Discuss new or ambiguous mechanics and update this document. No structured rule tabs are required; prose edits do not automatically change game behavior.

## 1. Ability categories

| Category | Card color | Current rule |
| --- | --- | --- |
| Action / active | Red | Used instead of attacking; ends the turn. |
| Passive | Blue | Takes effect whenever its conditions are met. |
| Movement | Green | Replaces the normal movement step. An action or attack may still follow. |
| Charge | Yellow | Charging takes the whole move and attack step and ends the turn. The charged effect is free to use on the next turn, in addition to moving and attacking. An ability's text can also grant a charge. |
| Mana | Purple | Costs mana, like basic cards, but does not use up the other parts of the turn. Show the cost beside the ability name. Use during the card-playing portion of the turn. |

Turn order: draw, play cards with mana and deploy at most one Mythos, then move and attack. The existing limit of one Mythos moving and/or attacking per turn remains.

Each Mythos can use the same mana ability at most once per turn.

Spells may be played at decision points on either player's turn. Attacks and activated abilities pause for responses before resolving. After a spell or pending action, the other player has priority; either player may respond with spells. Two consecutive passes resolve the top card, then priority opens again before the next card or pending action. Illegal targets cause the affected card or action to fizzle. A card's mana is paid when played, even if it is countered; countered cards and Counter Sigil go to their owners' discard piles. Items, Equips and Summoners wait for a response only when the opponent holds an affordable Counter Sigil; otherwise they resolve immediately.

A Mythos can hold one charge at a time; it remains until used.

The text color should remain readable against the card background. Consider a label or icon as well as color so the category is not conveyed by color alone.

## 2. Status effects

These are the current design notes, not complete implementations.

| Status | Effect | Questions to resolve |
| --- | --- | --- |
| Stuck | Cannot move until the end of the affected player's turn; the Mythos can still attack. | Can it charge while stuck? |
| Burned | Halves attack dice, rounding up. A curse token card. Remove from the most numerous type; ties use melee, then ranged, then magic. | |
| Freezing | Cannot roll defense. A curse token card. | Does it affect other forms of damage prevention? |
| Silenced | Abilities and equipment on the card are turned off. A curse token card. | Which attached effects, if any, are disabled while the curse itself remains active? |
| Taunt | The affected player must attack the taunting Mythos if able; the effect is removed after one attack. | What if there are multiple taunts, or the player can use an action instead of attacking? |
| Evasion | Roll a six-sided die with two successes and four misses. On success, the Mythos dodges incoming damage from an attack action. | When and how often is it rolled? |

Replace generic **attack up** and **defense up** wording with explicit changes such as `+2 melee attack dice` or `+1 defense die`.

Burned, freezing and silenced occupy the shared attachment slot, so replacing an attachment replaces the existing status. Their tokens return to their owner's token deck when removed or when the Mythos is defeated. Other status stacking, duration and control rules remain **TBD**.

## 3. Curses, enhancements and equipment

- A **curse** is a negative spell equipped to a target.
- An **enhancement** is positive and works similarly.
- Burned, freezing and silenced are curse token cards. Any newly equipped card or effect that removes equips removes them.
- A Mythos has one shared equip or curse slot. Removed curse tokens return to their owner's token deck.
- Polymorph uses one melee die and ends when replaced by an equip or the Mythos is defeated. If removed while alive, restore the original Mythos in a newly deployed state; if defeated, send it to its owner's discard. When the curse ends, return Polymorph to its owner's deck if the Glacial condition was met, otherwise discard it.
- Equipment provides its effect while attached, subject to the final silence and removal rules.

**TBD:** How do attachments behave on a change of control, and which effects can remove them?

## 4. Tokens and the token deck

Tokens will be represented by roughly mocked-up cards in a separate **token deck**, including status curses and summonable Mythos. Artwork can be replaced later. The Guish token can use its existing sheet stats as placeholders: 2 HP, 3 melee dice, 4 defense dice and 2 speed.

Each player has a token deck automatically built from tokens needed by their cards, with four copies of each needed token by default. A Guish summoned by Old Fishing Rod does not count toward the normal deployment limit and returns to the token deck when defeated. Old Fishing Rod triggers at the end of each turn belonging to the equipped Mythos's controller; an empty adjacent hex is selected automatically.
If all four matching tokens are in use, the token effect fails; other effects still resolve.
After a main-deck search with Rune Summon, shuffle the remaining deck.

**TBD:** Can tokens be drawn, equipped, change control or be transformed? Token-deck composition is private in online play.

Suggested fields for a future **Tokens** tab:

| Field | Purpose |
| --- | --- |
| Token ID | Stable ID referenced by abilities. |
| Name / Image / Type | Display information and token category. |
| HP / Attack Dice / Defense Dice / Speed | Stats for Mythos tokens, where applicable. |
| Tags / Biome | Characteristics used by other effects. |
| Ability IDs | Rules assigned to the token, if any. |
| Summon Requirements | Restrictions or references needed to create it. |
| Live Status | Whether it is available. |
| Notes | Designer notes and unresolved rules. |

**TBD:** Define ownership and behavior for wild tokens, berry items, and any token that is not a Mythos.

## 5. Basic-card pilot examples

These examples record decisions made so far.

### Healing Potion

- Cost and card text come from the Basics tab.
- Select any living Mythos, friendly or enemy, and heal 2 HP, up to its maximum health.
- It cannot be played on a Mythos already at full health.

### Destructo Disk (Fiasco)

- Passive: Fiasco's magic dice can attack from range 2.
- They remain magic dice and their damage bypasses defense blocks.
- This also applies when attacking objectives.
- Fiasco also has **Doom Decay**, described below.

## 6. Authoring and implementation

- Keep names and descriptions readable in the existing Mythos, Abilities and Basics tabs.
- Implement effects explicitly in shared game code after reviewing the sheet; do not interpret arbitrary prose as executable rules.
- Use stable identities and match-start snapshots so a sheet edit does not alter a match in progress.
- Unsupported basic cards cannot be played. Changed effect descriptions require review before that implementation becomes available again.
- Report unsupported or ambiguous effects rather than silently spending resources on incomplete behavior.

Implemented so far: Healing Potion, Mana Potion, Hunting Bow, Aurcottas, Shernade, Black Smith Tools, Wardens Shield, Cursed Trinket, Old Fishing Rod, Counter Sigil, Sort Inventory, Polymorph, Quick Switch, Rune Summon, Dark Leader Mardoon, Alchemist Trainee, Wind Ward Evoker, Frost Gaurd Evoker, Kazim Journeyman, Destructo Disk, Dragon Slayer, Dragon Strike, Frost Magic, Stone Cold, Territorial, Improvised Weapon, Sun Bathe, Dum Down, Enraged, Herbal Restoration, King of Beasts, Thorns, Ravage, Web Shot, Monstrosity, Desert King, Arid Gleam, Aura Break, Dive, Sand Crawler, Horn Charge, Feral Lunge, Whirling Edge, Heavy Slam, Gaurdians Blessing, Fire Ball, Frost Slash, Hydro Force, and Doom Decay. Guish currently has placeholder stats and no abilities.

Enraged adds one melee die per damage actually taken, including damage later healed; the count resets when a defeated card is recovered. Herbal Restoration is a 2-mana ability that heals an ally 2 HP while on Ocean or Woodlands. Each King of Beasts reduces every other Mythos's melee dice by two; multiple Kings stack. Melee changes apply before Frost Magic converts remaining melee dice to magic.

Thorns deals 2 unblockable damage to the attacker once if at least one melee die was blocked by defense and all incoming damage was blocked. This damage is outside the combat roll and cannot be blocked, shielded or countered.
Ravage heals to full HP when its Mythos defeats an enemy Mythos.
Monstrosity uses 12 melee dice and cannot move and attack in the same turn; deployment is not movement. Desert King passively gains one melee die for each other Desert Mythos on the field at deployment, and keeps that bonus until it leaves play.
Arid Gleam reflects incoming magic damage to the attacker on Desert; reflected damage does not reflect again. Wardens Shield can prevent the reflected damage. Whirling Edge deals 1 true damage to every adjacent ally and enemy, bypassing defense and shields.

For fixed melee or ranged ability damage, the target rolls one defense die and a block prevents the damage; magic normally bypasses defense. Fire Ball deals 2 magic damage and Hydro Force deals 2 ranged damage. Replace d6 ability damage with 1 damage. Doom Decay's curse deals 1 damage at the start of its Mythos owner's next two turns, then is removed.
An ability's status roll or application is independent of whether defense blocks its damage. Heavy Slam targets an adjacent enemy. Guardians Blessing's defense bonus lasts until the start of the caster's next turn.

Quick Switch targets one of the caster's own Mythos and returns it to hand fully reset; a replaced token returns to its token deck instead. Rune Summon searches the caster's deck privately and deploys a chosen Mythos to an open normal deployment objective. Neither spell consumes normal deployment. A Mythos switched or summoned into play, or restored from Polymorph, cannot move on that turn, but may attack from its hex.

Sort Inventory draws two cards, then its caster privately chooses one hand card to place on the bottom of their deck. As with other draws, an unsuccessful draw loses the game. Counter Sigil targets any opposing basic card (Item, Equip, Spell or Summoner) currently on the stack. Polymorph can target summoned tokens; on defeat the token returns to its token deck. Fluffle has one melee attack die, one defense die, one movement and 2 HP.

Cursed Trinket movement chooses the shortest and least dangerous path, taking 2 damage per Darklands hex entered, even between Darklands hexes. Equally short, equally safe paths can be chosen automatically. Direct movement abilities count their destination; Horn Charge counts every hex crossed. Equips replace one another, so Cursed Trinket and Wardens Shield cannot coexist on one Mythos.

Dive and Sand Crawler move directly to an eligible unoccupied biome hex. Horn Charge moves up to five hexes in a straight line, without passing through occupied or missing hexes, and follows Ocean movement restrictions. Feral Lunge moves directly to an empty hex adjacent to an enemy within range two. These replace movement; the same Mythos can attack afterward unless it has Monstrosity. A newly deployed Mythos cannot use them on its deployment turn.
The local AI compares basic cards and active abilities using its randomly chosen defensive, aggressive, or mana-focused style. It prioritizes immediate wins and defense against an immediate goal threat; mana-focused AI also avoids spending mana needed for a win at its next turn's current income, unless its goal is threatened. It counters opposing spells when possible and uses its style when choosing a Mythos or deployment objective for spells. These are heuristics, not exhaustive tactical planning. Random-deck modes generate a new legal mixed deck for each player, including the AI; the deck builder can also generate a random deck.

Stone Cold now grants +3 defense dice on Glacial. Its old d20 sheet text and the descriptions for King of Beasts, Thorns, Ravage, Desert King, Arid Gleam, and Whirling Edge should be updated to match; Desert King should also be marked Passive. The card display shows the revised rules in the meantime.

Shernade targets a connected biome region. Aura Break affects abilities with "aura" in their name. New maps add Ocean tiles in fixed variations; non-Ocean Mythos stop when entering Ocean and move only one tile when starting there.

## Summoner cards

**Prompted abilities:** Triple Strike asks its owner which adjacent enemy to hit when there is more than one. Nemato Shock asks its owner to attack or skip; a move onto a goal wins only after that answer. A move that ends in an attack can still trigger Nemato Shock from an enemy other than the one attacked.

Summoner cards (Basics tab type `Summoner`) cost no mana. Each player can play one per turn. Cards tagged `Legendary` are limited to one copy. They use the same timing as other basic cards, except Frost Gaurd Evoker.

- **Dark Leader Mardoon:** search your deck for a Demon Mythos, deploy it to an open deployment objective and shuffle. This does not use the normal deployment.
- **Alchemist Trainee:** search your deck for a basic card, add it to your hand and shuffle. An Alchemist card can be played immediately for free.
- **Wind Ward Evoker:** move any Mythos, friendly or enemy, one hex to an empty space. Stuck Mythos cannot be moved.
- **Frost Gaurd Evoker:** play when an enemy Mythos is about to move itself (a move, movement ability or melee approach). The action is cancelled, the turn's movement is used up, and that Mythos cannot move for the rest of the turn; on a Glacial hex it stays stuck through its owner's next turn. It can be countered by Counter Sigil, which lets the movement continue.
- **Kazim Journeyman:** your next spell this turn costs 1 mana. If you have a Mythos on a Desert hex when casting it, the spell is shuffled into your deck instead of discarded.

## Final Mythos set

The Mythos sheet tab is authoritative for stats and ability text.

- **When played:** triggers whenever the Mythos enters the battlefield, except Overgrowth, which needs it played from hand.
- **Stuck (including Blizzard):** lasts for one of the affected Mythos's turns.
- **Frozen:** Ice Bolt applies the Freezing token at range 2.
- **Charge:** Pheonix Flame must be charged; the next defeat then returns the Mythos to its deck.
- **Forms:** Boris is the deck card and Day Boris is its token form. Damage carries over when they swap.
- **Harmonize:** after one use, other Harmonize abilities are free for the rest of the turn.
- **Heavy Shove and Tongue Snatch:** use the turn's movement. Choose the target, then the space.
- **Slab Claw:** 1 mana, used from the response window to counter an enemy basic card.
- **Crystilline Shine:** on Mountains or Ocean, ignores attacks and abilities from non-adjacent sources.
- **Beatdown:** at most one extra attack.
- **Bubble Up:** takes the equip slot, replacing any equip or curse. It grants the ocean tag and pops at the end of that Mythos owner's turn. It counts as equipment for Atlantian Prince and Slippy Fins.
- **Wardens Shield:** also blocks damage from mana abilities such as Whirling Edge.
- **Explosion:** Porplode's unnamed death ability; 2 damage to everything adjacent, including the center objective.

## 7. Timing, choices and multiplayer

Local and online matches share spell and choice validation. Online play keeps opposing hands, deck order and private search choices hidden.

**TBD:** Define the order of simultaneous passives, which non-spell effects can interrupt other effects, and how loops are prevented. Other searches, summons, movement choices and random effects may need additional player prompts and cancellation rules.

## 8. Suggested implementation order

1. Agree on remaining shared timing, status, attachment and token rules.
2. Build the shared validated rules framework and match snapshots.
3. Implement and test Healing Potion and Destructo Disk in local and online play.
4. Add reusable effects in groups: stats and damage; movement and statuses; attachments; tokens and searches; then reactions and more complex abilities.
5. Review and activate the remaining Basics and Abilities rows as their rules become unambiguous. Mark anything not yet supported clearly in game.

The ability sheet includes complex mechanics such as charges, summoned tokens, transformations and reactions. They should not be treated as functional until their shared rules and each effect are implemented and tested.
