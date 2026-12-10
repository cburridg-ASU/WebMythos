# Mythos

Mythos is a browser game prototype with a tactical board-game loop built around movement and six-sided dice duels. Local play works without a server; online rooms use the included Node server.

## Play locally

Open `index.html` in a browser for local two-player play. For online rooms, install Node.js 20 or newer, run `npm ci`, then run `npm start` and open `http://localhost:3000`.

## Profiles and online rooms

- Use **Profile** to choose a player name and character portrait. Profiles are stored only in the current browser and are not authenticated accounts.
- Open **Lobby**, create a room, and share its six-character code. The other player enters that code in their lobby; the host starts the match using their current map.
- Both players must use the same hosted server. The server validates turns and resolves duels. If a player disconnects, the match pauses and their browser automatically attempts to reconnect using a private local seat token. A seat is reserved for 15 minutes; intentionally leaving or letting that reservation expire ends the match. Rooms are held in memory and do not survive server restarts.
- Profiles and saved map seeds are stored separately for each browser and site address. A profile saved while opening the file locally does not automatically transfer to the hosted site.
- Artwork is maintained in `.github/workflows/Assets/2D`: use `Characters` for portraits, `Mythos` for units, `Board` for tiles, `Background` for biome scenes, and `Web` for the cardback and site logo. Opening the HTML directly and running the server both use these originals. GitHub Pages copies them into the public asset folders during deployment. Refresh the browser after editing an image, and deploy changes to update the hosted site.
- Keep existing image filenames when replacing artwork. Adding or removing selectable portraits or Mythos also requires updating the corresponding lists in the game code.

## Rules in this prototype

- Two players take alternating turns. Inspect any Mythos to view its stats, then choose Move or Deploy for one of your own Mythos and select a highlighted tile.
- Legends move between adjacent hexes up to their movement value. They cannot pass through other legends.
- After moving, if an opponent is adjacent or within ranged-die range, the moved Mythos may attack or end the turn. It cannot move again during that decision.
- Target an opposing Mythos to attack from the last adjacent hex along the path. A Mythos with ranged dice can instead attack from two hexes away without moving; other units do not block ranged attacks.
- Each Mythos starts with 2 to 5 HP, 2 to 6 random dice, and movement of 2 or 3. Both sides roll all assigned dice; the defender rolls one extra defense die. Melee and magic dice only work adjacent, while ranged dice work at one or two hexes.
- Each die has six faces: melee has four melee hits, one block, and one miss; ranged has three ranged hits, one block, and two misses; magic has three magic hits and three misses; defense has three blocks and three misses.
- Opposing results cancel one-for-one in this order: magic against block, magic against ranged, ranged against melee, melee against magic, block against melee, then block against ranged. Misses and out-of-range dice are discarded. Each remaining attack deals one damage to the other side simultaneously.
- A Mythos is removed when its HP reaches zero. If both sides lose their final Mythos in the same combat, the match is a draw.
- Reach the opposing gate or remove all opposing legends to win.
- Use the circular-arrow button to restart the match.

## Map seeds

Each new match generates a new map and name. Open **Map Seed** to save the current map in your browser, or enter a seed and choose **Load** to recreate it. New seeds use the `v2-` prefix; older eight-character seeds remain supported. Saved maps stay in that browser; the URL also contains the seed for bookmarking or sharing. Mythos and stats are randomized independently of the map seed.

## Deploy to Render

Create a Render **Web Service** from this repository. Use `npm ci` as the build command and `npm start` as the start command. The server listens on Render's `PORT` environment variable and supports WebSockets on the same address. Run one instance: rooms are stored in that instance's memory and are not shared across instances.

## Publish local play with GitHub Pages

1. Push this repository to GitHub.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **GitHub Actions**. The included Pages workflow publishes pushes to `main` and refreshes the public artwork copies.
4. GitHub Pages will show the published URL in the Pages settings. GitHub Pages does not run the room server, so online lobbies require the Render deployment instead.