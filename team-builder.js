(() => {
  const panel = document.querySelector("#team-panel");
  const playerSelect = document.querySelector("#team-player");
  const form = document.querySelector("#team-form");
  const slots = document.querySelector("#team-slots");
  const overview = document.querySelector("#team-overview");
  const emptyTeam = document.querySelector("#team-empty");
  const countLabel = document.querySelector("#team-count");
  const addButton = document.querySelector("#add-mythos");
  const randomFillButton = document.querySelector("#random-fill-team");
  const status = document.querySelector("#team-status");
  const startStatus = document.querySelector("#local-start-status");
  const mode = document.querySelector("#local-mode");
  const catalogPanel = document.querySelector("#team-catalog");
  const catalogOptions = document.querySelector("#catalog-mythos-options");
  const catalogCard = document.querySelector("#catalog-card");
  const browseButton = document.querySelector("#browse-mythos");
  const editButton = document.querySelector("#edit-team");
  const editingControls = document.querySelector("#team-editing-controls");
  let editingPlayer = 1;
  let drafts = {};
  const dirty = { 1: false, 2: false };

  function defaultMember() {
    return { mythosId: MythosData.catalog[0].id, abilities: [] };
  }

  function field(name) {
    return form.elements.namedItem(name);
  }

  function readDraft() {
    return Array.from({ length: slots.children.length }, (_, index) => {
      const prefix = `member-${index}`;
      const abilities = [0, 1].map((slot) => field(`${prefix}-ability-${slot}`).value).filter((name, slot, list) => name && list.indexOf(name) === slot);
      return { mythosId: field(`${prefix}-mythos`).value, abilities };
    });
  }

  function renderMythosOptions(container, name, selectedId) {
    container.replaceChildren();
    MythosData.catalog.forEach((mythos) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = name;
      input.value = mythos.id;
      input.checked = mythos.id === selectedId;
      const content = document.createElement("span");
      MythosData.paintBiome(content, mythos);
      const image = document.createElement("img");
      image.src = mythos.image;
      image.alt = "";
      image.loading = "lazy";
      const title = document.createElement("span");
      title.textContent = mythos.name;
      content.append(image, title);
      label.append(input, content);
      container.append(label);
    });
  }

  function renderTeam(team, openIndex = 0) {
    team = team.filter((member) => MythosData.catalog.some((item) => item.id === member.mythosId));
    MythosCard.clear(slots);
    slots.replaceChildren();
    overview.replaceChildren();
    emptyTeam.hidden = team.length > 0;
    countLabel.textContent = `${team.length} / ${MythosData.teamSize} Mythos${team.length ? "" : " — add a Mythos to get started."}`;
    addButton.disabled = !MythosData.catalog.length || team.length >= MythosData.teamSize;
    randomFillButton.disabled = !MythosData.catalog.length;
    team.forEach((member, index) => {
      const prefix = `member-${index}`;
      const card = document.createElement("details");
      card.className = "team-card";
      card.open = index === openIndex;
      card.hidden = index !== openIndex;
      card.innerHTML = `<summary><img class="team-summary-portrait" alt=""><span class="team-summary-name"></span></summary><div class="team-card-body">
        <fieldset class="team-mythos"><legend>Mythos</legend><div class="team-mythos-options"></div></fieldset>
        <div class="team-card-preview"></div>
        <p class="team-readout"></p>
        <div class="team-stat-grid commander-only"><div><span>HEALTH</span><strong></strong></div><div><span>MOVE</span><strong></strong></div><div><span>DEFENSE DICE</span><strong></strong></div><div><span>ATTACK DICE</span><strong></strong></div></div>
        <label class="team-ability-one">Ability 1<select name="${prefix}-ability-0"></select></label>
        <label class="team-ability-two">Ability 2<select name="${prefix}-ability-1"></select></label>
        <p class="team-ability-note commander-only">Ability effects are not active yet.</p>
        <button class="room-leave team-remove" type="button">Remove Mythos</button>
      </div>`;
      slots.append(card);
      const slot = document.createElement("button");
      slot.type = "button";
      slot.className = "team-slot";
      slot.setAttribute("aria-pressed", String(index === openIndex));
      const slotImage = document.createElement("img");
      slotImage.alt = "";
      const slotPortrait = document.createElement("span");
      slotPortrait.className = "mythos-portrait";
      slotPortrait.append(slotImage);
      const slotName = document.createElement("span");
      slotName.className = "team-slot-name";
      const slotMeta = document.createElement("small");
      slotMeta.className = "team-slot-meta commander-only";
      slot.append(slotPortrait, slotName, slotMeta);
      slot.addEventListener("click", () => {
        Array.from(slots.children).forEach((item, itemIndex) => { item.hidden = itemIndex !== index; });
        Array.from(overview.children).forEach((item, itemIndex) => {
          if (item.hasAttribute("aria-pressed")) item.setAttribute("aria-pressed", String(itemIndex === index));
        });
        card.open = true;
      });
      overview.append(slot);
      const mythosOptions = card.querySelector(".team-mythos-options");
      renderMythosOptions(mythosOptions, `${prefix}-mythos`, member.mythosId);
      function updateMythos(preferred) {
        const mythos = MythosData.catalog.find((item) => item.id === field(`${prefix}-mythos`).value);
        const stats = mythos.baseStats;
        const counts = stats.dice.reduce((total, type) => ({ ...total, [type]: (total[type] || 0) + 1 }), {});
        card.querySelector(".team-summary-name").textContent = `${index + 1}. ${mythos.name}`;
        card.querySelector(".team-summary-portrait").src = mythos.image;
        const statValues = card.querySelectorAll(".team-stat-grid strong");
        [stats.health, stats.move, stats.defenseDice, Object.entries(counts).map(([type, count]) => `${count} ${type}`).join(" · ")].forEach((value, statIndex) => { statValues[statIndex].textContent = value; });
        slotImage.src = mythos.image;
        MythosData.paintBiome(slot, mythos);
        slotName.textContent = `${index + 1}. ${mythos.name}`;
        slotMeta.textContent = `HP ${stats.health} · MOVE ${stats.move} · DEF ${stats.defenseDice}`;
        card.querySelector(".team-readout").textContent = `Locked stats: Health ${stats.health} · Speed ${stats.move} · Defense dice ${stats.defenseDice} · Attack ${Object.entries(counts).map(([type, count]) => `${count} ${type}`).join(", ")}`;
        const names = (mythos.abilities || []).map((ability) => ability.name);
        const picked = (preferred || []).filter((name, slot, list) => names.includes(name) && list.indexOf(name) === slot);
        for (const name of names) if (picked.length < MythosData.abilityPicks && !picked.includes(name)) picked.push(name);
        [0, 1].forEach((slot) => {
          const select = field(`${prefix}-ability-${slot}`);
          select.replaceChildren(...(names.length ? names : ["None"]).map((name) => new Option(name, names.length ? name : "")));
          select.value = picked[slot] || "";
        });
        updatePreview();
        card.querySelector(".team-remove").setAttribute("aria-label", `Remove ${mythos.name} from slot ${index + 1}`);
      }
      function updatePreview() {
        const mythos = MythosData.catalog.find((item) => item.id === field(`${prefix}-mythos`).value);
        const selected = [0, 1].map((slot) => field(`${prefix}-ability-${slot}`).value);
        MythosCard.render(card.querySelector(".team-card-preview"), mythos, selected);
      }
      mythosOptions.addEventListener("change", () => updateMythos());
      [0, 1].forEach((slot) => field(`${prefix}-ability-${slot}`).addEventListener("change", () => {
        const changed = field(`${prefix}-ability-${slot}`);
        const other = field(`${prefix}-ability-${1 - slot}`);
        if (changed.value === other.value) {
          const spare = Array.from(other.options).find((option) => option.value !== changed.value);
          if (spare) other.value = spare.value;
        }
        updatePreview();
      }));
      card.addEventListener("toggle", () => {
        if (!card.open) return;
        const selected = mythosOptions.querySelector("input:checked").parentElement;
        const listRect = mythosOptions.getBoundingClientRect();
        const selectedRect = selected.getBoundingClientRect();
        if (selectedRect.top < listRect.top || selectedRect.bottom > listRect.bottom) {
          mythosOptions.scrollTop += selectedRect.top - listRect.top;
        }
      });
      card.querySelector(".team-remove").addEventListener("click", () => {
        const draft = readDraft();
        draft.splice(index, 1);
        drafts[editingPlayer] = draft;
        markDirty();
        renderTeam(draft, Math.min(index, draft.length - 1));
        addButton.focus();
      });
      updateMythos(member.abilities);
    });
    if (document.body.classList.contains("commander-theme")) {
      for (let index = team.length; index < MythosData.teamSize; index++) {
        const empty = document.createElement("div");
        empty.className = "team-slot team-slot-empty";
        empty.textContent = `${index + 1}. Empty`;
        overview.append(empty);
      }
    }
  }

  function showTeam() {
    catalogPanel.hidden = true;
    form.hidden = false;
    editingControls.hidden = false;
    browseButton.hidden = false;
    editButton.hidden = true;
  }

  function renderCatalog(mythos) {
    const stats = mythos.baseStats;
    const counts = stats.dice.reduce((total, type) => ({ ...total, [type]: (total[type] || 0) + 1 }), {});
    MythosCard.render(catalogCard, mythos, (mythos.abilities || []).slice(0, MythosData.abilityPicks).map((ability) => ability.name));
    const description = document.querySelector("#catalog-description");
    description.textContent = mythos.description || "";
    description.hidden = !mythos.description;
    const labels = [["Health", stats.health], ["Move", stats.move], ["Defense dice", stats.defenseDice], ["Attack dice", Object.entries(counts).map(([type, count]) => `${count} ${type}`).join(" · ")]];
    document.querySelector("#catalog-stats").replaceChildren(...labels.map(([label, value]) => {
      const item = document.createElement("div");
      const heading = document.createElement("span");
      const detail = document.createElement("strong");
      heading.textContent = label;
      detail.textContent = value;
      item.append(heading, detail);
      return item;
    }));
    const abilities = (mythos.abilities || []).map((ability) => {
      const item = document.createElement("li");
      item.textContent = ability.text ? `${ability.name}: ${ability.text}` : ability.name;
      return item;
    });
    if (!abilities.length) {
      const item = document.createElement("li");
      item.textContent = "No abilities listed.";
      abilities.push(item);
    }
    document.querySelector("#catalog-abilities").replaceChildren(...abilities);
  }

  function showCatalog(id) {
    const mythos = MythosData.catalog.find((item) => item.id === id);
    if (!mythos) {
      status.textContent = "That Mythos is no longer available. Choose another from the catalog.";
    }
    if (!MythosData.catalog.length) {
      status.textContent = "The Mythos catalog is empty.";
      return;
    }
    const selected = mythos || MythosData.catalog[0];
    renderMythosOptions(catalogOptions, "catalog-mythos", selected.id);
    form.hidden = true;
    editingControls.hidden = true;
    browseButton.hidden = true;
    editButton.hidden = false;
    catalogPanel.hidden = false;
    renderCatalog(selected);
    const checked = catalogOptions.querySelector("input:checked");
    const listRect = catalogOptions.getBoundingClientRect();
    const selectedRect = checked.parentElement.getBoundingClientRect();
    if (selectedRect.top < listRect.top || selectedRect.bottom > listRect.bottom) {
      catalogOptions.scrollTop += selectedRect.top - listRect.top;
    }
  }

  async function openTeams(featuredId = null) {
    await refreshMythosData(15000);
    if (!MythosData.catalog.length) {
      showToast("No live Mythos are available. Check the sheet and try again.");
      return;
    }
    if (!drafts[1]) drafts = { 1: window.onlineSession.getDraft(1) || [], 2: window.onlineSession.getDraft(2) || [] };
    editingPlayer = 1;
    playerSelect.value = "1";
    status.textContent = [1, 2].some((player) => window.onlineSession.teamInvalid(player)) ? "A saved team is invalid. Review and save it again." : dirty[1] || dirty[2] ? "You have unsaved team changes." : "";
    renderTeam(drafts[editingPlayer]);
    if (featuredId !== null) showCatalog(featuredId);
    else showTeam();
    if (!panel.open) panel.showModal();
    if (featuredId !== null && !catalogPanel.hidden) catalogOptions.querySelector("input:checked").focus({ preventScroll: true });
  }
  document.querySelector("#open-teams").addEventListener("click", () => openTeams());
  document.querySelector("#featured-view").addEventListener("click", () => openTeams(commanderShowcase.currentId));
  browseButton.addEventListener("click", () => {
    showCatalog(MythosData.catalog[0]?.id);
    if (!catalogPanel.hidden) catalogOptions.querySelector("input:checked").focus({ preventScroll: true });
  });
  editButton.addEventListener("click", () => { showTeam(); browseButton.focus(); });
  catalogOptions.addEventListener("change", (event) => {
    const mythos = MythosData.catalog.find((item) => item.id === event.target.value);
    if (mythos) renderCatalog(mythos);
    else status.textContent = "That Mythos is no longer available. Reopen the catalog to refresh it.";
  });
  MythosData.onUpdate(() => {
    if (!panel.open) return;
    const viewingCatalog = !catalogPanel.hidden;
    const draft = readDraft();
    const removed = draft.some((member) => !MythosData.catalog.some((item) => item.id === member.mythosId));
    drafts[editingPlayer] = draft;
    renderTeam(draft);
    if (!MythosData.catalog.length) {
      showTeam();
      status.textContent = "No live Mythos are available. Saved teams have not been changed.";
    } else if (viewingCatalog) {
      showCatalog(catalogOptions.querySelector("input:checked")?.value);
    }
    if (removed) status.textContent = "Some Mythos are no longer live. Review your team; saved teams have not been changed.";
  });
  document.querySelector("#close-teams").addEventListener("click", () => panel.close());
  panel.addEventListener("close", () => { drafts[editingPlayer] = readDraft(); });
  document.querySelector("#profile-teams").addEventListener("click", () => {
    document.querySelector("#profile-panel").close();
    document.querySelector("#open-teams").click();
  });
  playerSelect.addEventListener("change", () => {
    drafts[editingPlayer] = readDraft();
    editingPlayer = Number(playerSelect.value);
    renderTeam(drafts[editingPlayer]);
  });
  function markDirty() {
    dirty[editingPlayer] = true;
    status.textContent = `Player ${editingPlayer} has unsaved changes.`;
  }
  form.addEventListener("input", markDirty);
  addButton.addEventListener("click", () => {
    const draft = readDraft();
    if (draft.length >= MythosData.teamSize) return;
    draft.push(defaultMember());
    drafts[editingPlayer] = draft;
    markDirty();
    renderTeam(draft, draft.length - 1);
    if (document.body.classList.contains("commander-theme")) overview.querySelectorAll("button")[draft.length - 1].focus();
    else slots.lastElementChild.querySelector("summary").focus();
  });
  randomFillButton.addEventListener("click", () => {
    if (!MythosData.catalog.length) {
      status.textContent = "No live Mythos are available. Saved teams have not been changed.";
      return;
    }
    const filled = MythosData.randomTeam(readDraft());
    drafts[editingPlayer] = filled;
    markDirty();
    renderTeam(filled);
    if (document.body.classList.contains("commander-theme")) overview.querySelector("button").focus();
    else slots.firstElementChild.querySelector("summary").focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!MythosData.catalog.length) {
      status.textContent = "No live Mythos are available. Saved teams have not been changed.";
      return;
    }
    const team = readDraft();
    if (!MythosData.validDraft(team)) {
      status.textContent = "Check that each Mythos has valid stats and attack dice.";
      return;
    }
    if (window.onlineSession.saveTeam(editingPlayer, team)) {
      drafts[editingPlayer] = team;
      dirty[editingPlayer] = false;
      startStatus.textContent = "";
      if (localTeams && MythosData.validTeam(team)) localTeams[editingPlayer - 1] = team;
      status.textContent = MythosData.validTeam(team) ? `Player ${editingPlayer} team saved. Changes apply to the next match.` : `Player ${editingPlayer} draft saved. Add ${MythosData.teamSize - team.length} Mythos before playing.`;
    } else {
      status.textContent = "Could not save this team.";
    }
  });
  mode.addEventListener("change", () => { startStatus.textContent = ""; });
  document.querySelector("#start-local").addEventListener("click", async () => {
    await refreshMythosData(15000);
    function rejectStart(message) {
      status.textContent = message;
      startStatus.textContent = message;
    }
    if (window.onlineSession.inRoom) {
      rejectStart("Leave the online room before starting a local match.");
      return;
    }
    if (!MythosData.catalog.length) {
      rejectStart("No live Mythos are available. Check the sheet and try again.");
      return;
    }
    if (mode.value !== "custom" && MythosData.catalog.length < MythosData.teamSize * 2) {
      rejectStart("At least 12 live Mythos are needed for random teams.");
      return;
    }
    const teams = [window.onlineSession.getTeam(1), window.onlineSession.getTeam(2)];
    if (mode.value === "custom" && teams.some((team) => !team)) {
      rejectStart("Build and save a complete six-Mythos team for both local players first.");
      return;
    }
    if (mode.value === "ai-custom" && !teams[0]) {
      rejectStart("Build and save a complete six-Mythos team for Player 1 first.");
      return;
    }
    if (mode.value === "ai-custom" && dirty[1]) {
      rejectStart("Save Player 1's team changes before starting.");
      return;
    }
    if (mode.value === "custom" && (dirty[1] || dirty[2])) {
      rejectStart("Save both players' team changes before starting.");
      return;
    }
    localTeams = mode.value === "custom" ? teams : null;
    localAI = mode.value.startsWith("ai");
    localAITeam = mode.value === "ai-custom" ? teams[0] : null;
    startStatus.textContent = "";
    if (panel.open) panel.close();
    startMap(!hasStartedMatch && urlSeed && MAP_SEED_PATTERN.test(urlSeed) ? urlSeed : randomMapSeed());
    showGameView();
    showToast(localTeams ? "Saved teams are ready." : localAI ? "Versus AI is ready. You are Player 1." : "Random teams are ready.");
  });
})();
