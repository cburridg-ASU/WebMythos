(() => {
  const panel = document.querySelector("#team-panel");
  const playerSelect = document.querySelector("#team-player");
  const form = document.querySelector("#team-form");
  const slots = document.querySelector("#team-slots");
  const overview = document.querySelector("#team-overview");
  const countLabel = document.querySelector("#team-count");
  const addButton = document.querySelector("#add-mythos");
  const status = document.querySelector("#team-status");
  const startStatus = document.querySelector("#local-start-status");
  const mode = document.querySelector("#local-mode");
  let editingPlayer = 1;
  let drafts = {};
  const dirty = { 1: false, 2: false };

  function defaultMember() {
    const mythos = MythosData.catalog[0];
    return {
      mythosId: mythos.id, dice: [...mythos.baseStats.dice], defenseDice: mythos.baseStats.defenseDice,
      health: mythos.baseStats.health, move: mythos.baseStats.move, ability: "",
    };
  }

  function field(name) {
    return form.elements.namedItem(name);
  }

  function readDraft() {
    return Array.from({ length: slots.children.length }, (_, index) => {
      const prefix = `member-${index}`;
      const count = Number(field(`${prefix}-count`).value);
      return {
        mythosId: field(`${prefix}-mythos`).value,
        dice: Array.from({ length: count }, (unused, die) => field(`${prefix}-die-${die}`).value),
        defenseDice: Number(field(`${prefix}-defense`).value),
        health: Number(field(`${prefix}-health`).value),
        move: Number(field(`${prefix}-move`).value),
        ability: field(`${prefix}-ability`).value.trim(),
      };
    });
  }

  function renderTeam(team, openIndex = 0) {
    team = team.filter((member) => MythosData.catalog.some((item) => item.id === member.mythosId));
    slots.replaceChildren();
    overview.replaceChildren();
    countLabel.textContent = `${team.length} / ${MythosData.teamSize} Mythos${team.length ? "" : " — add a Mythos to get started."}`;
    addButton.disabled = team.length >= MythosData.teamSize;
    team.forEach((member, index) => {
      const prefix = `member-${index}`;
      const card = document.createElement("details");
      card.className = "team-card";
      card.open = index === openIndex;
      card.hidden = index !== openIndex;
      card.innerHTML = `<summary><img class="team-summary-portrait" alt=""><span class="team-summary-name"></span></summary><div class="team-card-body">
        <fieldset class="team-mythos"><legend>Mythos</legend><div class="team-mythos-options"></div></fieldset>
        <div class="team-stats">
          <label>Attack dice<select name="${prefix}-count"></select></label>
          <label>Defense dice<select name="${prefix}-defense"></select></label>
          <label>Health<select name="${prefix}-health"></select></label>
          <label>Speed / move<select name="${prefix}-move"></select></label>
        </div>
        <fieldset class="team-dice"><legend>Attack die types</legend></fieldset>
        <label>Ability name (no effect yet)<input name="${prefix}-ability" list="${prefix}-abilities" maxlength="80" autocomplete="off"></label><datalist id="${prefix}-abilities"></datalist>
        <button class="room-leave team-remove" type="button">Remove Mythos</button>
      </div>`;
      slots.append(card);
      const slot = document.createElement("button");
      slot.type = "button";
      slot.className = "team-slot";
      slot.setAttribute("aria-pressed", String(index === openIndex));
      const slotImage = document.createElement("img");
      slotImage.alt = "";
      const slotName = document.createElement("span");
      slot.append(slotImage, slotName);
      slot.addEventListener("click", () => {
        Array.from(slots.children).forEach((item, itemIndex) => { item.hidden = itemIndex !== index; });
        Array.from(overview.children).forEach((item, itemIndex) => { item.setAttribute("aria-pressed", String(itemIndex === index)); });
        card.open = true;
      });
      overview.append(slot);
      const mythosOptions = card.querySelector(".team-mythos-options");
      MythosData.catalog.forEach((mythos) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = `${prefix}-mythos`;
        input.value = mythos.id;
        input.checked = mythos.id === member.mythosId;
        const content = document.createElement("span");
        const image = document.createElement("img");
        image.src = mythos.image;
        image.alt = "";
        image.loading = "lazy";
        const name = document.createElement("span");
        name.textContent = mythos.name;
        content.append(image, name);
        label.append(input, content);
        mythosOptions.append(label);
      });
      for (const [suffix, min, max, value] of [
        ["count", ...MythosData.limits.attack, member.dice.length], ["defense", ...MythosData.limits.defense, member.defenseDice],
        ["health", ...MythosData.limits.health, member.health], ["move", ...MythosData.limits.move, member.move],
      ]) {
        const select = field(`${prefix}-${suffix}`);
        for (let number = min; number <= max; number += 1) select.add(new Option(number, number));
        select.value = String(value);
      }
      const diceFields = card.querySelector(".team-dice");
      for (let die = 0; die < MythosData.limits.attack[1]; die += 1) {
        const label = document.createElement("label");
        label.textContent = `Die ${die + 1}`;
        const select = document.createElement("select");
        select.name = `${prefix}-die-${die}`;
        MythosData.types.forEach((type) => select.add(new Option(type[0].toUpperCase() + type.slice(1), type)));
        select.value = member.dice[die] || "melee";
        label.append(select);
        diceFields.append(label);
      }
      field(`${prefix}-ability`).value = member.ability;
      function updateCount() {
        const count = Number(field(`${prefix}-count`).value);
        diceFields.querySelectorAll("label").forEach((label, die) => { label.hidden = die >= count; });
      }
      function updateMythos() {
        const mythos = MythosData.catalog.find((item) => item.id === field(`${prefix}-mythos`).value);
        card.querySelector(".team-summary-name").textContent = `${index + 1}. ${mythos.name}`;
        card.querySelector(".team-summary-portrait").src = mythos.image;
        slotImage.src = mythos.image;
        slotName.textContent = `${index + 1}. ${mythos.name}`;
        card.querySelector("datalist").replaceChildren(...(mythos.abilities || []).map((ability) => new Option(ability.name)));
        card.querySelector(".team-remove").setAttribute("aria-label", `Remove ${mythos.name} from slot ${index + 1}`);
      }
      field(`${prefix}-count`).addEventListener("change", updateCount);
      mythosOptions.addEventListener("change", () => {
        const mythos = MythosData.catalog.find((item) => item.id === field(`${prefix}-mythos`).value);
        const base = mythos.baseStats;
        field(`${prefix}-count`).value = String(base.dice.length);
        field(`${prefix}-defense`).value = String(base.defenseDice);
        field(`${prefix}-health`).value = String(base.health);
        field(`${prefix}-move`).value = String(base.move);
        for (let die = 0; die < MythosData.limits.attack[1]; die += 1) field(`${prefix}-die-${die}`).value = base.dice[die] || "melee";
        updateCount();
        updateMythos();
      });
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
      updateCount();
      updateMythos();
    });
  }

  document.querySelector("#open-teams").addEventListener("click", async () => {
    await refreshMythosData(15000);
    if (!drafts[1]) drafts = { 1: window.onlineSession.getDraft(1) || [], 2: window.onlineSession.getDraft(2) || [] };
    editingPlayer = 1;
    playerSelect.value = "1";
    status.textContent = [1, 2].some((player) => window.onlineSession.teamInvalid(player)) ? "A saved team is invalid. Review and save it again." : dirty[1] || dirty[2] ? "You have unsaved team changes." : "";
    renderTeam(drafts[editingPlayer]);
    if (!panel.open) panel.showModal();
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
    slots.lastElementChild.querySelector("summary").focus();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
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
