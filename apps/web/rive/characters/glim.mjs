// Glim (the brand drop): floats over its shadow; its fins are its arms.
// Points in the drawing's own units (glim.svg); the artboard is 500 by 500.
export default {
  name: 'Glim',
  drawing: 'glim.svg',
  eyes: 'eyes',
  // It sways from its bottom; the shadow stays on the floor.
  body: { pivot: [2180, 3400], parts: [] },
  head: { pivot: [2180, 3400], parts: ['body'] },
  armLeft: { pivot: [1210, 2300], hand: [830, 2640], parts: ['armLeft'] },
  armRight: { pivot: [2950, 2300], hand: [3530, 2640], parts: ['armRight'] },
  legs: { pivot: [2180, 3400], parts: [] },
  back: ['back'],
  armOffset: [-10, 10],
  rig: [250, 470],
  k: 0.86,
  badge: [420, 70],
  thinkDots: [404, 90],
  // Short fins far from the middle: they fold over the belly to hold things.
  // Raised fins stay out beside its face, never over its eyes.
  poses: {
    write: [55, 62],
    writeLeft: -52,
    codeLeft: [-50, -56],
    codeRight: [54, 48],
    wave: -112,
    cheer: [112, 122],
    search: [-78, -92],
  },
  // The sides of the drop the drawn fins covered, along its measured outline, over the body
  // (they also hide the fins' old shadows). Under the fins, so only seen when one moves.
  patches: [
    {
      color: 'FF27CAAC',
      points: [
        [2860, 2040],
        [3140, 2040],
        [3160, 2100],
        [3182, 2200],
        [3196, 2300],
        [3202, 2400],
        [3203, 2500],
        [3196, 2600],
        [3176, 2700],
        [3164, 2750],
        [3148, 2800],
        [2860, 2800],
      ],
    },
    {
      color: 'FF27CAAC',
      points: [
        [1490, 2040],
        [1210, 2040],
        [1190, 2100],
        [1168, 2200],
        [1154, 2300],
        [1148, 2400],
        [1147, 2500],
        [1154, 2600],
        [1174, 2700],
        [1186, 2750],
        [1202, 2800],
        [1490, 2800],
      ],
    },
  ],
  // Fins drawn by the builder: short, wide and round, the drop's own teal.
  limb: { width: 340, color: 'FF27CAAC', shade: 'FF08AA96' },
};
