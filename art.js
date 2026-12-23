const ART_SOURCE_ROOT = ".github/workflows/Assets/2D";
const ART_FOLDERS = {
  backgrounds: "Background",
  board: "Board",
  characters: "Characters",
  monsters: "Mythos",
  ui: "Web",
};

function artUrl(category, filename) {
  if (category === "board" && /^(?:OceanBiome|2?Base[1-5])\.png$/.test(filename)) return `assets/board/${filename}`;
  if (location.protocol !== "file:") return `assets/${category}/${filename}`;
  const folder = category === "backgrounds" && filename === "CardBack.png" ? "Web" : ART_FOLDERS[category];
  return `${ART_SOURCE_ROOT}/${folder}/${filename}`;
}

document.querySelector(".wordmark-mark").src = artUrl("ui", "Token Back.png");
document.querySelector(".door-backdrop").style.backgroundImage = `url("${artUrl("backgrounds", "CardBack.png")}")`;
document.querySelectorAll(".biome-backdrop").forEach((backdrop) => {
  if (backdrop.dataset.biome !== "Ocean") {
    backdrop.style.backgroundImage = `url("${artUrl("backgrounds", `${backdrop.dataset.biome}.png`)}")`;
  }
});