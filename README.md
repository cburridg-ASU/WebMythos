# Mythos

Mythos is a browser game prototype with a tactical board-game loop built around movement and six-sided dice duels. Local play works without a server; online rooms use the included Node server.

## Play locally

Open `index.html` in a browser for local two-player play. For online rooms, install Node.js 20 or newer, run `npm ci`, then run `npm start` and open `http://localhost:3000`.

The main menu offers local match modes, the team builder, profile, online lobby, and a field guide. In the Battle Commander theme, a saved profile appears in the Deploy to Battle panel; select it to edit. New profile names are limited to 20 characters; older saved names remain available until edited. Choose a local mode and **Start match** to enter the battlefield. Use **Main menu** and **Return to match** to move between the menu and an ongoing match; returning to the menu does not pause it.

When a match ends, the result screen shows the winning side's active Mythos (both sides for a draw), with distinct victory, defeat, and draw visuals. Choose **View battlefield** to inspect the final position, or reopen the result using the trophy button in the battlefield's top bar.

## Art direction

The Battle Commander theme is enabled by default and isolated in `commander-theme.css`. Remove `commander-theme` from the `<body>` class in `index.html` to restore the previous interface; add it back to re-enable the theme. The menu features a random Mythos on each visit: use the arrows to browse the roster and select the Mythos to inspect it in the team builder without changing a deck. The team builder also has a **Browse Mythos** button for this read-only catalog. The menu cycles randomly through `orig`-numbered PNGs in `assets/backgrounds/`; the battlefield retains its existing biome backgrounds. New backgrounds are discovered automatically by the server and when GitHub Pages builds. For direct `file://` play, run `npm run backgrounds` after adding or removing images to refresh the local list. The battlefield's top-bar icons open the win conditions and squad menus. The squad menu lets you review the Mythos on the field. Reduced-motion settings disable the landscape rotation and particle animations.

Image right-click and dragging are disabled as a casual deterrent, not copy protection: browsers must receive artwork to display it.

### Card backgrounds

The team builder previews each Mythos as a card, using its biome frame (split diagonally for dual biomes) and sheet-assigned abilities. In battle, the inspector and squad preview show the same cards with current health. Ability text scales to fit; exceptionally long descriptions can be scrolled.

Build a 30-card deck with at least six Mythos. Cards tagged `Legendary` in the sheet (Mythos or basic) are limited to one copy; other Mythos and basic cards are limited to four copies each. Summoner cards cost no mana, and each player can play only one per turn. Drag a card from the Mythos or Basic cards list onto the deck, or select it and add it; select a deck slot to remove it. **Clear deck** clears the current player's draft after confirmation, and **Random deck** replaces it with a legal mixed deck. Save the draft to play.

Existing saved teams and basic decks are combined and randomly filled to 30 cards when first used. Cards no longer available or above the new copy limits are omitted, with a notice to review the resulting deck. The original saved data remains in the profile.

Each player starts with three cards, guaranteed to include a Mythos, and draws one at the start of every turn, including the first. A player who cannot draw loses. Your hand and deck are displayed beneath the battlefield. Drag a Mythos onto a highlighted deployment objective or select it and then choose the objective; it costs zero mana, and only one can be deployed per turn. Drag or select basic cards and choose a target (use **Play selected card** for untargeted cards). Cancel a selection with **Cancel card** or Escape. Basic cards cost the mana shown on the card, from the total used for victory. Items and spells are discarded; equips attach to a friendly Mythos on the field. Cursed Trinket attaches to an enemy instead. An attachment replaces the existing attachment, which goes to its owner's discard. Defeated Mythos and their attachments go to their respective owners' discard piles. Online hands, undeployed Mythos and deck order are private.

Played cards and their targets are shown on the battlefield. Select a Mythos to find its active abilities on the map, then follow the targeting prompt. Movement abilities, including Sand Crawler, cannot be used on the turn a Mythos is deployed. During a response opportunity, cast a spell or pass priority; minimize the window if it covers the board. Hover over, focus, or tap an attachment in the Mythos inspector to preview it.

