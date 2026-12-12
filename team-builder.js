(() => {
  const panel = document.querySelector("#team-panel");
  const playerSelect = document.querySelector("#team-player");
  const form = document.querySelector("#team-form");
  const slots = document.querySelector("#team-slots");
  const status = document.querySelector("#team-status");
  const mode = document.querySelector("#local-mode");
  let editingPlayer = 1;
  let drafts = {};
  const dirty = { 1: false, 2: false };

  function defaultTeam() {
    return MythosData.catalog.slice(0, 6).map((mythos) => ({
      mythosId: mythos.id, dice: [...mythos.baseStats.dice], defenseDice: mythos.baseStats.defenseDice,
      health: mythos.baseStats.health, move: mythos.baseStats.move, ability: "",
    }));
  }

  function field(name) {
    return form.elements.namedItem(name);
  }

  function readDraft() {
    return Array.from({ length: 6 }, (_, index) => {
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

  function renderTeam(team) {
    slots.replaceChildren();
    team.forEach((member, index) => {
      const prefix = `member-${index}`;
      const card = document.createElement("details");
      card.className = "team-card";
      card.open = index === 0;
      card.innerHTML = `<summary></summary><div class="team-card-body">
        <img class="team-portrait" alt="">
        <label>Mythos<select name="${prefix}-mythos"></select></label>
        <div class="team-stats">
          <label>Attack dice<select name="${prefix}-count"></select></label>
          <label>Defense dice<select name="${prefix}-defense"></select></label>
          <label>Health<select name="${prefix}-health"></select></label>
          <label>Speed / move<select name="${prefix}-move"></select></label>
        </div>
        <fieldset class="team-dice"><legend>Attack die types</legend></fieldset>
        <label>Ability name (no effect yet)<input name="${prefix}-ability" maxlength="80" autocomplete="off"></label>
      </div>`;
      slots.append(card);
      const mythosSelect = field(`${prefix}-mythos`);
      MythosData.catalog.forEach((mythos) => mythosSelect.add(new Option(mythos.name, mythos.id)));
      mythosSelect.value = member.mythosId;
      for (const [suffix, min, max, value] of [
        ["count", 3, 6, member.dice.length], ["defense", 2, 5, member.defenseDice],
        ["health", 2, 3, member.health], ["move", 2, 3, member.move],
      ]) {
        const select = field(`${prefix}-${suffix}`);
        for (let number = min; number <= max; number += 1) select.add(new Option(number, number));
        select.value = String(value);
      }
      const diceFields = card.querySelector(".team-dice");
      for (let die = 0; die < 6; die += 1) {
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
        const mythos = MythosData.catalog.find((item) => item.id === mythosSelect.value);
        card.querySelector("summary").textContent = `${index + 1}. ${mythos.name}`;
        card.querySelector("img").src = mythos.image;
      }
      field(`${prefix}-count`).addEventListener("change", updateCount);
      mythosSelect.addEventListener("change", () => {
        const mythos = MythosData.catalog.find((item) => item.id === mythosSelect.value);
        const base = mythos.baseStats;
        field(`${prefix}-count`).value = String(base.dice.length);
        field(`${prefix}-defense`).value = String(base.defenseDice);
        field(`${prefix}-health`).value = String(base.health);
        field(`${prefix}-move`).value = String(base.move);
        for (let die = 0; die < 6; die += 1) field(`${prefix}-die-${die}`).value = base.dice[die] || "melee";
        updateCount();
        updateMythos();
      });
      updateCount();
      updateMythos();
    });
  }

  document.querySelector("#open-teams").addEventListener("click", () => {
    if (!drafts[1]) drafts = { 1: window.onlineSession.getTeam(1) || defaultTeam(), 2: window.onlineSession.getTeam(2) || defaultTeam() };
    editingPlayer = 1;
    playerSelect.value = "1";
    mode.value = localTeams ? "custom" : "random";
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
  form.addEventListener("input", () => {
    dirty[editingPlayer] = true;
    status.textContent = `Player ${editingPlayer} has unsaved changes.`;
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const team = readDraft();
    if (!MythosData.validTeam(team)) {
      status.textContent = "Check that all six Mythos have valid stats and attack dice.";
      return;
    }
    if (window.onlineSession.saveTeam(editingPlayer, team)) {
      drafts[editingPlayer] = team;
      dirty[editingPlayer] = false;
      if (localTeams) localTeams[editingPlayer - 1] = team;
      status.textContent = `Player ${editingPlayer} team saved. Changes apply to the next match.`;
    } else {
      status.textContent = "Could not save this team.";
    }
  });
  document.querySelector("#start-local").addEventListener("click", () => {
    if (window.onlineSession.inRoom) {
      status.textContent = "Leave the online room before starting a local match.";
      return;
    }
    const teams = [window.onlineSession.getTeam(1), window.onlineSession.getTeam(2)];
    if (mode.value === "custom" && teams.some((team) => !team)) {
      status.textContent = "Save a valid team for both local players first.";
      return;
    }
    if (mode.value === "custom" && (dirty[1] || dirty[2])) {
      status.textContent = "Save both players' team changes before starting.";
      return;
    }
    localTeams = mode.value === "custom" ? teams : null;
    panel.close();
    startMap(randomMapSeed());
    showToast(localTeams ? "Saved teams are ready." : "Random teams are ready.");
  });
})();
