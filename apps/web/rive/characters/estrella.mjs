// Estrella (star): drive, for sales. Sits on the edge; its arms and legs come from the drawing.
// Points in the drawing's own units (estrella.svg); the artboard is 500 by 500.
export default {
  name: 'Estrella',
  drawing: 'estrella.svg',
  eyes: 'eyes',
  // The whole star tilts and sinks from the middle of its bottom; it breathes from there too.
  body: { pivot: [2180, 2960], parts: [] },
  head: { pivot: [2180, 2960], parts: ['body'] },
  armLeft: { pivot: [1330, 1900], hand: [1022, 2737], parts: ['armLeft'] },
  armRight: { pivot: [3030, 1900], hand: [3368, 2731], parts: ['armRight'] },
  legs: { pivot: [2180, 2790], parts: ['legs'] },
  // Drawn already hanging out: no extra turn at rest (Compa's arms rest at 10 degrees).
  armOffset: [-10, 10],
  rig: [250, 470],
  k: 0.86,
  badge: [410, 84],
  thinkDots: [394, 104],
  // Its arms are long: the hand reaches the chin and the lap from further out than Compa's.
  // It waves out to the side, clear of its own point; blocked or asleep, its arms hang.
  poses: {
    think: [86, 92],
    write: [26, 34],
    writeLeft: -45,
    wave: -118,
    blocked: [12, -12],
    sleeping: [10, -10],
  },
  // Noodle arms drawn by the builder, joined at the shoulder, with a round hand.
  limb: {
    width: 200,
    color: 'FFFEB81B',
    shade: 'FFC18E0C',
    palm: { color: 'FFFEB81B', size: 260 },
  },
};
