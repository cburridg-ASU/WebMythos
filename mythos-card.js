const MythosCard = (() => {
  const biomes = ["Darklands", "Desert", "Glacial", "Mountains", "Ocean", "Skylands", "Woodlands"];
  const defaultLayout = { background: "assets/backgrounds/orig1.png", x: 50, y: 50, zoom: 100 };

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
    const layout = { ...defaultLayout, ...(layouts[mythos.id] || {}) };
    const card = document.createElement("div");
    card.className = "mythos-trading-card";
    card.setAttribute("aria-label", `${mythos.name} card`);
    const scene = document.createElement("div");
    scene.className = "mythos-card-scene";
    scene.style.backgroundImage = `url("${layout.background}")`;
    scene.style.backgroundPosition = `${layout.x}% ${layout.y}%`;
    scene.style.backgroundSize = `auto ${layout.zoom}%`;
    const creature = document.createElement("img");
    creature.className = "mythos-card-creature";
    creature.src = mythos.image;
    creature.alt = "";
    scene.append(creature);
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

  return { render, clear, frames, defaultLayout };
})();
