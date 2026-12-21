# Mythos

Mythos is a browser game prototype with a tactical board-game loop built around movement and six-sided dice duels. Local play works without a server; online rooms use the included Node server.

## Play locally

Open `index.html` in a browser for local two-player play. For online rooms, install Node.js 20 or newer, run `npm ci`, then run `npm start` and open `http://localhost:3000`.

The main menu offers local match modes, the team builder, profile, online lobby, and a field guide. In the Battle Commander theme, a saved profile appears in the Deploy to Battle panel; select it to edit. New profile names are limited to 20 characters; older saved names remain available until edited. Choose a local mode and **Start match** to enter the battlefield. Use **Main menu** and **Return to match** to move between the menu and an ongoing match; returning to the menu does not pause it.

## Art direction

The Battle Commander theme is enabled by default and isolated in `commander-theme.css`. Remove `commander-theme` from the `<body>` class in `index.html` to restore the previous interface; add it back to re-enable the theme. The menu features a random Mythos on each visit: use the arrows to browse the roster and select the Mythos to inspect it in the team builder without changing a team. The team builder also has a **Browse Mythos** button for this read-only catalog. The menu cycles randomly through `orig`-numbered PNGs in `assets/backgrounds/`; the battlefield retains its existing biome backgrounds. New backgrounds are discovered automatically by the server and when GitHub Pages builds. For direct `file://` play, run `npm run backgrounds` after adding or removing images to refresh the local list. The battlefield's top-bar icons open the win conditions and squad menus. The squad menu lets you review your team's current stats and abilities before selecting a Mythos to deploy or move. Ability effects are not active yet. Reduced-motion settings disable the landscape rotation and particle animations.

## Objectives and mana

- The four deploy tiles and the center tile are objectives. A player's points at an objective are their Mythos on or adjacent to it plus permanent points earned by damaging it (objectives have 3 defense dice). The player with the most points controls it; ties keep the current controller.
- At the start of your turn you gain 1 mana while at least one of your two home objectives is not occupied by an opposing Mythos, plus 1 more if you control the center objective. You gain nothing while you have no Mythos on the board. Player 2 starts with 1 mana. Reaching 30 mana wins; reaching the opposing goal or defeating every rival still wins.
- You can always deploy to your own side's two tiles; other objectives (including the center) need your control, and occupied tiles cannot be deployed to.
- After moving or deploying, a Mythos can attack the unoccupied center objective in range. A damaging attack adds one permanent point there.

## Live Mythos stats

