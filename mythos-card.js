const MythosCard = (() => {
  const biomes = ["Darklands", "Desert", "Glacial", "Mountains", "Ocean", "Skylands", "Woodlands"];
  const defaultLayout = {
    background: "orig1.png", x: 0, y: 0, width: "auto", height: 100, itemPanel: true,
    mythosScale: 1, mythosX: 0, mythosY: 0, mythosFlip: false, mythosRotation: 0,
  };
  const validLayoutFields = {
    background: (value) => typeof value === "string" && /^orig\d+\.png$/.test(value),
    x: (value) => typeof value === "number" && Number.isFinite(value),
    y: (value) => typeof value === "number" && Number.isFinite(value),
    width: (value) => value === "auto" || (typeof value === "number" && Number.isFinite(value) && value > 0),
    height: (value) => value === "auto" || (typeof value === "number" && Number.isFinite(value) && value > 0),
    itemPanel: (value) => typeof value === "boolean",
    mythosScale: (value) => typeof value === "number" && Number.isFinite(value) && value > 0,
    mythosX: (value) => typeof value === "number" && Number.isFinite(value),
    mythosY: (value) => typeof value === "number" && Number.isFinite(value),
    mythosFlip: (value) => typeof value === "boolean",
    mythosRotation: (value) => typeof value === "number" && Number.isFinite(value),
  };

  function fitAbilities(abilities) {
    if (!abilities.clientHeight) return;
    const setSize = (size) => abilities.style.setProperty("--mythos-ability-size", `${size}cqw`);
    const fits = () => !abilities.lastElementChild
      || abilities.lastElementChild.getBoundingClientRect().bottom - abilities.getBoundingClientRect().top + abilities.scrollTop
        <= abilities.clientHeight - 1;
    // Keep scrollbar appearance from changing the available width during measurement.
    abilities.style.overflowY = "hidden";
    setSize(3.6);
    if (!fits()) {
      let low = 2.8;
      let high = 3.6;
      setSize(low);
      if (fits()) {
        for (let step = 0; step < 8; step++) {
          const middle = (low + high) / 2;
          setSize(middle);
          if (!fits()) high = middle;
          else low = middle;
        }
        setSize(low);
      }
    }
    abilities.style.removeProperty("overflow-y");
    if (abilities.scrollHeight > abilities.clientHeight) {
      abilities.tabIndex = 0;
      abilities.setAttribute("aria-label", "Abilities; scroll to read all text");
    } else {
      abilities.removeAttribute("tabindex");
      abilities.removeAttribute("aria-label");
    }
  }

  const observer = typeof ResizeObserver === "function" ? new ResizeObserver((entries) => {
    for (const entry of entries) fitAbilities(entry.target.querySelector(".mythos-card-abilities"));
  }) : null;

  if (typeof document !== "undefined" && document.fonts?.addEventListener) {
    document.fonts.addEventListener("loadingdone", () => {
      document.querySelectorAll(".mythos-card-abilities").forEach(fitAbilities);
    });
  }

  function clear(root) {
    if (observer) root.querySelectorAll(".mythos-trading-card").forEach((card) => observer.unobserve(card));
  }

  function frames(value) {
    const matches = String(value || "").match(/darklands|desert|glacial|mountains?|ocean|skylands|woodlands/gi) || [];
    return [...new Set(matches.map((name) => {
      const normalized = name.toLowerCase() === "mountain" ? "mountains" : name.toLowerCase();
      return biomes.find((item) => item.toLowerCase() === normalized);
    }))];
  }

  // Mythos still on the placeholder orig1 background borrow a random background from a Mythos of a similar biome.
  // The pick is cached so a card looks the same everywhere in a session. Hydrake really uses orig1.
  const borrowedBackgrounds = new Map();
  function borrowBackground(mythos, layouts) {
    if (borrowedBackgrounds.has(mythos.name)) return borrowedBackgrounds.get(mythos.name);
    const catalog = typeof MythosData !== "undefined" ? MythosData.catalog : [];
    const donors = catalog.filter((item) => item.name !== mythos.name && layouts[item.name]?.background
      && layouts[item.name].background !== "orig1.png" && /^orig\d+\.png$/.test(layouts[item.name].background));
    const wanted = frames(mythos.biome ?? catalog.find((item) => item.name === mythos.name)?.biome);
    const similar = donors.filter((item) => frames(item.biome).some((biome) => wanted.includes(biome)));
    const pool = similar.length ? similar : donors;
    const donor = pool[Math.floor(Math.random() * pool.length)];
    const borrowed = donor ? (({ background, x, y, width, height }) => ({ background, x, y, width, height }))(layouts[donor.name]) : null;
    borrowedBackgrounds.set(mythos.name, borrowed);
    return borrowed;
  }

  function render(target, mythos, selected, layouts = globalThis.MythosCardLayouts) {
    let settings = layouts[mythos.name];
    if (settings === undefined && mythos.id && typeof MythosData !== "undefined") {
      const artId = MythosData.artworkId(mythos.name) || mythos.id;
      const artworkName = Object.keys(layouts).find((name) => MythosData.artworkId(name) === artId);
      if (artworkName !== undefined) settings = layouts[artworkName];
    }
    if (settings !== undefined && (!settings || typeof settings !== "object" || Array.isArray(settings))) {
      console.error(`Invalid card background settings for ${mythos.name}; using the defaults.`);
      settings = {};
    }
    for (const field of Object.keys(settings || {})) {
      if (!Object.hasOwn(validLayoutFields, field)) console.error(`Unknown card background setting ${field} for ${mythos.name}.`);
    }
    let layout = { ...defaultLayout, ...settings };
    if (layout.background === "orig1.png" && mythos.name !== "Hydrake") layout = { ...layout, ...borrowBackground(mythos, layouts) };
    for (const [field, check] of Object.entries(validLayoutFields)) {
      if (!check(layout[field])) {
        console.error(`Invalid card background ${field} for ${mythos.name}; using the default.`);
        layout[field] = defaultLayout[field];
      }
    }
    const card = document.createElement("div");
    card.className = `mythos-trading-card${layout.itemPanel ? " has-item-panel" : ""}${mythos.tags?.length ? " has-tags" : ""}`;
    card.setAttribute("aria-label", `${mythos.name} card`);
    const scene = document.createElement("div");
    scene.className = "mythos-card-scene";
    const background = document.createElement("img");
    background.className = "mythos-card-background";
    background.src = `assets/backgrounds/${layout.background}`;
    background.alt = "";
    background.style.left = `${50 + layout.x}%`;
    background.style.top = `${50 + layout.y}%`;
    background.style.width = layout.width === "auto" ? "auto" : `${layout.width}%`;
    background.style.height = layout.height === "auto" ? "auto" : `${layout.height}%`;
    background.onerror = () => console.error(`Could not load card background ${background.src} for ${mythos.name}.`);
    const creature = document.createElement("img");
    creature.className = "mythos-card-creature";
    creature.src = mythos.image;
    creature.alt = "";
    creature.style.left = `${12 + layout.mythosX}%`;
    creature.style.top = `${14 + layout.mythosY}%`;
    creature.style.transform = `scale(${layout.mythosScale})${layout.mythosRotation ? ` rotate(${layout.mythosRotation}deg)` : ""}${layout.mythosFlip ? " scaleX(-1)" : ""}`;
    scene.append(background, creature);
    card.append(scene);
    if (layout.itemPanel) {
      const panel = document.createElement("img");
      panel.className = "mythos-card-item-panel";
      panel.src = "assets/Card/MythosTCG_Basic_Item.png";
      panel.alt = "";
      panel.onerror = () => console.error(`Could not load card item panel ${panel.src} for ${mythos.name}.`);
      card.append(panel);
    }
    const frameNames = frames(mythos.biome);
    if (!frameNames.length) frameNames.push("Woodlands");
    frameNames.slice(0, 2).forEach((frame, index) => {
      const image = document.createElement("img");
      image.className = `mythos-card-frame${frameNames.length > 1 ? ` biome-${index === 0 ? "first" : "second"}` : ""}`;
      image.src = `assets/Card/MythosTCG_${frame}_Biome.png`;
      image.alt = "";
      card.append(image);
    });
    const title = document.createElement("div");
    title.className = "mythos-card-title";
    const name = document.createElement("strong");
    name.textContent = mythos.name;
    name.title = mythos.name;
    const health = document.createElement("strong");
    health.textContent = `${mythos.baseStats.health} HP`;
    title.append(name, health);
    card.append(title);
    const details = document.createElement("div");
    details.className = "mythos-card-details";
    if (mythos.tags?.length) {
      const tags = document.createElement("div");
      tags.className = "mythos-card-tags";
      tags.tabIndex = 0;
      tags.setAttribute("aria-label", "Mythos tags");
      for (const tag of mythos.tags) {
        const label = document.createElement("span");
        label.className = "mythos-card-tag";
        label.textContent = tag;
        tags.append(label);
      }
      details.append(tags);
    }
    const abilities = document.createElement("div");
    abilities.className = "mythos-card-abilities";
    for (const ability of selected.map((name) => (mythos.abilities || []).find((item) => item.name === name)).filter(Boolean)) {
      const line = document.createElement("p");
      const heading = document.createElement("strong");
      heading.textContent = MythosAbilities.label(ability);
      heading.className = `ability-kind ability-kind-${MythosAbilities.kind(ability)}`;
      const status = MythosCombat.isAbilityImplemented(ability) || MythosAbilities.isMovement(ability) || MythosAbilities.isAction(ability) || MythosAbilities.isHeavySlam(ability) || MythosAbilities.isMana(ability) || MythosAbilities.targetedManaInfo(ability) ? "" : " (not active yet)";
      const text = MythosAbilities.isAction(ability) ? "Deal 1 true damage to all adjacent Mythos." : MythosAbilities.displayText(ability);
      line.append(heading, document.createTextNode(`${status}${text ? ` - ${text}` : ""}`));
      abilities.append(line);
    }
    details.append(abilities);
    card.append(details);
    const stats = document.createElement("div");
    stats.className = "mythos-card-dice";
    for (const type of ["melee", "ranged", "magic"]) {
      const count = mythos.baseStats.dice.filter((die) => die === type).length;
      if (!count) continue;
      const die = document.createElement("span");
      die.className = `mythos-card-die ${type}`;
      die.textContent = count;
      die.setAttribute("aria-label", `${count} ${type} attack dice`);
      stats.append(die);
    }
    const defense = document.createElement("span");
    defense.className = "mythos-card-die defense";
    defense.textContent = mythos.baseStats.defenseDice;
    defense.setAttribute("aria-label", `${mythos.baseStats.defenseDice} defense dice`);
    stats.append(defense);
    const speed = document.createElement("span");
    speed.className = "mythos-card-speed";
    speed.textContent = mythos.baseStats.move;
    speed.setAttribute("aria-label", `${mythos.baseStats.move} movement`);
    stats.append(speed);
    card.append(stats);
    clear(target);
    target.replaceChildren(card);
    if (observer) observer.observe(card);
  }

  function renderUnit(target, unit) {
    const abilities = unit.abilities || [];
    const catalogEntry = MythosData.catalog.find((item) => item.id === unit.mythosId);
    const biome = unit.biome ?? catalogEntry?.biome;
    const tags = unit.tags ?? catalogEntry?.tags;
    render(target, {
      id: unit.mythosId, name: unit.name, image: unit.image, biome, tags, abilities,
      baseStats: { health: unit.health, move: unit.move, defenseDice: unit.defenseDice,
        dice: unit.dice },
    }, abilities.map((ability) => ability.name));
  }

  return { render, renderUnit, clear, frames };
})();