The sheet's **Basics** tab supplies live card names, costs, abilities, tags and types; only rows marked `Live` are available. The Image column can contain an `assets/` path or image URL; known card names use their assigned local artwork when the cell is empty. Unknown cards without an image, invalid types or invalid costs are skipped with a console warning. The last successfully loaded catalog is cached for offline use. A match keeps the basic card definitions it started with. Unsupported effects and changed descriptions require review before they can be played; see [ABILITY_RULES_DRAFT.md](./ABILITY_RULES_DRAFT.md) for implemented effects.

Edit [card-layouts.js](./card-layouts.js) to choose each Mythos's `orig` PNG from `assets/backgrounds/` and adjust its placement. `x` and `y` are percentage offsets from the center of the card's artwork area: positive values move right and down, negative values move left and up. `width` and `height` are percentages of that area; use `"auto"` for either dimension to preserve the image's proportions, or set both to numbers to size them independently. For example, `Topaz: { background: "orig2.png", x: -10, y: 5, width: 180, height: 110 }` moves the image left and down and sets its dimensions. The file includes all available Mythos artwork, including artwork not yet live; sheet names matched to the same artwork use the same entry. Add an entry for newly added artwork; unlisted Mythos use the centered `orig1.png` default. Invalid values and missing images are reported in the browser console.

To adjust the Mythos image independently of its background, add `mythosScale`, `mythosX`, and `mythosY` to its entry. Scale defaults to `1` (normal size); for example, `1.2` makes it 20% larger. The offsets default to `0` and are percentages of the artwork area: positive values move right or down, and negative values move left or up. For example, `mythosScale: 1.2, mythosX: -5, mythosY: 3` enlarges the Mythos and moves it left and down.

Add `mythosFlip: true` to flip the Mythos image horizontally; it defaults to `false`. Add `mythosRotation: 15` to rotate it 15 degrees clockwise, or use a negative value to rotate counterclockwise; rotation defaults to `0`.

Save the file and refresh the game to preview changes. Commit and deploy it to publish the layouts for everyone, including static and offline players.

Mythos cards use the item-card panel beneath their biome frames by default. For a special full-art Mythos, add `itemPanel: false` to its entry in [card-layouts.js](./card-layouts.js) to remove that layer.

## Movement animation

Moves glide hex by hex with a light squash and stretch, and combat and the AI's next action wait for them to finish. Teleporting abilities (Sand Crawler, Dive) vanish and reappear instead, and fast dashes (Feral Lunge, Horn Charge) pounce in a quick stretched slide; edit the `styles` table in [move-animation.js](./move-animation.js) to change how an ability moves. Reduced-motion settings turn animation off. Mythos are no longer cropped by their hex; only the terrain is hex-shaped.

## Startup

A loading screen covers the page until it has loaded and a roster is available, for at most ten seconds. The last saved Mythos and basic card catalogs load instantly from the browser, then refresh from the sheet in the background, so only a first-ever visit waits for the sheet. Biome colors load separately and repaint when they arrive, and the large biome backdrops download only after the menu is usable.

## Objectives and mana

- The four deploy tiles and the center tile are objectives. A player's points at an objective are their Mythos on or adjacent to it plus permanent points earned by damaging it (objectives have 3 defense dice). The player with the most points controls it; ties keep the current controller.
- At the start of your turn you gain 1 mana while at least one of your two home objectives is not occupied by an opposing Mythos, plus 1 more if you control the center objective. You gain nothing while you have no Mythos on the board. Player 2 starts with 1 mana. Reaching 30 mana or the opposing goal wins, as does an opponent's failed draw.
- You can always deploy to your own side's two tiles; other objectives (including the center) need your control, and occupied tiles cannot be deployed to.
- After moving or deploying, a Mythos can attack the unoccupied center objective in range. A damaging attack adds one permanent point there.

## Live Mythos stats