Mythos stats and ability names come straight from the [Mythos Realms Google Sheet](https://docs.google.com/spreadsheets/d/1S3fSQR-i-sxILwAlXhNDKQAJgQ7Kpgm_5P4pXBn_tdY) (tabs `Mythos` and `Abilities`). The browser and the server read it live (the server re-reads it every 30 seconds), so edits show up without a deploy. The sheet must be shared as "Anyone with the link can view".

- HP, ATK Dice, DEF Dice and Speed map to health, attack dice, defense dice and move. Melee, Ranged and Magic are checkboxes: checked types share the attack dice evenly (both Ranged and Magic means half each), and with none checked every die is melee. Custom teams cannot change stats.
- If the Mythos tab has a `Live Status` (or `Status`) column, only rows set to `live` are used; `hidden` or blank rows are left out. Rows with Play Style `Token`, missing stats, or no matching artwork are not drafted. Artwork is matched by name against `assets/monsters`; a typo of up to two letters is tolerated.
- The Signature Ability and Ability 2–5 columns form each Mythos's ability pool (names and costs only for now). Each Mythos on a team takes two abilities from its pool; random teams roll two.
- If the sheet can't be reached, the last good copy (or the built-in roster) is used.
- Mythos portrait and button colors follow the text colors in the sheet's Biome column; multiple colored biomes blend together. If formatting cannot be loaded, the last available colors are retained for the session.

## Profiles and online rooms

- Use **Profile** to choose a player name and character portrait. Profiles are stored only in the current browser and are not authenticated accounts.
- Use **Teams** (or **Build my team** in Profile) to build a team of six Mythos for each local player. Teams start empty; add Mythos and save incomplete drafts as needed. Browse the illustrated Mythos list and pick each Mythos and two abilities from that Mythos's ability pool. Stats are locked to the sheet, and abilities have no effects yet. Duplicate Mythos are allowed.
- On the main menu, choose a local match mode and **Start match**. Saved-team matches require both local teams; versus AI can use a random team or Player 1's saved team. Team edits apply to the next match; local profiles and teams remain in the browser.
- For online rooms, each browser's Player 1 team is its owner's team. The host chooses random or saved teams when creating the room. Each player must save a complete six-Mythos team before creating or joining a saved-team room. Random rooms do not require a saved team.
- Open **Online lobby**, create a room, and share its six-character code. The other player enters that code in their lobby; the host starts the match using their current map. The battlefield opens automatically when the match starts.
- Both players must use the same hosted server. The server validates turns and resolves duels. If a player disconnects, the match pauses and their browser automatically attempts to reconnect using a private local seat token. A seat is reserved for 15 minutes; intentionally leaving or letting that reservation expire ends the match. Rooms are held in memory and do not survive server restarts.
- Profiles and saved map seeds are stored separately for each browser and site address. A profile saved while opening the file locally does not automatically transfer to the hosted site.
- Artwork is maintained in `.github/workflows/Assets/2D` for portraits, tiles, backgrounds, and UI. Available Mythos artwork is in `assets/monsters/Used`; files in `Unused` are not in the roster. Refresh after editing an image, and deploy changes to update the hosted site.
- Keep existing image filenames when replacing artwork. Update `characters.js` for selectable player portraits, and `mythos-data.js` for the Mythos catalog and future per-Mythos baseline stats. Each catalog entry can supply baseline overrides as its third element.
- Baselines currently use shared placeholders: 2 HP, 2 movement, 2 defense dice and 3 melee dice. For example, an entry may later use `[1, "Dum Roc", { health: 3, dice: ["magic", "magic", "ranged"] }]` to override only those values.

## Rules in this prototype

- Two players take alternating turns. Inspect any Mythos to view its stats, then choose Move or Deploy for one of your own Mythos and select a highlighted tile.
- Legends move between adjacent hexes up to their movement value. They cannot pass through other legends.
- After moving or deploying, if an opponent is adjacent or within ranged-die range, the Mythos may attack or end the turn. It cannot move again during that decision.
- Target an opposing Mythos to attack from the last adjacent hex along the path. A Mythos with ranged dice can instead attack from two hexes away without moving; other units do not block ranged attacks.
- Random teams use each Mythos's live roster stats when available; the built-in offline fallback rolls 2 or 3 HP, 3 to 6 attack dice, 2 to 5 defense dice, and movement of 2 or 3. Fallback attack dice share one randomly chosen type, with a 5% chance that a random minority use a different type. Saved teams use their Mythos's locked roster stats. The attacker rolls only attack dice; the defender rolls only defense dice and does not counterattack. Melee and magic work only adjacent; ranged works at one or two hexes.
- Melee faces are two misses, three 1-damage hits and one 2-damage hit. Ranged faces are two misses, two half hits, one 1-damage hit and one 2-damage hit. Magic faces are three misses and three 1-damage hits. Defense faces are three misses and three blocks.
- Each block cancels one opposing melee or ranged hit die, highest potential damage first; magic ignores blocks. After blocks, each pair of ranged half hits deals 1 damage, with an unpaired half dealing none. Ranged damage doubles against a Mythos with any melee attack dice, and melee damage doubles against one with any magic attack dice; the ranged half hits are paired before doubling. Magic has no extra damage against ranged.
- A Mythos is removed when its HP reaches zero.
- Reach the opposing gate or remove all opposing legends to win.
- Use the circular-arrow button to restart the match.
- In local AI matches, the opponent may favor defense, a goal rush, or mana control. It watches the mana race, contests the center when needed, and protects its goal from nearby threats.

## Map seeds

Each new match generates a new map and name, with mirrored side-to-side or corner-to-corner goals and spawns and a neutral objective on the middle axis. Corner bases have one spawn along each adjoining edge. Open **Map Seed** to save the current map in your browser, or enter a seed and choose **Load** to recreate it. New seeds use the `v6-` prefix; `v3-`, `v4-`, and `v5-` maps retain their original shapes, terrain, and objective positions, while older `v2-` and eight-character seeds retain their terrain and name but use the balanced base shape without the four extra edge hexes. Saved maps stay in that browser; the URL also contains the seed for bookmarking or sharing. Mythos and stats are randomized independently of the map seed.

## Deploy to Render

Create a Render **Web Service** from this repository. Use `npm ci` as the build command and `npm start` as the start command. The server listens on Render's `PORT` environment variable and supports WebSockets on the same address. Run one instance: rooms are stored in that instance's memory and are not shared across instances.

## Publish local play with GitHub Pages

1. Push this repository to GitHub.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **GitHub Actions**. The included Pages workflow publishes pushes to `main` and refreshes the public artwork copies.
4. GitHub Pages will show the published URL in the Pages settings. GitHub Pages does not run the room server, so online lobbies require the Render deployment instead.