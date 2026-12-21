const CommanderBackdrop = (() => {
  function preload(src) {
    const image = new Image();
    image.src = src;
    return image.decode();
  }

  function create(scenes, images, { random = Math.random, timers = globalThis, isMotionReduced = () => false, loadImage = preload } = {}) {
    const layers = Array.from(scenes);
    const backgrounds = Array.from(images);
    if (layers.length !== 2) throw new Error("Cannot rotate backgrounds: two scene layers are required.");
    if (!backgrounds.length) throw new Error("Cannot rotate backgrounds: no landscapes were found.");
    let current = -1;
    let activeLayer = -1;
    let interval = null;
    let cleanup = null;
    let generation = 0;
    let loading = false;

    function finishTransition() {
      if (cleanup !== null) timers.clearTimeout(cleanup);
      cleanup = null;
      layers.forEach((layer, index) => {
        if (index !== activeLayer) layer.classList.remove("is-active");
      });
    }

    function next(force = false) {
      if (loading || (current >= 0 && backgrounds.length === 1)) return;
      const count = backgrounds.length - (current >= 0 && backgrounds.length > 1 ? 1 : 0);
      let selected = Math.floor(random() * count);
      if (current >= 0 && backgrounds.length > 1 && selected >= current) selected++;
      const request = generation;
      loading = true;
      Promise.resolve().then(() => loadImage(backgrounds[selected])).then(() => {
        if (request !== generation) return;
        loading = false;
        if (!force && isMotionReduced()) return;
        show(selected);
      }, (error) => {
        if (request !== generation) return;
        loading = false;
        console.error(`Cannot load background ${backgrounds[selected]}:`, error);
      });
    }

    function show(selected) {
      finishTransition();
      const previous = activeLayer;
      if (previous >= 0) layers[previous].style.zIndex = "1";
      current = selected;
      activeLayer = previous < 0 ? 0 : 1 - previous;
      const layer = layers[activeLayer];
      layer.style.setProperty("--landscape", `url("${backgrounds[current]}")`);
      layer.style.zIndex = "2";
      if (previous < 0) layer.style.transition = "none";
      layer.classList.add("is-active");
      if (previous >= 0) {
        cleanup = timers.setTimeout(finishTransition, 4000);
      } else {
        // Establish the first scene before enabling crossfades.
        void layer.offsetWidth;
        layer.style.transition = "";
      }
    }

    function start() {
      if (interval !== null) return;
      next(true);
      interval = timers.setInterval(() => {
        if (!isMotionReduced()) next();
      }, 24000);
    }

    function stop() {
      if (interval !== null) timers.clearInterval(interval);
      interval = null;
      generation++;
      loading = false;
      finishTransition();
    }

    return { start, stop };
  }

  return { create };
})();

if (typeof module !== "undefined") module.exports = CommanderBackdrop;
