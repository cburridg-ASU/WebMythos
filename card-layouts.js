// CARD BACKGROUND LAYOUTS
// Find a Mythos by name and edit the numbers in its block below.
// Background images are in assets/backgrounds. Use an orig<number>.png filename.
// x/y move the background from the center (%): positive is right/down.
// width/height size the background (%); use "auto" to keep its proportions.
// Optional Mythos settings (add them inside a block when needed):
//   mythosScale: 1.2       size multiplier (default 1)
//   mythosX: -5             horizontal offset (%)
//   mythosY: 3              vertical offset (%)
//   mythosFlip: true        flip horizontally
//   mythosRotation: 15     rotate clockwise in degrees
//   itemPanel: false        hide the item panel for full-art cards
// Unless it is Hydrake, orig1.png is a placeholder: a similar-biome background
// is borrowed until you select a different background.
// Names follow the artwork; sheet-name differences are noted beside the entry.
// Sections reflect the sheet on 2026-12-29. Move entries as live status changes.

globalThis.MythosCardLayouts = {

  // ========================================================================
  // LIVE MYTHOS - currently available as deck cards
  // ========================================================================

  Akontista: {
    background: "orig13.png",
    x: -10,
    y: -5,
    width: "auto",
    height: 100,
    mythosScale: 1.2,
    mythosX: -5,
    mythosY: .5,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Armordillo: {
    background: "orig36.png",
    x: 20,
    y: -17,
    width: "auto",
    height: 120,
    mythosScale: 1.1,
    mythosX: -5,
    mythosY: .5,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Barbearian: {
    background: "orig6.png",
    x: -30,
    y: -58,
    width: "auto",
    height: 152,
    mythosScale: 1,
    mythosX: 5,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Baroosa: {
    background: "orig43.png",
    x: -73,
    y: -35,
    width: "auto",
    height: 170,
    mythosScale: 1,
    mythosX: 2,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Belloom: {
    background: "orig11.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
    mythosScale: .88,
    mythosX: 0,
    mythosY: -3,
    mythosRotation: -8,
    mythosFlip: false,
  },

  "Night Boris": { // Sheet name: Boris
    background: "orig16.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
    mythosScale: 1.2,
    mythosX: -8,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: true
  ,
  },

  Bullush: {
    background: "orig8.png",
    x: 0,
    y: -55,
    width: "auto",
    height: 180,
    mythosScale: 1.11,
    mythosX: -2,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Bwobble: {
    background: "orig14.png",
    x: 50,
    y: -30,
    width: "auto",
    height: 100,
    mythosScale: 1,
    mythosX: 10,
    mythosY: -2,
    mythosRotation: 14,
    mythosFlip: true,
  },

  Crystoderm: {
    background: "orig48.png",
    x: 60,
    y: -30,
    width: "auto",
    height: 100,
    mythosScale: 1.2,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Denferno: {
    background: "orig49.png",
    x: 32,
    y: -10,
    width: "auto",
    height: 80,
    mythosScale: 1,
    mythosX: 2,
    mythosY: 0,
    mythosRotation: -4,
    mythosFlip: true,
  },

  Devouworm: {
    background: "orig42.png",
    x: -5,
    y: -10,
    width: "auto",
    height: 70,
    mythosScale: 1.2,
    mythosX: -8,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  "Dragoon Magi": {
    background: "orig25.png",
    x: -46,
    y: -40,
    width: "auto",
    height: 100,
    mythosScale: 1.2,
    mythosX: 0,
    mythosY: -2,
    mythosRotation: 0,
    mythosFlip: true,
  },

  "Dum Roc": {
    background: "orig2.png",
    x: 20,
    y: -23,
    width: "auto",
    height: 75,
    mythosScale: 0.75,
    mythosX: -5,
    mythosY: 3,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Elcian: {
    background: "orig18.png",
    x: 0,
    y: -22,
    width: "auto",
    height: 60,
    mythosScale: 1.2,
    mythosX: -2,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Fiasco: {
    background: "orig16.png",
    x: -10,
    y: -19,
    width: "auto",
    height: 80,
    mythosScale: 1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Flariot: {
    background: "orig12.png",
    x: 0,
    y: -13,
    width: "auto",
    height: 90,
    mythosScale: 1,
    mythosX: 7,
    mythosY: -2,
    mythosRotation: -4,
    mythosFlip: true,
  },

  Foliodile: {
    background: "orig4.png",
    x: 36,
    y: -45,
    width: "auto",
    height: 120,
    mythosScale: .9,
    mythosX: -6,
    mythosY: 2,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Geckodon: {
    background: "orig39.png",
    x: 0,
    y: -35,
    width: "auto",
    height: 85,
    mythosScale: 1.2,
    mythosX: 0,
    mythosY: 1,
    mythosRotation: -5,
    mythosFlip: false,
  },

  Glastreorb: {
    background: "orig24.png",
    x: 0,
    y: -15,
    width: "auto",
    height: 70,
    mythosScale: 1.05,
    mythosX: 0,
    mythosY: -1,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Graviter: {
    background: "orig52.png",
    x: -10,
    y: 0,
    width: "auto",
    height: 90,
    mythosScale: 1.1,
    mythosX: 0,
    mythosY: -1.25,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Grimbly: {
    background: "orig16.png",
    x: 50,
    y: 0,
    width: "auto",
    height: 100,
    mythosScale: 1.1,
    mythosX: -5,
    mythosY: -2,
    mythosRotation: 10,
    mythosFlip: false,
  },

  Grimic: {
    background: "orig52.png",
    x: -20,
    y: -27,
    width: "auto",
    height: 110,
    mythosScale: 1,
    mythosX: 5,
    mythosY: -2,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Hydrake: {
    background: "orig1.png",
    x: 40,
    y: -17,
    width: "auto",
    height: 80,
    mythosScale: 1.2,
    mythosX: 8,
    mythosY: 0,
    mythosRotation: -10,
    mythosFlip: true,
  },

  Hyemire: {
    background: "orig5.png",
    x: -25,
    y: -40,
    width: "auto",
    height: 95,
    mythosScale: 1.2,
    mythosX: -3,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Iglortoise: {
    background: "orig27.png",
    x: -35,
    y: -35,
    width: "auto",
    height: 90,
    mythosScale: 1,
    mythosX: 2,
    mythosY: -1,
    mythosRotation: -10,
    mythosFlip: false,
  },

  Kash: {
    background: "orig23.png",
    x: 0,
    y: -15,
    width: "auto",
    height: 60,
    mythosScale: 1.2,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Leawi: {
    background: "orig7.png",
    x: 0,
    y: -35,
    width: "auto",
    height: 140,
    mythosScale: 0.85,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Loch: {
    background: "orig14.png",
    x: -30,
    y: -30,
    width: "auto",
    height: 100,
    mythosScale: 1,
    mythosX: 4,
    mythosY: -1,
    mythosRotation: 10,
    mythosFlip: true,
  },

  Membrain: { // Sheet name: Membrane
    background: "orig16.png",
    x: -90,
    y: 0,
    width: "auto",
    height: 120,
    mythosScale: 1,
    mythosX: -3,
    mythosY: -2,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Necross: {
    background: "orig52.png",
    x: 70,
    y: -44,
    width: "auto",
    height: 108,
    mythosScale: 1.1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Mantark: { // Sheet name: Oasis Mantark
    background: "orig50.png",
    x: 6,
    y: -30,
    width: "auto",
    height: 80,
    mythosScale: 1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Percula: {
    background: "orig51.png",
    x: -88,
    y: -30,
    width: "auto",
    height: 130,
    mythosScale: 1,
    mythosX: 2.5,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Polyp: {
    background: "orig50.png",
    x: -60,
    y: -30,
    width: "auto",
    height: 100,
    mythosScale: 1.1,
    mythosX: 5,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Orcaboom: { // Sheet name: Porplode
    background: "orig34.png",
    x: -10,
    y: -23,
    width: "auto",
    height: 75,
    mythosScale: 1.1,
    mythosX: -2,
    mythosY: -1.5,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Raptear: {
    background: "orig41.png",
    x: 30,
    y: -28,
    width: "auto",
    height: 110,
    mythosScale: 1,
    mythosX: 8,
    mythosY: -2,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Runactanid: {
    background: "orig46.png",
    x: -2,
    y: 0,
    width: "auto",
    height: 90,
    mythosScale: 1,
    mythosX: 0,
    mythosY: -2,
    mythosRotation: -20,
    mythosFlip: false,
  },

  "Saber Stegosaur": {
    background: "orig30.png",
    x: 0,
    y: -25,
    width: "auto",
    height: 80,
    mythosScale: 1.1,
    mythosX: -4,
    mythosY: -2,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Sherm: {
    background: "orig38.png",
    x: 0,
    y: -50,
    width: "auto",
    height: 120,
    mythosScale: 1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  "Shimmering Welp": {
    background: "orig33.png",
    x: 0,
    y: -20,
    width: "auto",
    height: 110,
    mythosScale: .9,
    mythosX: -2,
    mythosY: 0,
    mythosRotation: 15,
    mythosFlip: true,
  },

  Shiverine: {
    background: "orig19.png",
    x: -20,
    y: -15,
    width: "auto",
    height: 115,
    mythosScale: 1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Sirius: {
    background: "orig3.png",
    x: 0,
    y: -20,
    width: "auto",
    height: 100,
    mythosScale: 1,
    mythosX: 0,
    mythosY: -2,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Slab: {
    background: "orig47.png",
    x: -53,
    y: -35,
    width: "auto",
    height: 90,
    mythosScale: 1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Snolipoli: {
    background: "orig35.png",
    x: 40,
    y: -50,
    width: "auto",
    height: 130,
    mythosScale: .8,
    mythosX: 10,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Spine: {
    background: "orig41.png",
    x: -120,
    y: -35,
    width: "auto",
    height: 140,
    mythosScale: 1,
    mythosX: 0,
    mythosY: -2,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Stagger: {
    background: "orig37.png",
    x: 33,
    y: 22,
    width: "auto",
    height: 130,
    mythosScale: 0.7,
    mythosX: 4,
    mythosY: -5,
    mythosRotation: -15,
    mythosFlip: false,
  },

  "Static Imp": {
    background: "orig10.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
    mythosScale: .9,
    mythosX: 5,
    mythosY: -1,
    mythosRotation: -10,
    mythosFlip: true,
  },

  Suraxu: {
    background: "orig52.png",
    x: -60,
    y: -30,
    width: "auto",
    height: 100,
    mythosScale: 1.1,
    mythosX: 5,
    mythosY: -2,
    mythosRotation: -7,
    mythosFlip: true,
  },

  Tatsu: {
    background: "orig21.png",
    x: -25,
    y: 4,
    width: "auto",
    height: 95,
    mythosScale: 1.2,
    mythosX: 3,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Theagle: {
    background: "orig44.png",
    x: 5,
    y: -20,
    width: "auto",
    height: 100,
    mythosScale: .9,
    mythosX: -10,
    mythosY: -1,
    mythosRotation: 10,
    mythosFlip: false,
  },

  Topaz: {
    background: "orig44.png",
    x: 65,
    y: -30,
    width: "auto",
    height: 100,
    mythosScale: 1.1,
    mythosX: 0,
    mythosY: -1,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Tornubus: {
    background: "orig14.png",
    x: 70,
    y: 0,
    width: "auto",
    height: 100,
    mythosScale: 1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Turberus: { // Artwork: Turborus
    background: "orig26.png",
    x: 3,
    y: -6,
    width: "auto",
    height: 80,
    mythosScale: 1.2,
    mythosX: -3,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Warrex: {
    background: "orig23.png",
    x: -70,
    y: -40,
    width: "auto",
    height: 100,
    mythosScale: 1.1,
    mythosX: -3,
    mythosY: -1.5,
    mythosRotation: 0,
    mythosFlip: false,
  },

  Willowidow: { // Sheet name: Willow Widow
    background: "orig5.png",
    x: -70,
    y: -30,
    width: "auto",
    height: 100,
    mythosScale: 1,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: true,
  },

  Yaga: {
    background: "orig47.png",
    x: -73,
    y: -40,
    width: "auto",
    height: 100,
    mythosScale: 1.2,
    mythosX: 0,
    mythosY: 0,
    mythosRotation: 0,
    mythosFlip: false,
  },

  "Layer 118": { // Sheet name: Zenobio
    background: "orig28.png",
    x: -73,
    y: -25,
    width: "auto",
    height: 140,
    mythosScale: 1.1,
    mythosX: 0,
    mythosY: -1.3,
    mythosRotation: 0,
    mythosFlip: false,
  },


  // ========================================================================
  // IN-GAME FORMS AND TOKENS - used by abilities or cards, not live deck cards
  // ========================================================================

  "Day Boris": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Fluffle: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Guish: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Shroom Brute": { // Shroom Guard token
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Shroomling: { // Shroom Troop token
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },


  // ========================================================================
  // NOT LIVE AS DECK CARDS - hidden or artwork without a live sheet entry
  // ========================================================================

  Acolite: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Bellorum: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Belloss: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Boanoko: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Chillock: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Clawoseum: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Commander Shork": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Daxagon: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Dusk Howl": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Eclipsitan: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Eggling: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Emporice: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Enlightened Ogrinn": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Frenzied Icicle Imp": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Frostitan: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Gillblin: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Glizzard: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Gnatini: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Golouper: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Greyvern: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Hivory: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Iceopod: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Icicle Imp": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "King Krill": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Limbo: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Magmitan: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Mastermind: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Nix: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Oakitan: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Oblivitan: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Ogrinn: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Pawnguin: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Pharoar: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Porque: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Potatoad: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Primed Orcaboom": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Pyrage: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Queenguin: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Ramberg: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Roachen: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Rodenizen: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Rotten Dullberry": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Scourgeon: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Shamud: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Skoul: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Styx: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Territan: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Tomatoad: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Tormand: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Treecoy: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Tsunamitan: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Uriah: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  "Vermis The Foul": {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Wizzap: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

  Workabee: {
    background: "orig1.png",
    x: 0,
    y: 0,
    width: "auto",
    height: 100,
  },

};