Mythos stats, tags and ability names come straight from the [Mythos Realms Google Sheet](https://docs.google.com/spreadsheets/d/1S3fSQR-i-sxILwAlXhNDKQAJgQ7Kpgm_5P4pXBn_tdY) (tab `Mythos`). Separate tags with spaces in the sheet; cards display them above the abilities. Match units retain their tags from when the match started. The browser and the server read the sheet live (the server re-reads it every 30 seconds), so edits show up without a deploy. The sheet must be shared as "Anyone with the link can view".

- HP, ATK Dice, DEF Dice and Speed map to health, attack dice, defense dice and move. Melee, Ranged and Magic are checkboxes: checked types share the attack dice evenly (both Ranged and Magic means half each), and with none checked every die is melee. Custom teams cannot change stats.
- The Mythos tab must have a `Live Status` (or `Status`) column; only rows set to `live` are used. Rows with Play Style `Token`, missing stats, or no matching artwork are not drafted. Artwork is matched by name against `assets/monsters`; a typo of up to two letters is tolerated.
- Abilities are defined on the Mythos tab itself. The `Signiture Ability` and `Ability 2`–`Ability 5` columns form that Mythos' pool, and players pick two from it. Each cell reads `(Type) Name - effect`: the type is `Passive`, `Movement`, `Mana N` (optionally followed by "ability"), or `Charge`; a cell with no type counts as Passive, and a cell holding only a name is ignored until its definition is written. The rules engine recognises an ability by its name and type, so editing the effect text on the sheet changes what players read but not what the code does. Active today: Sand Crawler, Dive, Horn Charge (3 spaces), Feral Lunge (1 mana), Illusive Retreat (back to your home space; evasion in Glacial or Ocean), Whirling Edge (3 mana), Blizzard (sticks enemy Mythos in Glacial), Heat Wave (all Mythos in the target's biome), Twin Blades (free attack), Guardians Blessing, Fire Ball, Frost Slash, Hydro Force, Doom Decay, Dragon Strike, Improvised Weapon, Berry Gift, and the passives Dum Down, Dragon Slayer, Frost Magic, Enraged, Destructo Disk, Territorial, King of Beasts, Thorns, Ravage, Web Shot, Arid Gleam, Desert King, Monstrosity, Stone Skin, Forage, Evocate (fetches 2 spells), Triple Strike (3 true damage to the weakest adjacent enemy on deploy) Herbal Restoration, Commanders Tactics (10 defense dice in Woodlands), Under Handed Attack (+1 die per other membrane), Nemato Shock (free attack on enemies that move adjacent), Snotosis (summons another copy when damaged), Swarm and Mobilized Mycelium (summon a Mythos or shroom token), and the Charge abilities Dark Lure, Light Speed and Spear of Wrath (a charge button ends your turn; the charge is spent later like a mana ability). Abilities whose cells hold only a name show "(not active yet)".
- If the sheet can't be reached, the browser uses its last successfully loaded live roster and displays a notice. Without one, the roster is unavailable until the sheet loads. The online server retains its last successful roster while running; after a restart it must load the sheet again. Matches already in progress keep their starting roster.
- Mythos portrait and button colors follow the text colors in the sheet's Biome column, with Woodlands and Ocean slightly darkened; multiple biomes use divided colors, while single biomes have three subtle stripes (darker for Desert, Glacial and Skylands). If formatting cannot be loaded, the last available colors are retained for the session.

## Profiles and online rooms

- Use **Profile** to choose a player name and character portrait. Profiles are stored only in the current browser and are not authenticated accounts.
- Use **Team builder** (or **Build my team** in Profile) to build and save a complete mixed deck for each local player. Stats and abilities are assigned by the sheet.
- On the main menu, choose a local match mode and **Start match**. Saved-team matches require both local decks; versus AI can use a random deck or Player 1's saved deck. Edits apply to the next match; profiles and decks remain in the browser.
- For online rooms, each browser uses its Player 1 deck. The host chooses random or saved decks when creating the room. Each player needs a complete saved deck for a saved-deck room; random rooms do not require one.
- Open **Online lobby**, create a room, and share its six-character code. The other player enters that code in their lobby; the host starts the match using their current map. The battlefield opens automatically when the match starts.
- Both players must use the same hosted server. The server validates turns and resolves duels. If a player disconnects, the match pauses and their browser automatically attempts to reconnect using a private local seat token. A seat is reserved for 15 minutes; intentionally leaving or letting that reservation expire ends the match. Rooms are held in memory and do not survive server restarts.
- Profiles and saved map seeds are stored separately for each browser and site address. A profile saved while opening the file locally does not automatically transfer to the hosted site.
- Artwork is maintained in `.github/workflows/Assets/2D` for portraits, tiles, backgrounds, and UI. Available Mythos artwork is in `assets/monsters/Used`; files in `Unused` are not in the roster. Refresh after editing an image, and deploy changes to update the hosted site.
- Keep existing image filenames when replacing artwork. Update `characters.js` for selectable player portraits and the artwork index in `mythos-data.js` when adding Mythos artwork.

