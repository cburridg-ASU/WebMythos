const MythosData = (() => {
  const catalog = [];
  const types = ["melee", "ranged", "magic"];
  const teamSize = 6;
  const limits = { attack: [2, 8], defense: [2, 8], health: [2, 5], move: [1, 3] };

  // Live stats: the Google Sheet below is the source of truth. It is read at runtime, so edits show up without a deploy.
  // The sheet must be shared as "Anyone with the link can view".
  const SHEET_ID = "1S3fSQR-i-sxILwAlXhNDKQAJgQ7Kpgm_5P4pXBn_tdY";
  const CACHE_KEY = "mythos.liveCatalog.v2";
  const sheetUrl = (tab) => `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  const formattedSheetUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/htmlview/sheet?headers=true&gid=0`;
  // Artwork index, as "number+name" per file; the sheet has no art numbers, so Mythos are matched to art by name.
  const art = {
    Used: "1Dum Roc|2Hyemire|3Tatsu|4Stagger|5Leawi|8Crystoderm|11Runactanid|17Sherm|18Devouworm|19Barbearian|27Foliodile|28Ramberg|32Suraxu|33Armordillo|35Boanoko|37Geckodon|38Shiverine|44Turborus|45Iglortoise|47Topaz|50Spine|51Denferno|54Polyp|55Static Imp|56Necross|63Layer 118|71Fiasco|72Yaga|74Slab|75King Krill|85Saber Stegosaur|86Baroosa|88Sirius|89Mantark|94Graviter|96Dragoon Magi|97Elcian|100Hydrake|103Kash|107Akontista",
    Unused: "6Workabee|7Hivory|9Guish|10Golouper|12Bullush|13Gnatini|14Willowidow|15Shroomling|16Shroom Brute|20Treecoy|21Grimic|22Orcaboom|23Primed Orcaboom|24Rotten Dullberry|25Vermis The Foul|26Dusk Howl|29Styx|30Potatoad|31Tomatoad|34Rodenizen|36Percula|39Ogrinn|40Enlightened Ogrinn|41Pawnguin|42Queenguin|43Emporice|46Tornubus|48Day Boris|49Night Boris|52Membrain|53Mastermind|57Scourgeon|58Eggling|59Theagle|60Flariot|61Iceopod|62Snolipoli|64Gillblin|65Commander Shork|66Fluffle|67Nix|68Belloom|69Belloss|70Bellorum|73Clawoseum|76Porque|77Tormand|78Acolite|79Pyrage|80Wizzap|81Shamud|82Chillock|83Icicle Imp|84Frenzied Icicle Imp|87Glastreorb|90Roachen|91Grimbly|92Pharoar|93Skoul|95Shimmering Welp|98Bwobble|99Loch|101Raptear|102Warrex|104Glizzard|105Greyvern|106Daxagon|108Uriah|109Limbo|110Tsunamitan|111Eclipsitan|112Oakitan|113Territan|114Frostitan|115Magmitan|116Oblivitan",
  };
  const listeners = new Set();
  let source = "unavailable";
  let lastError = null;
  let abilityList = [];
  let lastRefresh = 0;
  let inflight = null;
  let biomeColors = new Map();
  let cachedCatalog = null;

  function normalize(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function parseBiomeColors(html, Parser = globalThis.DOMParser) {
    const styles = new Map();
    for (const match of html.matchAll(/\.([a-z]\w*)\s*\{([^}]*)\}/gi)) {
      const color = match[2].match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})(?=\s*(?:;|$))/i);
      if (color) styles.set(match[1], color[1].toLowerCase());
    }
    const tables = [...html.matchAll(/<table\b[^>]*class="[^"]*\bwaffle\b[^"]*"[^>]*>[\s\S]*?<\/table>/gi)]
      .map((match) => match[0].replace(/<img\b[^>]*>/gi, "").replace(/<svg\b[\s\S]*?<\/svg>/gi, "")).join("");
    const document = new Parser().parseFromString(tables, "text/html");
    const rows = [...document.querySelectorAll("table.waffle tr")];
    const cellsFor = (row) => [...row.querySelectorAll(":scope > td")].filter((cell) => !cell.classList.contains("freezebar-cell"));
    const header = rows.find((row) => cellsFor(row).some((cell) => normalize(cell.textContent) === "biome"));
    if (!header) throw new Error("The formatted Mythos sheet is missing its biome column.");
    const headings = cellsFor(header).map((cell) => normalize(cell.textContent));
    const nameColumn = headings.findIndex((heading) => heading === "mythosname");
    const biomeColumn = headings.indexOf("biome");
    if (nameColumn < 0) throw new Error("The formatted Mythos sheet is missing its name column.");
    const result = new Map();
    for (const row of rows.slice(rows.indexOf(header) + 1)) {
      const cells = cellsFor(row);
      const name = cells[nameColumn]?.textContent.trim().replace(/^\d+\s*\.\s*/, "");
      const biome = cells[biomeColumn];
      if (!name || !biome?.textContent.trim()) continue;
      const fragments = [];
      function collect(node, inherited) {
        if (node.nodeType === 3) {
          fragments.push({ text: node.textContent, color: inherited });
          return;
        }
        if (node.nodeType !== 1) return;
        const inline = (node.getAttribute("style") || "").match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})(?=\s*(?:;|$))/i);
        const color = inline?.[1].toLowerCase() || [...node.classList].map((name) => styles.get(name)).find(Boolean) || inherited;
        node.childNodes.forEach((child) => collect(child, color));
      }
      collect(biome, null);
      const text = fragments.map((fragment) => fragment.text).join("");
      const darkerRanges = [...text.matchAll(/\b(?:woodlands|ocean)\b/gi)].map((match) => [match.index, match.index + match[0].length]);
      const colors = [];
      let offset = 0;
      for (const fragment of fragments) {
        for (let index = 0; index < fragment.text.length; index += 1) {
          if (!fragment.color || !/[\p{L}\p{N}]/u.test(fragment.text[index])) continue;
          const darker = darkerRanges.some(([start, end]) => offset + index >= start && offset + index < end);
          const color = darker ? mixColors(fragment.color, "#000000", 0.15) : fragment.color;
          if (!colors.includes(color)) colors.push(color);
        }
        offset += fragment.text.length;
      }
      if (colors.length) result.set(normalize(name), colors);
    }
    if (!result.size) throw new Error("No biome text colors were found in the formatted Mythos sheet.");
    return result;
  }

  function mixColors(first, second, amount) {
    const components = (color) => {
      const hex = color.slice(1);
      const full = hex.length === 3 ? [...hex].map((digit) => digit + digit).join("") : hex;
      return [0, 2, 4].map((index) => Number.parseInt(full.slice(index, index + 2), 16));
    };
    const start = components(first);
    const end = components(second);
    return `#${start.map((channel, index) => Math.round(channel + (end[index] - channel) * amount).toString(16).padStart(2, "0")).join("")}`;
  }

  function biomePattern(colors, biome = "") {
    if (!colors?.length) return "";
    if (colors.length === 1) {
      const base = colors[0];
      const line = mixColors(base, /\b(?:desert|glacial|skylands)\b/i.test(biome) ? "#000000" : "#ffffff", 0.25);
      return `linear-gradient(135deg, ${base} 0% 29%, ${line} 29% 30.5%, ${base} 30.5% 48.5%, ${line} 48.5% 51.5%, ${base} 51.5% 69.5%, ${line} 69.5% 71%, ${base} 71% 100%)`;
    }
    const stops = [`${colors[0]} 0%`];
    for (let index = 1; index < colors.length; index += 1) {
      const boundary = 100 * index / colors.length;
      const halfWidth = Math.min(1, 25 / colors.length);
      const before = Number((boundary - halfWidth).toFixed(3));
      const after = Number((boundary + halfWidth).toFixed(3));
      const divider = mixColors(colors[index - 1], colors[index], 0.5);
      stops.push(`${colors[index - 1]} ${before}%`, `${divider} ${before}%`, `${divider} ${after}%`, `${colors[index]} ${after}%`);
    }
    stops.push(`${colors[colors.length - 1]} 100%`);
    return `linear-gradient(135deg, ${stops.join(", ")})`;
  }

  function biomeBackground(mythos) {
    const item = catalog.find((entry) => entry.id === (mythos.mythosId || mythos.id)) || mythos;
    const colors = biomeColors.get(normalize(item.name || ""));
    return biomePattern(colors, item.biome);
  }

  function paintBiome(element, mythos) {
    element.dataset.mythosBiomeId = mythos.mythosId || mythos.id;
    const background = biomeBackground(mythos);
    if (background) element.style.setProperty("--mythos-biome", background);
    else element.style.removeProperty("--mythos-biome");
    element.classList.toggle("has-mythos-biome", Boolean(background));
  }

  function repaintBiomes(root = document) {
    root.querySelectorAll("[data-mythos-biome-id]").forEach((element) => paintBiome(element, { mythosId: element.dataset.mythosBiomeId }));
  }

  const artFiles = Object.entries(art).flatMap(([folder, list]) => list.split("|").map((entry) => {
    const [, id, name] = entry.match(/^(\d+)(.*)$/);
    return { id, name, folder, key: normalize(name) };
  }));

  function distance(first, second) {
    let row = Array.from({ length: second.length + 1 }, (_, index) => index);
    for (let i = 1; i <= first.length; i += 1) {
      const next = [i];
      for (let j = 1; j <= second.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (first[i - 1] === second[j - 1] ? 0 : 1));
      row = next;
    }
    return row[second.length];
  }

  // Exact name match first; otherwise the closest name within two edits, so small typos in the sheet still find their art.
  function findArt(name) {
    const key = normalize(name);
    const exact = artFiles.find((file) => file.key === key);
    if (exact || key.length < 4) return exact || null;
    const scored = artFiles.map((file) => ({ file, score: distance(key, file.key) })).sort((first, second) => first.score - second.score);
    return scored[0].score <= 2 && scored[0].score < (scored[1]?.score ?? 99) ? scored[0].file : null;
  }

  function parseCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (quoted) {
        if (char === '"' && text[index + 1] === '"') { cell += '"'; index += 1; }
        else if (char === '"') quoted = false;
        else cell += char;
      } else if (char === '"') quoted = true;
      else if (char === ",") { row.push(cell); cell = ""; }
      else if (char === "\n" || char === "\r") {
        if (char === "\r" && text[index + 1] === "\n") index += 1;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else cell += char;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  // Melee, Ranged and Magic are checkboxes. Checked types share the attack dice evenly; with none checked every die is melee.
  function isChecked(value) {
    return /^(true|yes|y|x|✓|✔|☑)$/i.test(value) || Number(value) > 0;
  }

  function diceFor(count, checked) {
    const kinds = ["melee", "ranged", "magic"].filter((kind) => checked[kind]);
    if (!kinds.length) kinds.push("melee");
    const order = ["ranged", "magic", "melee"].filter((kind) => kinds.includes(kind));
    return Array.from({ length: count }, (unused, index) => order[Math.floor(index * order.length / count)]);
  }

  const clamp = (value, [min, max]) => Math.min(max, Math.max(min, value));
  const whole = (value) => {
    const number = Math.round(Number.parseFloat(value));
    return Number.isFinite(number) ? number : null;
  };

  // "(Mana 3 ability) Name - effect" -> the type in brackets becomes the ability cost/category the rules engine checks.
  function abilityCategory(type) {
    const text = String(type || "").toLowerCase();
    const mana = text.match(/mana\s*(\d+)|(\d+)\s*mana/);
    if (mana) return `${mana[1] || mana[2]} mana`;
    if (/movement/.test(text)) return "Movement";
    if (/charge/.test(text)) return "Charge";
    if (/active|action/.test(text)) return "Action";
    return "Passive";
  }

  // Cells holding only a name carry no definition yet and are ignored.
  function parseAbility(text) {
    const trimmed = String(text || "").replace(/\s+/g, " ").trim();
    const match = trimmed.match(/^(?:\(([^)]*)\)\s*)?(.+?)\s*-\s+(.+)$/);
    if (!match) {
      // Porplode's death blast has no name on the sheet.
      const blast = trimmed.match(/^\(passive\)\s*(when this mythos is defeated, .+)$/i);
      return blast ? { name: "Explosion", text: blast[1], cost: "Passive" } : null;
    }
    return { name: match[2].trim().slice(0, 80), text: match[3].trim(), cost: abilityCategory(match[1]) };
  }

  // Builds playable catalog entries from the Mythos tab. Tokens and rows without art or stats are skipped.
  function buildCatalog(mythosRows) {
    const list = [];
    const warnings = [];
    const [header = [], ...body] = mythosRows;
    const find = (...labels) => header.findIndex((cell) => labels.some((label) => normalize(cell).startsWith(label)));
    const columns = {
      name: find("mythosname", "name"), image: find("image"), description: find("description"), tags: find("tags"), biome: find("biome"),
      health: find("hp"), attack: find("atkdice", "atk"), defense: find("defdice", "def"), melee: find("melee"), magic: find("magic"), ranged: find("ranged"),
      move: find("speed"), status: find("livestatus", "status", "live"), style: find("playstyle"),
    };
    if (columns.status < 0) throw new Error("The Mythos sheet is missing its Live Status column.");
    if ([columns.name, columns.health, columns.attack, columns.defense, columns.move].some((index) => index < 0)) {
      throw new Error("The Mythos sheet is missing required name or stats columns.");
    }
    // The signature ability and every Ability N column form this Mythos' pool; players pick two from it.
    const abilityColumns = header.map((cell, index) => (/^(signiture|signature)?ability\d*$/.test(normalize(cell)) ? index : -1)).filter((index) => index >= 0);
    const built = [];
    const skipped = [];
    for (const row of body) {
      const cell = (index) => (index >= 0 ? String(row[index] ?? "").trim() : "");
      const name = cell(columns.name).replace(/^\d+\s*\.\s*/, "").trim();
      const style = cell(columns.style);
      const health = whole(cell(columns.health));
      const attack = whole(cell(columns.attack));
      const defense = whole(cell(columns.defense));
      const move = whole(cell(columns.move));
      if (!name) continue;
      if (normalize(cell(columns.status)) !== "live") { skipped.push(`${name}: status is "${cell(columns.status)}"`); continue; }
      if (/token/i.test(style)) continue;
      if ([health, attack, defense, move].some((value) => value === null)) { skipped.push(`${name}: missing HP/ATK/DEF/Speed number`); continue; }
      const number = Number.parseInt(cell(columns.name).match(/^(\d+)\s*\./)?.[1], 10);
      // Sheet numbers drift from art file numbers, so the name wins; the number covers renamed Mythos.
      const file = findArt(name) || artFiles.find((item) => Number(item.id) === number);
      const custom = cell(columns.image);
      const image = /^(https?:\/\/|assets\/)/.test(custom) ? custom : file && `assets/monsters/${file.folder}/${file.id}${file.name}_Idle.png`;
      if (!image) { skipped.push(`${name}: no matching artwork`); continue; }
      // The id stays the sheet number so saved decks survive artwork changes.
      const id = Number.isInteger(number) ? String(number) : file ? file.id : normalize(name);
      if (built.some((item) => item.id === id)) { skipped.push(`${name}: duplicate of an earlier row`); continue; }
      const count = clamp(attack, limits.attack);
      const dice = diceFor(count, { melee: isChecked(cell(columns.melee)), ranged: isChecked(cell(columns.ranged)), magic: isChecked(cell(columns.magic)) });
      const abilities = [];
      for (const index of abilityColumns) {
        const ability = parseAbility(cell(index));
        if (!ability || abilities.some((item) => normalize(item.name) === normalize(ability.name))) continue;
        abilities.push(ability);
        if (!list.some((item) => normalize(item.name) === normalize(ability.name))) list.push({ ...ability });
      }
      built.push({
        id, name, image, fromSheet: true,
        description: cell(columns.description), tags: cell(columns.tags).split(/[\s,]+/).filter(Boolean), biome: cell(columns.biome), playStyle: style,
        abilities,
        baseStats: {
          health: clamp(health, limits.health), move: clamp(move, limits.move), defenseDice: clamp(defense, limits.defense),
          dice,
        },
      });
    }
    // Day Boris is not a deck card: it is the token form Boris swaps into outside the Darklands.
    const hasNamed = (item, name) => item.abilities.some((ability) => normalize(ability.name) === name);
    const night = built.find((item) => hasNamed(item, "daylight"));
    const day = built.find((item) => hasNamed(item, "fullmoon"));
    if (night && day) {
      night.alternate = day;
      built.splice(built.indexOf(day), 1);
    }
    return { catalog: built, abilities: list, skipped, warnings };
  }

  async function download(tab, fetcher) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller && setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetcher(sheetUrl(tab), { cache: "no-store", signal: controller?.signal });
      if (!response.ok) throw new Error(`Sheet ${tab} returned ${response.status}`);
      return parseCsv(await response.text());
    } finally {
      clearTimeout(timer);
    }
  }

  async function downloadBiomeColors(fetcher) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller && setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetcher(formattedSheetUrl, { cache: "no-store", signal: controller?.signal });
      if (!response.ok) throw new Error(`Formatted Mythos sheet returned ${response.status}`);
      return parseBiomeColors(await response.text());
    } finally {
      clearTimeout(timer);
    }
  }

  function saveCache(mythosRows) {
    try {
      if (typeof localStorage === "undefined") return;
      const status = mythosRows[0].findIndex((cell) => /^(livestatus|status|live)/.test(normalize(cell)));
      const liveRows = mythosRows.filter((row, index) => index === 0 || normalize(row[status] || "") === "live");
      localStorage.setItem(CACHE_KEY, JSON.stringify({ mythosRows: liveRows, colors: [...biomeColors] }));
    } catch (error) {
      console.warn("Could not save the live Mythos roster for offline use.", error);
    }
  }

  function restoreCache() {
    try {
      if (typeof localStorage === "undefined") return;
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (!cached) return;
      const built = buildCatalog(cached.mythosRows);
      const colors = Array.isArray(cached.colors) ? new Map(cached.colors) : new Map();
      cachedCatalog = built;
      biomeColors = colors;
    } catch (error) {
      console.warn("Could not restore the cached live Mythos roster.", error);
    }
  }

  // Swaps the catalog in place with the latest sheet data; a failed refresh retains the last successful roster.
  function refresh({ maxAge = 0, fetcher = globalThis.fetch } = {}) {
    if (inflight) return inflight;
    if (maxAge && Date.now() - lastRefresh < maxAge) return Promise.resolve(false);
    inflight = (async () => {
      try {
        const colorRequest = typeof DOMParser === "undefined" ? Promise.resolve(null) : downloadBiomeColors(fetcher).catch((error) => {
          console.warn("Could not load Mythos biome colors; retaining the previous colors.", error);
          return null;
        });
        const mythosRows = await download("Mythos", fetcher);
        const built = buildCatalog(mythosRows);
        if (built.skipped.length) console.warn("Mythos sheet rows not used:\n" + built.skipped.join("\n"));
        if (built.warnings.length) console.warn("Mythos ability definitions:\n" + built.warnings.join("\n"));
        catalog.splice(0, catalog.length, ...built.catalog);
        abilityList = built.abilities;
        source = "sheet";
        lastError = null;
        lastRefresh = Date.now();
        cachedCatalog = null;
        saveCache(mythosRows);
        listeners.forEach((listener) => listener());
        // Biome colors come from a much heavier page, so they apply when ready instead of holding up the roster.
        colorRequest.then((colors) => {
          if (!colors) return;
          biomeColors = colors;
          saveCache(mythosRows);
          listeners.forEach((listener) => listener());
        });
        return true;
      } catch (error) {
        lastError = error;
        console.warn("Could not load the live Mythos roster; retaining the last available roster.", error);
        if (source === "unavailable" && cachedCatalog) {
          catalog.splice(0, catalog.length, ...cachedCatalog.catalog);
          abilityList = cachedCatalog.abilities;
          source = "cache";
          cachedCatalog = null;
          listeners.forEach((listener) => listener());
        }
        return false;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  // Shows the last saved roster immediately so the app is usable while the live sheet loads.
  function useCached() {
    if (source !== "unavailable" || !cachedCatalog) return false;
    catalog.splice(0, catalog.length, ...cachedCatalog.catalog);
    abilityList = cachedCatalog.abilities;
    source = "cache";
    cachedCatalog = null;
    listeners.forEach((listener) => listener());
    return true;
  }

  function onUpdate(listener) {
    listeners.add(listener);
  }

  const abilityPicks = 2;

  function validDraft(team) {
    return Array.isArray(team) && team.length <= teamSize && team.every((member) =>
      member && typeof member === "object" && catalog.some((item) => item.id === member.mythosId)
      && (member.abilities === undefined || (Array.isArray(member.abilities) && member.abilities.length <= abilityPicks
      && member.abilities.every((name, index) => typeof name === "string" && name.length <= 80 && (!name || member.abilities.indexOf(name) === index))))
    );
  }

  function validTeam(team) {
    return validDraft(team) && team.length === teamSize;
  }

  function randomTeam(previous, random = Math.random) {
    if (!Array.isArray(previous)) throw new Error("Cannot replace an invalid team draft.");
    if (!catalog.length) throw new Error("No live Mythos are available.");
    const result = [];
    let remaining = catalog.filter((mythos) => !previous.some((member) => member.mythosId === mythos.id));
    let fallback = catalog.filter((mythos) => previous.some((member) => member.mythosId === mythos.id));
    while (result.length < teamSize) {
      if (!remaining.length) {
        remaining = fallback.length ? fallback : [...catalog];
        fallback = [];
      }
      const mythos = remaining.splice(Math.floor(random() * remaining.length), 1)[0];
      result.push({ mythosId: mythos.id });
    }
    return result;
  }

  function makeUnit(member, player, index) {
    const mythos = catalog.find((item) => item.id === member.mythosId);
    const stats = mythos.baseStats;
    return {
      name: mythos.name, image: mythos.image, mythosId: mythos.id, biome: mythos.biome, tags: [...(mythos.tags || [])],
      player, id: `mythos-${player}-${index}`, move: stats.move,
      health: stats.health, maxHealth: stats.health, dice: [...stats.dice],
      defenseDice: stats.defenseDice, abilities: (mythos.abilities || []).map((ability) => ({ ...ability })),
      bobDuration: 2.4 + Math.random() * 2, bobDelay: -Math.random() * 4,
      alive: true, x: null, y: null, location: null,
      ...(mythos.alternate ? { alternate: formOf(mythos.alternate) } : {}),
    };
  }

  function formOf(mythos) {
    const stats = mythos.baseStats;
    return {
      name: mythos.name, image: mythos.image, biome: mythos.biome, tags: [...(mythos.tags || [])], move: stats.move,
      maxHealth: stats.health, dice: [...stats.dice], defenseDice: stats.defenseDice,
      abilities: (mythos.abilities || []).map((ability) => ({ ...ability })),
    };
  }

  // A unit with the Mythos' own sheet stats and assigned abilities, for random teams.
  function makeBaseUnit(mythos, player, index) {
    return makeUnit({ mythosId: mythos.id }, player, index);
  }

  restoreCache();
  return { catalog, types, teamSize, abilityPicks, limits, validDraft, validTeam, randomTeam, makeUnit, makeBaseUnit, refresh, useCached, onUpdate, parseCsv, buildCatalog, parseBiomeColors, biomePattern, biomeBackground, paintBiome, repaintBiomes, mythosRef: (id) => `mythos:${id}`, unitRef: (id) => `unit:${id}`, artworkId: (name) => findArt(name)?.id || null, get source() { return source; }, get lastError() { return lastError; }, get abilities() { return abilityList; } };
})();

if (typeof module !== "undefined") module.exports = MythosData;
