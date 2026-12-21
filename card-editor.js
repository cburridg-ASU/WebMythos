(() => {
  const dialog = document.querySelector("#card-editor");
  const login = document.querySelector("#card-editor-login");
  const password = document.querySelector("#card-editor-password");
  const workspace = document.querySelector("#card-editor-workspace");
  const status = document.querySelector("#card-editor-status");
  const mythosSelect = document.querySelector("#card-editor-mythos");
  const background = document.querySelector("#card-editor-background");
  const x = document.querySelector("#card-editor-x");
  const y = document.querySelector("#card-editor-y");
  const zoom = document.querySelector("#card-editor-zoom");
  const preview = document.querySelector("#card-editor-preview");
  let token = "";

  function currentMythos() {
    return MythosData.catalog.find((item) => item.id === mythosSelect.value);
  }
  function previewCard() {
    const mythos = currentMythos();
    if (!mythos) return;
    MythosCard.render(preview, mythos, (mythos.abilities || []).slice(0, 2).map((ability) => ability.name));
  }
  function loadControls() {
    const mythos = currentMythos();
    if (!mythos) return;
    const layout = { ...MythosCard.defaultLayout, ...(globalThis.MythosCardLayouts[mythos.id] || {}) };
    background.value = layout.background;
    x.value = layout.x;
    y.value = layout.y;
    zoom.value = layout.zoom;
    previewCard();
  }
  function updateLayout() {
    const mythos = currentMythos();
    if (!mythos) return;
    globalThis.MythosCardLayouts[mythos.id] = {
      background: background.value, x: Number(x.value), y: Number(y.value), zoom: Number(zoom.value),
    };
    previewCard();
    document.dispatchEvent(new Event("mythos-card-layouts-changed"));
    status.textContent = "Preview updated. Export the layouts to publish your changes.";
  }
  async function post(url, body, authorization) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(authorization ? { Authorization: `Bearer ${authorization}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error || `Editor request failed (${response.status}).`);
    }
    return response;
  }

  document.addEventListener("keydown", (event) => {
    if (!event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey || event.key.toLowerCase() !== "d" || event.repeat) return;
    event.preventDefault();
    if (dialog.open) return;
    status.textContent = location.protocol === "file:" ? "Open the game through the local Node server to use the editor." : "";
    dialog.showModal();
    password.focus();
  });
  document.querySelector("#close-card-editor").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    token = "";
    password.value = "";
    login.hidden = false;
    workspace.hidden = true;
  });
  login.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.textContent = "Unlocking editor…";
    try {
      const response = await post("/api/card-editor/login", { password: password.value });
      token = (await response.json()).token;
      password.value = "";
      await refreshMythosData(15000);
      if (!MythosData.catalog.length) throw new Error("No live Mythos are available. Check the sheet and try again.");
      if (!globalThis.MythosBackgrounds?.length) throw new Error("No backgrounds are available. Refresh the background manifest.");
      mythosSelect.replaceChildren(...MythosData.catalog.map((item) => new Option(item.name, item.id)));
      background.replaceChildren(...globalThis.MythosBackgrounds.map((path) => new Option(path.split("/").pop(), path)));
      login.hidden = true;
      workspace.hidden = false;
      status.textContent = "";
      loadControls();
      mythosSelect.focus();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  mythosSelect.addEventListener("change", loadControls);
  for (const control of [background, x, y, zoom]) control.addEventListener("input", updateLayout);
  document.querySelector("#card-editor-export").addEventListener("click", async () => {
    try {
      const response = await post("/api/card-editor/export", globalThis.MythosCardLayouts, token);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "card-layouts.js";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = "Exported. Replace card-layouts.js in the project and deploy it to publish.";
    } catch (error) {
      status.textContent = error.message;
    }
  });
})();
