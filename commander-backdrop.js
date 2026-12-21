const CommanderBackdrop = (() => {
  function create(scenes, { random = Math.random, timers = globalThis, isMotionReduced = () => false } = {}) {
    const backgrounds = Array.from(scenes);
    if (!backgrounds.length) throw new Error("Cannot rotate backgrounds: no landscapes were found.");
    let current = -1;
    let interval = null;
    let cleanup = null;

    function finishTransition() {
      if (cleanup !== null) timers.clearTimeout(cleanup);
      cleanup = null;
      backgrounds.forEach((background, index) => {
        if (index !== current) background.classList.remove("is-active");
      });
    }

    function next() {
      finishTransition();
      const count = backgrounds.length - (current >= 0 && backgrounds.length > 1 ? 1 : 0);
      let selected = Math.floor(random() * count);
      if (current >= 0 && backgrounds.length > 1 && selected >= current) selected++;
      const previous = current;
      if (previous >= 0) backgrounds[previous].style.zIndex = "1";
      current = selected;
      backgrounds[current].style.zIndex = "2";
      if (previous < 0) backgrounds[current].style.transition = "none";
      backgrounds[current].classList.add("is-active");
      if (previous >= 0) {
        cleanup = timers.setTimeout(finishTransition, 4000);
      } else {
        // Establish the first scene before enabling crossfades.
        void backgrounds[current].offsetWidth;
        backgrounds[current].style.transition = "";
      }
    }

    function start() {
      if (interval !== null) return;
      next();
      interval = timers.setInterval(() => {
        if (!isMotionReduced()) next();
      }, 24000);
    }

    function stop() {
      if (interval !== null) timers.clearInterval(interval);
      interval = null;
      finishTransition();
    }

    return { start, stop };
  }

  return { create };
})();

if (typeof module !== "undefined") module.exports = CommanderBackdrop;
