(() => {
  const panel = document.querySelector("#team-panel");
  const form = document.querySelector("#team-form");
  const playerSelect = document.querySelector("#team-player");
  const slotSelect = document.querySelector("#team-slot");
  const overview = document.querySelector("#team-overview");
  const catalog = document.querySelector("#deck-catalog");
  const preview = document.querySelector("#deck-preview");
  const status = document.querySelector("#team-status");
  const startStatus = document.querySelector("#local-start-status");
  const mode = document.querySelector("#local-mode");
  const browsePanel = document.querySelector("#team-catalog");
  const browseOptions = document.querySelector("#catalog-mythos-options");
  const browseButton = document.querySelector("#browse-mythos");
  const editButton = document.querySelector("#edit-team");
  let player = 1;
  const drafts = { 1: null, 2: null };
  const dirty = { 1: false, 2: false };
  const slotOf = { 1: 0, 2: 0 };
  let kind = "mythos";
  let selectedRef = null;
  let selectedSlot = -1;
  let draggedRef = null;
  let suppressClick = false;

  function refs() {
    return kind === "mythos"
      ? MythosData.catalog.map((item) => UnifiedCards.mythosRef(item.id))
      : BasicCards.catalog.map((item) => UnifiedCards.basicRef(item.id));
  }

  function markDirty() {
    dirty[player] = true;
    status.textContent = `Player ${player} has unsaved deck changes.`;
  }

  function render() {
    const deck = drafts[player] || [];
    const count = deck.filter((ref) => UnifiedCards.get(ref)?.kind === "mythos").length;
    document.querySelector("#team-count").textContent = `${deck.length} / 20 cards · ${count} Mythos`;
    overview.replaceChildren();
    for (let index = 0; index < Math.max(UnifiedCards.deckSize, deck.length); index++) {
      const card = UnifiedCards.get(deck[index]);
      const occupied = index < deck.length;
      const slot = document.createElement(occupied ? "button" : "div");
      slot.className = `team-slot${occupied ? "" : " team-slot-empty"}`;
      if (card) {
        slot.type = "button";
        slot.setAttribute("aria-pressed", String(index === selectedSlot));
        if (card.kind === "mythos") MythosData.paintBiome(slot, card.data);
        const portrait = document.createElement("span");
        portrait.className = `mythos-portrait${card.kind === "basic" ? " basic-card-portrait" : ""}`;
        const image = document.createElement("img");
        image.src = card.data.image;
        image.alt = "";
        portrait.append(image);
        const name = document.createElement("span");
        name.className = "team-slot-name";
        name.textContent = `${index + 1}. ${card.data.name}`;
        const meta = document.createElement("small");
        meta.className = "team-slot-meta";
        meta.textContent = card.kind === "mythos" ? "Mythos" : card.data.type;
        slot.append(portrait, name, meta);
        slot.addEventListener("click", () => {
          selectedSlot = index;
          selectedRef = deck[index];
          kind = card.kind;
          render();
          overview.children[index].focus();
        });
      } else if (occupied) {
        slot.type = "button";
        slot.textContent = `${index + 1}. Unavailable card`;
        slot.setAttribute("aria-pressed", String(index === selectedSlot));
        slot.addEventListener("click", () => { selectedSlot = index; render(); overview.children[index].focus(); });
      } else slot.textContent = `${index + 1}. Empty`;
      overview.append(slot);
    }

    document.querySelector("#team-tab-mythos").setAttribute("aria-pressed", String(kind === "mythos"));
    document.querySelector("#team-tab-basics").setAttribute("aria-pressed", String(kind === "basic"));
    const choices = refs();
    if (!choices.includes(selectedRef)) selectedRef = choices[0] || null;
    catalog.replaceChildren(...choices.map((ref) => {
      const card = UnifiedCards.get(ref);
      const label = document.createElement("label");
      label.draggable = true;
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "deck-catalog";
      input.value = ref;
      input.checked = ref === selectedRef;
      const content = document.createElement("span");
      if (card.kind === "mythos") MythosData.paintBiome(content, card.data);
      const image = document.createElement("img");
      image.src = card.data.image;
      image.alt = "";
      image.draggable = false;
      const name = document.createElement("span");
      name.textContent = card.data.name;
      if (card.kind === "basic") {
        const portrait = document.createElement("span");
        portrait.className = "basic-card-portrait";
        portrait.append(image);
        content.append(portrait, name);
      } else content.append(image, name);
      label.append(input, content);
      label.addEventListener("dragstart", (event) => {
        draggedRef = ref;
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("text/plain", card.data.name);
      });
      label.addEventListener("dragend", () => {
        draggedRef = null;
        overview.classList.remove("is-card-drop");
      });
      label.addEventListener("pointerdown", (event) => startTouchDrag(event, ref, card));
      label.addEventListener("contextmenu", (event) => { if (event.pointerType === "touch") event.preventDefault(); });
      input.addEventListener("change", () => {
        selectedRef = ref;
        selectedSlot = -1;
        render();
        catalog.querySelector("input:checked")?.focus({ preventScroll: true });
      });
      return label;
    }));
    const card = UnifiedCards.get(selectedRef);
    if (card?.kind === "mythos") MythosCard.render(preview, card.data, (card.data.abilities || []).map((ability) => ability.name));
    else if (card) {
      MythosCard.clear(preview);
      BasicCard.render(preview, card.data);
    } else {
      MythosCard.clear(preview);
      preview.replaceChildren();
    }
    const copies = deck.filter((ref) => ref === selectedRef).length;
    document.querySelector("#deck-selected").textContent = card ? `${card.data.name} · ${copies} / ${UnifiedCards.copyLimit(card)} copies` : "No cards available.";
    document.querySelector("#add-deck-card").disabled = !card || !UnifiedCards.validDraft([...deck, selectedRef]);
    document.querySelector("#remove-deck-card").disabled = selectedSlot < 0 || selectedSlot >= deck.length;
    document.querySelector("#clear-deck").disabled = !deck.length;
  }

  function addCard(ref, index = drafts[player].length) {
    const deck = drafts[player];
    if (!UnifiedCards.validDraft([...deck, ref])) {
      status.textContent = "Cannot add that card: the deck is full, its copy limit is reached, or the deck contains unavailable cards.";
      return;
    }
    deck.splice(Math.min(index, deck.length), 0, ref);
    selectedSlot = Math.min(index, deck.length - 1);
    selectedRef = ref;
    kind = UnifiedCards.get(ref).kind;
    markDirty();
    render();
  }

  function showTeam() {
    browsePanel.hidden = true;
    form.hidden = false;
    document.querySelector("#team-editing-controls").hidden = false;
    browseButton.hidden = false;
    editButton.hidden = true;
    render();
  }

  function showCatalog(id) {
    const selected = MythosData.catalog.find((item) => item.id === id) || MythosData.catalog[0];
    if (!selected) {
      status.textContent = "The Mythos catalog is empty.";
      return;
    }
    browseOptions.replaceChildren(...MythosData.catalog.map((mythos) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "catalog-mythos";
      input.value = mythos.id;
      input.checked = mythos.id === selected.id;
      const content = document.createElement("span");
      MythosData.paintBiome(content, mythos);
      const image = document.createElement("img");
      image.src = mythos.image;
      image.alt = "";
      const name = document.createElement("span");
      name.textContent = mythos.name;
      content.append(image, name);
      label.append(input, content);
      return label;
    }));
    const stats = selected.baseStats;
    MythosCard.render(document.querySelector("#catalog-card"), selected, (selected.abilities || []).map((ability) => ability.name));
    const description = document.querySelector("#catalog-description");
    description.textContent = selected.description || "";
    description.hidden = !selected.description;
    const counts = stats.dice.reduce((result, die) => ({ ...result, [die]: (result[die] || 0) + 1 }), {});
    document.querySelector("#catalog-stats").replaceChildren(...[
      ["Health", stats.health], ["Move", stats.move], ["Defense dice", stats.defenseDice],
      ["Attack dice", Object.entries(counts).map(([type, count]) => `${count} ${type}`).join(" · ")],
    ].map(([label, value]) => {
      const item = document.createElement("div");
      const heading = document.createElement("span");
      const detail = document.createElement("strong");
      heading.textContent = label;
      detail.textContent = value;
      item.append(heading, detail);
      return item;
    }));
    const abilities = selected.abilities?.length ? selected.abilities.map((ability) => {
      const text = MythosAbilities.isAction(ability) ? "Deal 1 true damage to all adjacent Mythos." : MythosAbilities.displayText(ability);
      return text ? `${ability.name}: ${text}` : ability.name;
    }) : ["No abilities listed."];
    document.querySelector("#catalog-abilities").replaceChildren(...abilities.map((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }));
    form.hidden = true;
    document.querySelector("#team-editing-controls").hidden = true;
    browseButton.hidden = true;
    editButton.hidden = false;
    browsePanel.hidden = false;
  }

  async function openTeams(featuredId = null) {
    await refreshMythosData(15000);
    if (!MythosData.catalog.length) {
      showToast("No live Mythos are available. Check the sheet and try again.");
      return;
    }
    for (const side of [1, 2]) if (!drafts[side]) drafts[side] = window.onlineSession.getDeckDraft(side) || [];
    player = 1;
    playerSelect.value = "1";
    for (const side of [1, 2]) slotOf[side] = window.onlineSession.activeSlot(side);
    syncSlotSelect();
    selectedSlot = -1;
    status.textContent = !UnifiedCards.validDraft(drafts[1]) || !UnifiedCards.validDraft(drafts[2])
      ? "A saved deck contains invalid or unavailable cards. Review and remove them."
      : dirty[1] || dirty[2] ? "You have unsaved deck changes." : "";
    if (featuredId !== null) showCatalog(featuredId);
    else showTeam();
    if (!panel.open) panel.showModal();
  }

  document.querySelector("#open-teams").addEventListener("click", () => openTeams());
  document.querySelector("#featured-view").addEventListener("click", () => openTeams(commanderShowcase.currentId));
  document.querySelector("#profile-teams").addEventListener("click", () => {
    document.querySelector("#profile-panel").close();
    openTeams();
  });
  document.querySelector("#close-teams").addEventListener("click", () => panel.close());
  browseButton.addEventListener("click", () => showCatalog(MythosData.catalog[0]?.id));
  editButton.addEventListener("click", showTeam);
  browseOptions.addEventListener("change", (event) => {
    showCatalog(event.target.value);
    browseOptions.querySelector("input:checked")?.focus({ preventScroll: true });
  });
  function syncSlotSelect() {
    slotSelect.value = String(slotOf[player]);
    [...slotSelect.options].forEach((option, index) => {
      const saved = window.onlineSession.getSlot(index) || (index === window.onlineSession.activeSlot(player) ? window.onlineSession.getDeck(player) : null);
      option.textContent = `Deck ${index + 1}${saved ? "" : " (empty)"}${index === window.onlineSession.activeSlot(player) ? " · active" : ""}`;
    });
  }
  slotSelect.addEventListener("change", () => {
    const slot = Number(slotSelect.value);
    if (dirty[player] && !window.confirm("Discard unsaved changes to this deck?")) { slotSelect.value = String(slotOf[player]); return; }
    slotOf[player] = slot;
    const online = window.onlineSession;
    if (online.getSlot(slot) && online.activateSlot(player, slot)) {
      drafts[player] = online.getSlot(slot);
      status.textContent = `Deck ${slot + 1} is now Player ${player}'s active deck.`;
    } else {
      drafts[player] = slot === online.activeSlot(player) ? online.getDeckDraft(player) || [] : [];
      status.textContent = `Deck ${slot + 1} is empty. Build it and save to make it active for Player ${player}.`;
    }
    dirty[player] = false;
    selectedSlot = -1;
    syncSlotSelect();
    render();
  });
  playerSelect.addEventListener("change", () => {
    player = Number(playerSelect.value);
    syncSlotSelect();
    selectedSlot = -1;
    draggedRef = null;
    overview.classList.remove("is-card-drop");
    render();
  });
  for (const [id, value] of [["#team-tab-mythos", "mythos"], ["#team-tab-basics", "basic"]]) {
    document.querySelector(id).addEventListener("click", () => { kind = value; selectedRef = null; selectedSlot = -1; render(); });
  }
  document.querySelector("#add-deck-card").addEventListener("click", () => {
    addCard(selectedRef);
  });
  // Touch screens have no HTML5 drag and drop, so a long press on a card starts a pointer-driven drag instead.
  function startTouchDrag(event, ref, card) {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    event.currentTarget.draggable = false;
    const startX = event.clientX, startY = event.clientY;
    let x = startX, y = startY, ghost = null, timer = null;
    const finish = (drop) => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.removeEventListener("touchmove", block);
      overview.classList.remove("is-card-drop");
      ghost?.remove();
      if (ghost) {
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 400);
      }
      if (!ghost || !drop) return;
      const over = document.elementFromPoint(x, y);
      if (!over || !overview.contains(over) && over !== overview) return;
      const slot = over.closest(".team-slot");
      const index = slot ? Array.prototype.indexOf.call(overview.children, slot) : drafts[player].length;
      addCard(ref, index < 0 ? drafts[player].length : index);
    };
    const block = (touch) => { if (ghost) touch.preventDefault(); };
    const move = (moveEvent) => {
      x = moveEvent.clientX;
      y = moveEvent.clientY;
      if (!ghost) {
        if (Math.hypot(x - startX, y - startY) > 10) finish(false);
        return;
      }
      ghost.style.transform = `translate(${x - 40}px, ${y - 40}px)`;
      const over = document.elementFromPoint(x, y);
      overview.classList.toggle("is-card-drop", Boolean(over && (over === overview || overview.contains(over))));
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    timer = setTimeout(() => {
      ghost = document.createElement("div");
      ghost.className = "team-drag-ghost";
      const image = document.createElement("img");
      image.src = card.data.image;
      image.alt = "";
      ghost.append(image);
      ghost.style.transform = `translate(${x - 40}px, ${y - 40}px)`;
      document.body.append(ghost);
      navigator.vibrate?.(15);
    }, 350);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    document.addEventListener("touchmove", block, { passive: false });
  }

  catalog.addEventListener("click", (event) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  overview.addEventListener("dragover", (event) => {
    if (!draggedRef) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    overview.classList.add("is-card-drop");
  });
  overview.addEventListener("dragleave", (event) => {
    if (!overview.contains(event.relatedTarget)) overview.classList.remove("is-card-drop");
  });
  overview.addEventListener("drop", (event) => {
    if (!draggedRef) return;
    event.preventDefault();
    const slot = event.target.closest(".team-slot");
    const index = slot ? Array.prototype.indexOf.call(overview.children, slot) : drafts[player].length;
    const ref = draggedRef;
    draggedRef = null;
    overview.classList.remove("is-card-drop");
    addCard(ref, index < 0 ? drafts[player].length : index);
  });
  document.querySelector("#remove-deck-card").addEventListener("click", () => {
    if (selectedSlot < 0) return;
    drafts[player].splice(selectedSlot, 1);
    selectedSlot = -1;
    markDirty();
    render();
  });
  document.querySelector("#clear-deck").addEventListener("click", () => {
    if (!drafts[player].length || !window.confirm(`Clear Player ${player}'s deck draft?`)) return;
    drafts[player] = [];
    selectedSlot = -1;
    markDirty();
    render();
  });
  document.querySelector("#random-fill-team").addEventListener("click", () => {
    try {
      drafts[player] = UnifiedCards.fill([]);
      selectedSlot = -1;
      markDirty();
      render();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const deck = drafts[player];
    if (!UnifiedCards.validDeck(deck)) {
      status.textContent = "Choose exactly 20 cards, including at least 6 Mythos, within the copy limits.";
      return;
    }
    if (window.onlineSession.saveDeck(player, deck, slotOf[player])) {
      syncSlotSelect();
      dirty[player] = false;
      startStatus.textContent = "";
      status.textContent = `Player ${player} deck saved for the next match.`;
    } else status.textContent = "Could not save this deck.";
  });
  function refreshBuilder() {
    if (!panel.open) return;
    if (browsePanel.hidden) {
      render();
      if (!UnifiedCards.validDraft(drafts[player])) status.textContent = "Some saved cards are no longer available. Review your deck.";
    } else showCatalog(browseOptions.querySelector("input:checked")?.value);
  }
  MythosData.onUpdate(refreshBuilder);
  BasicCards.onUpdate(refreshBuilder);
  mode.addEventListener("change", () => { startStatus.textContent = ""; });
  document.querySelector("#start-local").addEventListener("click", async () => {
    await refreshMythosData(15000);
    function reject(message) { status.textContent = message; startStatus.textContent = message; }
    if (window.onlineSession.inRoom) return reject("Leave the online room before starting a local match.");
    if (BasicCards.source === "unavailable") return reject("The basic card catalog is unavailable. Connect to the sheet to play.");
    if (!UnifiedCards.canBuild()) return reject("Not enough live cards are available to build a legal deck.");
    const decks = [window.onlineSession.getDeck(1), window.onlineSession.getDeck(2)];
    if (mode.value === "custom" && (decks.some((deck) => !deck) || dirty[1] || dirty[2])) return reject("Build and save a complete deck for each player first.");
    if (mode.value === "ai-custom" && (!decks[0] || dirty[1])) return reject("Build and save a complete deck for Player 1 first.");
    localTeams = mode.value === "custom" ? decks : null;
    localAI = mode.value.startsWith("ai");
    localAITeam = mode.value === "ai-custom" ? decks[0] : null;
    startStatus.textContent = "";
    if (panel.open) panel.close();
    startMap(!hasStartedMatch && urlSeed && MAP_SEED_PATTERN.test(urlSeed) ? urlSeed : randomMapSeed());
    showGameView();
    showToast(localTeams ? "Saved decks are ready." : localAI ? "Versus AI is ready. You are Player 1." : "Random decks are ready.");
  });
})();
