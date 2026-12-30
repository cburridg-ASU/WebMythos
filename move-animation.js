(function (root) {
  // Ability movement styles: "snap" vanishes and reappears, "dash" is a fast straight pounce, anything else glides.
  const styles = { "sand crawler": "snap", dive: "snap", "feral lunge": "dash", "horn charge": "dash" };
  const STEP_MS = 240;
  const DASH_STEP_MS = 120;
  const SNAP_MS = 200;

  const hints = new Map();
  const active = new Map();
  let busyUntil = 0;

  const styleFor = (abilityName) => styles[String(abilityName || "").trim().toLowerCase()] || "glide";

  // A hint says how the next move of a unit should look: { ability, path }. Without one the move glides in a straight line.
  function hint(unitId, info) {
    hints.set(unitId, info);
  }

  function inferStyle(unit, distance) {
    if (distance <= (unit.move || 1)) return "glide";
    const named = (unit.abilities || []).map((ability) => styleFor(ability.name)).find((style) => style !== "glide");
    return named || "glide";
  }

  const remaining = () => Math.max(0, busyUntil - Date.now());
  const isMoving = (unitId) => active.has(unitId);
  const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function cellFor(board, spot) {
    return board.querySelector(`.cell[data-x="${spot.x}"][data-y="${spot.y}"]`);
  }

  function ghostFor(destination, piece) {
    const ghost = document.createElement("span");
    ghost.className = "move-ghost";
    ghost.style.left = destination.style.left;
    ghost.style.top = destination.style.top;
    ghost.style.width = destination.style.width || `${destination.offsetWidth}px`;
    ghost.style.height = destination.style.height || `${destination.offsetHeight}px`;
    const copy = piece.cloneNode(true);
    copy.style.visibility = "visible";
    ghost.append(copy);
    return ghost;
  }

  function glideFrames(offsets, dash) {
    const steps = offsets.length - 1;
    const stretch = dash ? "scale(1.28, .8)" : "scale(1.1, .92)";
    const squash = dash ? "scale(1.18, .84)" : "scale(1.1, .9)";
    const at = (offset, extra = "") => `translate(${offset.x}px, ${offset.y}px) ${extra}`.trim();
    const frames = [{ transform: at(offsets[0], "scale(1)"), offset: 0 }];
    for (let index = 0; index < steps; index += 1) {
      const from = offsets[index];
      const to = offsets[index + 1];
      const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - (dash ? 0 : 7) };
      frames.push({ transform: at(middle, stretch), offset: (index + 0.5) / steps });
      const last = index === steps - 1;
      if (!last) frames.push({ transform: at(to, squash), offset: (index + 0.92) / steps });
      else frames.push({ transform: at(to, squash), offset: 0.93 }, { transform: at(to, "scale(1)"), offset: 1 });
    }
    return frames.sort((first, second) => first.offset - second.offset);
  }

  function finish(unitId, board, ghosts) {
    ghosts.forEach((ghost) => ghost.remove());
    active.delete(unitId);
    board.querySelectorAll(`.piece[data-unit-id="${unitId}"]`).forEach((piece) => { piece.style.visibility = ""; });
  }

  // Animates a unit that has already been drawn at `to`. Returns true when an animation started.
  function play(board, layer, unit, from, to) {
    if (reducedMotion() || !layer) return false;
    const destination = cellFor(board, to);
    const origin = cellFor(board, from);
    const piece = destination?.querySelector(".piece");
    if (!destination || !origin || !piece) return false;

    const info = hints.get(unit.id);
    hints.delete(unit.id);
    const dx = Math.abs(from.x - to.x);
    const dy = Math.abs(from.y - to.y);
    const distance = Math.max(dy, dx + Math.floor(dy / 2));
    const style = info?.ability ? styleFor(info.ability) : inferStyle(unit, distance);

    const target = destination.getBoundingClientRect();
    const offsetOf = (spot) => {
      const rect = cellFor(board, spot)?.getBoundingClientRect() || target;
      return { x: rect.left - target.left, y: rect.top - target.top };
    };
    const route = info?.path?.length && info.path[info.path.length - 1].x === to.x && info.path[info.path.length - 1].y === to.y
      ? [from, ...info.path] : [from, to];

    active.get(unit.id)?.cancel();
    piece.style.visibility = "hidden";
    const ghosts = [];
    const animations = [];
    let duration;

    if (style === "snap") {
      duration = SNAP_MS * 2;
      const leaving = ghostFor(destination, piece);
      const start = offsetOf(from);
      leaving.style.transform = `translate(${start.x}px, ${start.y}px)`;
      const arriving = ghostFor(destination, piece);
      layer.append(leaving, arriving);
      ghosts.push(leaving, arriving);
      animations.push(
        leaving.animate([
          { transform: `translate(${start.x}px, ${start.y}px) scale(1) rotate(0)`, opacity: 1 },
          { transform: `translate(${start.x}px, ${start.y}px) scale(.1, 1.5) rotate(25deg)`, opacity: 0 },
        ], { duration: SNAP_MS, easing: "ease-in", fill: "forwards" }),
        arriving.animate([
          { transform: "scale(.1, 1.5) rotate(-25deg)", opacity: 0, offset: 0 },
          { transform: "scale(1.15, .88)", opacity: 1, offset: .7 },
          { transform: "scale(1)", opacity: 1, offset: 1 },
        ], { duration: SNAP_MS, delay: SNAP_MS, easing: "ease-out", fill: "both" }),
      );
    } else {
      const dash = style === "dash";
      const steps = route.length - 1;
      duration = Math.min(dash ? 520 : 1400, Math.max(dash ? 240 : 280, steps * (dash ? DASH_STEP_MS : STEP_MS)));
      const ghost = ghostFor(destination, piece);
      layer.append(ghost);
      ghosts.push(ghost);
      animations.push(ghost.animate(glideFrames(route.map(offsetOf), dash), { duration, easing: "ease-in-out", fill: "both" }));
    }

    busyUntil = Math.max(busyUntil, Date.now() + duration + 60);
    const handle = { cancel: () => { animations.forEach((animation) => animation.cancel()); finish(unit.id, board, ghosts); } };
    active.set(unit.id, handle);
    Promise.all(animations.map((animation) => animation.finished)).then(() => {
      if (active.get(unit.id) === handle) finish(unit.id, board, ghosts);
    }, () => {});
    return true;
  }

  // Called after the board is redrawn so pieces still in flight stay hidden under their ghosts.
  function hideMoving(board) {
    for (const unitId of active.keys()) {
      // Only the pieces on hexes: the ghost is a copy with the same unit id and must stay visible.
      board.querySelectorAll(`.cell .piece[data-unit-id="${unitId}"]`).forEach((piece) => { piece.style.visibility = "hidden"; });
    }
  }

  const api = { hint, play, hideMoving, remaining, isMoving, styleFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.MoveAnimation = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
