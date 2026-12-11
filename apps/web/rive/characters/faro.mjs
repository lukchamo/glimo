// Faro (lighthouse): keeps watch. Sits on the edge; arms and legs come from the drawing.
// Points in the drawing's own units (faro.svg); the artboard is 500 by 500.
export default {
  name: 'Faro',
  drawing: 'faro.svg',
  eyes: 'eyes',
  // The tower tilts and sinks from the middle of its bottom, where it sits.
  body: { pivot: [2270, 3060], parts: [] },
  head: { pivot: [2270, 3060], parts: ['body'] },
  armLeft: { pivot: [1695, 2440], hand: [1430, 2960], parts: ['armLeft'] },
  armRight: { pivot: [2855, 2440], hand: [3110, 2960], parts: ['armRight'] },
  legs: { pivot: [2270, 2990], parts: ['legs'] },
  armOffset: [-10, 10],
  rig: [250, 470],
  k: 0.86,
  badge: [410, 84],
  thinkDots: [394, 104],
  // Short arms on a wide tower: they turn further to reach the chin and the lap.
  poses: {
    think: [97, 103],
    write: [56, 64],
    writeLeft: -58,
    codeLeft: [-55, -61],
    codeRight: [52, 46],
    // Blocked or asleep, its arms hang by its sides instead of crossing low.
    blocked: [12, -12],
    sleeping: [10, -10],
  },
  // Short cream arms drawn by the builder, with the tower's navy shadow.
  limb: { width: 270, color: 'FFE5DEC7', shade: 'FF141542' },
};
