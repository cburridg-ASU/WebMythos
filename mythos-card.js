const MythosCard = (() => {
  const biomes = ["Darklands", "Desert", "Glacial", "Mountains", "Ocean", "Skylands", "Woodlands"];
  const defaultLayout = { background: "orig1.png", x: 0, y: 0, width: "auto", height: 100 };
  const validLayoutFields = {
    background: (value) => typeof value === "string" && /^orig\d+\.png$/.test(value),
    x: (value) => typeof value === "number" && Number.isFinite(value),
    y: (value) => typeof value === "number" && Number.isFinite(value),
    width: (value) => value === "auto" || (typeof value === "number" && Number.isFinite(value) && value > 0),
    height: (value) => value === "auto" || (typeof value === "number" && Number.isFinite(value) && value > 0),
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

  function render(target, mythos, selected, layouts = globalThis.MythosCardLayouts) {
    let settings = layouts[mythos.name];
    if (settings === undefined && mythos.id && typeof MythosData !== "undefined") {
      const artworkName = Object.keys(layouts).find((name) => MythosData.artworkId(name) === mythos.id);
      if (artworkName !== undefined) settings = layouts[artworkName];
    }
    if (settings !== undefined && (!settings || typeof settings !== "object" || Array.isArray(settings))) {
      console.error(`Invalid card background settings for ${mythos.name}; using the defaults.`);
      settings = {};
    }
    for (const field of Object.keys(settings || {})) {
      if (!Object.hasOwn(validLayoutFields, field)) console.error(`Unknown card background setting ${field} for ${mythos.name}.`);
    }
    const layout = { ...defaultLayout, ...settings };
    for (const [field, check] of Object.entries(validLayoutFields)) {
      if (!check(layout[field])) {
        console.error(`Invalid card background ${field} for ${mythos.name}; using the default.`);
        layout[field] = defaultLayout[field];
      }
    }
    const card = document.createElement("div");
    card.className = "mythos-trading-card";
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
    scene.append(background, creature);
    card.append(scene);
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
    const abilities = document.createElement("div");
    abilities.className = "mythos-card-abilities";
    for (const ability of selected.map((name) => (mythos.abilities || []).find((item) => item.name === name)).filter(Boolean)) {
      const line = document.createElement("p");
      const heading = document.createElement("strong");
      heading.textContent = ability.name;
      line.append(heading, document.createTextNode(ability.text ? ` - ${ability.text}` : ""));
      abilities.append(line);
    }
    card.append(abilities);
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
    const biome = unit.biome ?? MythosData.catalog.find((item) => item.id === unit.mythosId)?.biome;
    render(target, {
      id: unit.mythosId, name: unit.name, image: unit.image, biome, abilities,
      baseStats: { health: unit.health, move: unit.move, defenseDice: unit.defenseDice, dice: unit.dice },
    }, abilities.map((ability) => ability.name));
  }

  return { render, renderUnit, clear, frames };
})();
