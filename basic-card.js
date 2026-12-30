const BasicCard = (() => {
  function render(target, card) {
    if (!card) {
      target.replaceChildren();
      return;
    }
    const element = document.createElement("div");
    element.className = "basic-card";
    const summoner = card.type === "Summoner";
    element.setAttribute("aria-label", `${card.name}, ${card.type}, ${summoner ? "no mana cost" : `${card.cost} mana`}`);
    const art = document.createElement("img");
    art.className = "basic-card-art";
    art.src = card.image;
    art.alt = "";
    const frame = document.createElement("img");
    frame.className = "basic-card-frame";
    frame.src = `assets/Card/MythosTCG_Basic_${card.type}.png`;
    frame.alt = "";
    const title = document.createElement("div");
    title.className = "basic-card-title";
    const name = document.createElement("strong");
    name.textContent = card.name;
    const cost = document.createElement("strong");
    cost.textContent = summoner ? "" : card.cost;
    title.append(name, cost);
    const text = document.createElement("div");
    text.className = "basic-card-text";
    text.textContent = card.text;
    const tags = document.createElement("div");
    tags.className = "basic-card-tags";
    tags.textContent = card.tags.join(" · ");
    element.append(art, frame, title, text, tags);
    target.replaceChildren(element);
  }
  return { render };
})();
