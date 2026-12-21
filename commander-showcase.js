const CommanderShowcase = (() => {
  function create(catalog, elements, random = Math.random) {
    let featuredId = null;

    function render(mythos) {
      featuredId = mythos.id;
      elements.image.src = mythos.image;
      elements.name.textContent = mythos.name;
      elements.container.hidden = false;
    }

    function next() {
      const alternatives = catalog.filter((mythos) => mythos.id !== featuredId);
      const candidates = alternatives.length ? alternatives : catalog;
      if (!candidates.length) {
        elements.container.hidden = true;
        console.error("Cannot feature a Mythos: the catalog is empty.");
        return;
      }
      render(candidates[Math.floor(random() * candidates.length)]);
    }

    function sync() {
      const current = catalog.find((mythos) => mythos.id === featuredId);
      if (current) render(current);
      else next();
    }

    return { next, sync };
  }

  return { create };
})();

if (typeof module !== "undefined") module.exports = CommanderShowcase;