## Rules in this prototype

- Two players take alternating turns. Each turn, you may deploy one Mythos (deploying must come before moving), move one Mythos, spend mana or play cards at any point, and then attack. Moving or deploying never ends the turn, even with nothing in range; press **End turn** when you are done. Attacking always ends the turn, and a Mythos may attack without moving (including a ranged attack on an objective it could also move onto; you are asked which).
- Skylands Mythos fly: they move past occupied hexes (landing only on empty ones, or attacking an enemy from an adjacent empty hex) and cross Ocean hexes freely (but are slowed when they start a move in the ocean, unless they are Ocean Mythos too), and take double damage from ranged dice.
- A newly deployed Mythos cannot move that turn. Charging an ability ends the turn and stays available until a Mythos has moved or attacked, so you can deploy and play cards first.
- Target an opposing Mythos to attack from the last adjacent hex along the path. A Mythos with ranged dice can instead attack from two hexes away without moving; other units do not block ranged attacks.
- Random and saved decks use each Mythos's roster stats. Random decks require enough live Mythos to meet the minimum within copy limits. The attacker rolls only attack dice; the defender rolls only defense dice and does not counterattack. Melee and magic work only adjacent; ranged works at one or two hexes.
- Melee faces are two misses, three 1-damage hits and one 2-damage hit. Ranged faces are two misses, two half hits, one 1-damage hit and one 2-damage hit. Magic faces are three misses and three 1-damage hits. Defense faces are three misses and three blocks.
- Each block cancels one opposing melee or ranged hit die, highest potential damage first; magic ignores blocks. After blocks, each pair of ranged half hits deals 1 damage, with an unpaired half dealing none. Ranged damage doubles against a Mythos with any melee attack dice, and melee damage doubles against one with any magic attack dice; the ranged half hits are paired before doubling. Magic has no extra damage against ranged.
- The duel screen animates the actual rolls, blocks, misses, damage and defeats, then repeats the outcome on the map. Closing the duel skips the animation; reduced-motion settings show the result without moving dice.
- A Mythos goes to its owner's discard when its HP reaches zero.
- Reach the opposing gate, reach 30 mana, or win when your opponent cannot draw.
- Use the circular-arrow button to restart the match.
- In local AI matches, the opponent may favor defense, a goal rush, or mana control. It watches the mana race, contests the center when needed, and protects its goal from nearby threats.

## Map seeds

Each new match generates a new map and name, with mirrored side-to-side or corner-to-corner goals and spawns and a neutral objective on the middle axis. Corner bases have one spawn along each adjoining edge. The two victory goals use randomly selected red and blue base artwork and have no biome; the nearby spawn objectives retain their biomes. Base artwork is included in the map seed, so both players see the same bases. Open **Map Seed** to save the current map in your browser, or enter a seed and choose **Load** to recreate it. New `v7-` maps include Ocean tiles: non-Ocean Mythos stop when entering Ocean and move only one tile when starting there. Ocean Mythos move normally. `v3-` through `v6-` maps retain their original shapes, terrain, and objective positions, while older `v2-` and eight-character seeds retain their terrain and name but use the balanced base shape without the four extra edge hexes. On all saved maps, the two goal tiles are now biome-free. Saved maps stay in that browser; the URL also contains the seed for bookmarking or sharing. Mythos and stats are randomized independently of the map seed.

## Deploy to Render

Create a Render **Web Service** from this repository. Use `npm ci` as the build command and `npm start` as the start command. The server listens on Render's `PORT` environment variable and supports WebSockets on the same address. Run one instance: rooms are stored in that instance's memory and are not shared across instances.

## Publish local play with GitHub Pages

1. Push this repository to GitHub.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **GitHub Actions**. The included Pages workflow publishes pushes to `main` and refreshes the public artwork copies.
4. GitHub Pages will show the published URL in the Pages settings. GitHub Pages does not run the room server, so online lobbies require the Render deployment instead.