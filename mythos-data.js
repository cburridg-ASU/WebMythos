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

  // Live stats: the Google Sheet below is the source of truth. It is read at runtime, so edits show up without a deploy.
  // The sheet must be shared as "Anyone with the link can view". The built-in catalog above is only an offline fallback.
  const SHEET_ID = "1S3fSQR-i-sxILwAlXhNDKQAJgQ7Kpgm_5P4pXBn_tdY";
  const sheetUrl = (tab) => `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`;
  const formattedSheetUrl = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/htmlview/sheet?headers=true&gid=0`;
  // Artwork index, as "number+name" per file; the sheet has no art numbers, so Mythos are matched to art by name.
  const art = {
    Used: "1Dum Roc|2Hyemire|3Tatsu|4Stagger|5Leawi|8Crystoderm|11Runactanid|17Sherm|18Devouworm|19Barbearian|27Foliodile|28Ramberg|32Suraxu|33Armordillo|35Boanoko|37Geckodon|38Shiverine|44Turborus|45Iglortoise|47Topaz|50Spine|51Denferno|54Polyp|55Static Imp|56Necross|63Layer 118|71Fiasco|72Yaga|74Slab|75King Krill|85Saber Stegosaur|86Baroosa|88Sirius|89Mantark|94Graviter|96Dragoon Magi|97Elcian|100Hydrake|103Kash|107Akontista",
    Unused: "6Workabee|7Hivory|9Guish|10Golouper|12Bullush|13Gnatini|14Willowidow|15Shroomling|16Shroom Brute|20Treecoy|21Grimic|22Orcaboom|23Primed Orcaboom|24Rotten Dullberry|25Vermis The Foul|26Dusk Howl|29Styx|30Potatoad|31Tomatoad|34Rodenizen|36Percula|39Ogrinn|40Enlightened Ogrinn|41Pawnguin|42Queenguin|43Emporice|46Stratoise|48Day Boris|49Night Boris|52Membrain|53Mastermind|57Scourgeon|58Eggling|59Theagle|60Flariot|61Iceopod|62Snolipoli|64Gillblin|65Commander Shork|66Fluffle|67Nix|68Belloom|69Belloss|70Bellorum|73Clawoseum|76Porque|77Tormand|78Acolite|79Pyrage|80Wizzap|81Shamud|82Chillock|83Icicle Imp|84Frenzied Icicle Imp|87Glastreorb|90Roachen|91Grimbly|92Pharoar|93Skoul|95Shimmering Welp|98Bwobble|99Loch|101Raptear|102Warrex|104Glizzard|105Greyvern|106Daxagon|108Uriah|109Limbo|110Tsunamitan|111Eclipsitan|112Oakitan|113Territan|114Frostitan|115Magmitan|116Oblivitan",
  };
  const listeners = new Set();
  let source = "built-in";
  let abilityList = [];
  let lastRefresh = 0;
  let inflight = null;
  let biomeColors = new Map();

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
      const colors = [];
      function collect(node, inherited) {
        if (node.nodeType === 3) {
          if (node.textContent.trim() && inherited && !colors.includes(inherited)) colors.push(inherited);
          return;
        }
        if (node.nodeType !== 1) return;
        const inline = (node.getAttribute("style") || "").match(/(?:^|;)\s*color\s*:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})(?=\s*(?:;|$))/i);
        const color = inline?.[1].toLowerCase() || [...node.classList].map((name) => styles.get(name)).find(Boolean) || inherited;
        node.childNodes.forEach((child) => collect(child, color));
      }
      collect(biome, null);
      if (colors.length) result.set(normalize(name), colors);
    }
    if (!result.size) throw new Error("No biome text colors were found in the formatted Mythos sheet.");
    return result;
  }

  function biomeBackground(mythos) {
    const item = catalog.find((entry) => entry.id === (mythos.mythosId || mythos.id)) || mythos;
    const colors = biomeColors.get(normalize(item.name || ""));
    if (!colors?.length) return "";
    return `linear-gradient(135deg, ${colors.join(", ")}${colors.length === 1 ? `, ${colors[0]}` : ""})`;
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

  // Abilities are written "Name- effect text"; only the names matter until their effects are built.
  function parseAbility(text, costs) {
    const trimmed = String(text || "").replace(/\s+/g, " ").trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(.+?)\s*-\s+(.*)$/);
    const name = (match ? match[1] : trimmed).slice(0, 80);
    return { name, text: match ? match[2] : "", cost: costs.get(normalize(name)) || "" };
  }

  function parseAbilityTab(rows) {
    const [header = [], ...body] = rows;
    const column = (label) => header.findIndex((cell) => normalize(cell) === label);
    const nameColumn = Math.max(0, column("abilityname"));
    const costColumn = column("cost");
    const costs = new Map();
    const list = [];
    for (const row of body) {
      const ability = parseAbility(row[nameColumn], costs);
      if (!ability) continue;
      ability.cost = costColumn >= 0 ? String(row[costColumn] || "").trim() : "";
      costs.set(normalize(ability.name), ability.cost);
      list.push(ability);
    }
    return { costs, list };
  }

  // Builds playable catalog entries from the Mythos tab. Tokens and rows without art or stats are skipped.
  function buildCatalog(mythosRows, abilityRows) {
    const { costs, list } = parseAbilityTab(abilityRows);
    const [header = [], ...body] = mythosRows;
    const find = (...labels) => header.findIndex((cell) => labels.some((label) => normalize(cell).startsWith(label)));
    const columns = {
      name: find("mythosname", "name"), image: find("image"), description: find("description"), tags: find("tags"), biome: find("biome"),
      health: find("hp"), attack: find("atkdice", "atk"), defense: find("defdice", "def"), melee: find("melee"), magic: find("magic"), ranged: find("ranged"),
      move: find("speed"), status: find("livestatus", "status", "live"), style: find("playstyle"), signature: find("sign"),
    };
    const abilityColumns = [columns.signature, ...[2, 3, 4, 5].map((number) => find(`ability${number}`))].filter((index) => index >= 0);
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
      if (columns.status >= 0 && !normalize(cell(columns.status)).startsWith("live")) { skipped.push(`${name}: status is "${cell(columns.status)}"`); continue; }
      if (/token/i.test(style)) continue;
      if ([health, attack, defense, move].some((value) => value === null)) { skipped.push(`${name}: missing HP/ATK/DEF/Speed number`); continue; }
      const file = findArt(name);
      const custom = cell(columns.image);
      const image = /^(https?:\/\/|assets\/)/.test(custom) ? custom : file && `assets/monsters/${file.folder}/${file.id}${file.name}_Idle.png`;
      if (!image) { skipped.push(`${name}: no matching artwork`); continue; }
      const id = file ? file.id : normalize(name);
      if (built.some((item) => item.id === id)) { skipped.push(`${name}: duplicate of an earlier row`); continue; }
      const count = clamp(attack, limits.attack);
      const dice = diceFor(count, { melee: isChecked(cell(columns.melee)), ranged: isChecked(cell(columns.ranged)), magic: isChecked(cell(columns.magic)) });
      built.push({
        id, name, image, fromSheet: true,
        description: cell(columns.description), tags: cell(columns.tags).split(/[\s,]+/).filter(Boolean), biome: cell(columns.biome), playStyle: style,
        abilities: abilityColumns.map((index) => parseAbility(cell(index), costs)).filter(Boolean),
        baseStats: {
          health: clamp(health, limits.health), move: clamp(move, limits.move), defenseDice: clamp(defense, limits.defense),
          dice,
        },
      });
    }
    return { catalog: built, abilities: list, skipped };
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

  // Swaps the catalog in place with the latest sheet data. Resolves true when updated; on any failure the previous catalog is kept.
  function refresh({ maxAge = 0, fetcher = globalThis.fetch } = {}) {
    if (inflight) return inflight;
    if (maxAge && Date.now() - lastRefresh < maxAge) return Promise.resolve(false);
    inflight = (async () => {
      try {
        const colorRequest = typeof DOMParser === "undefined" ? Promise.resolve(null) : downloadBiomeColors(fetcher).catch((error) => {
          console.warn("Could not load Mythos biome colors; retaining the previous colors.", error);
          return null;
        });
        const [mythosRows, abilityRows, colors] = await Promise.all([download("Mythos", fetcher), download("Abilities", fetcher), colorRequest]);
        const built = buildCatalog(mythosRows, abilityRows);
        if (built.skipped.length) console.warn("Mythos sheet rows not used:\n" + built.skipped.join("\n"));
        if (built.catalog.length < teamSize * 2) return false;
        if (colors) biomeColors = colors;
        catalog.splice(0, catalog.length, ...built.catalog);
        abilityList = built.abilities;
        source = "sheet";
        lastRefresh = Date.now();
        listeners.forEach((listener) => listener());
        return true;
      } catch {
        return false;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  }

  function onUpdate(listener) {
    listeners.add(listener);
  }

  const abilityPicks = 2;

  function validDraft(team) {
    return Array.isArray(team) && team.length <= teamSize && team.every((member) =>
      member && typeof member === "object" && catalog.some((item) => item.id === member.mythosId)
      && (member.abilities === undefined || (Array.isArray(member.abilities) && member.abilities.length <= abilityPicks
      && member.abilities.every((name, index) => typeof name === "string" && name.length <= 80 && member.abilities.indexOf(name) === index)))
    );
  }

  function validTeam(team) {
    return validDraft(team) && team.length === teamSize;
  }

  // Picks must come from the Mythos' pool; any gaps are filled from the top of the pool.
  function chooseAbilities(mythos, picks = []) {
    const pool = mythos.abilities || [];
    const chosen = picks.map((name) => pool.find((ability) => ability.name === name)).filter((ability, index, list) => ability && list.indexOf(ability) === index);
    for (const ability of pool) if (chosen.length < abilityPicks && !chosen.includes(ability)) chosen.push(ability);
    return chosen.slice(0, abilityPicks);
  }

  function makeUnit(member, player, index) {
    const mythos = catalog.find((item) => item.id === member.mythosId);
    const stats = mythos.baseStats;
    return {
      name: mythos.name, image: mythos.image, mythosId: mythos.id,
      player, id: `mythos-${player}-${index}`, move: stats.move,
      health: stats.health, maxHealth: stats.health, dice: [...stats.dice],
      defenseDice: stats.defenseDice, abilities: chooseAbilities(mythos, member.abilities), abilityPool: mythos.abilities || [],
      bobDuration: 2.4 + Math.random() * 2, bobDelay: -Math.random() * 4,
      alive: true, x: null, y: null, location: null,
    };
  }

  // A unit with the Mythos' own sheet stats and two random pool abilities, for random teams.
  function makeBaseUnit(mythos, player, index) {
    const picks = [...(mythos.abilities || [])].sort(() => Math.random() - 0.5).slice(0, abilityPicks).map((ability) => ability.name);
    return makeUnit({ mythosId: mythos.id, abilities: picks }, player, index);
  }

  return { catalog, types, teamSize, abilityPicks, limits, validDraft, validTeam, makeUnit, makeBaseUnit, refresh, onUpdate, parseCsv, buildCatalog, parseBiomeColors, biomeBackground, paintBiome, repaintBiomes, get source() { return source; }, get abilities() { return abilityList; } };
})();

if (typeof module !== "undefined") module.exports = MythosData;
