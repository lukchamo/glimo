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
  float: true,
  shadow: { pivot: [2180, 3626], parts: ['back'] },
  back: ['back'],
  armOffset: [-10, 10],
  rig: [250, 470],
  k: 0.86,
  badge: [455, 48],
  thinkDots: [404, 90],
  // Short fins far from the middle: they fold over the belly to hold things.
  // Raised fins stay out beside its face, never over its eyes.
  poses: {
    write: [55, 62],
    writeLeft: -52,
    codeLeft: [-50, -56],
    codeRight: [54, 48],
    call: -130,
    cheerReaction: [
      [
        [0, (10 * Math.PI) / 180],
        [12, (132 * Math.PI) / 180],
        [36, (132 * Math.PI) / 180],
        [48, (10 * Math.PI) / 180],
      ],
      [
        [0, (-10 * Math.PI) / 180],
        [12, (-132 * Math.PI) / 180],
        [36, (-132 * Math.PI) / 180],
        [48, (-10 * Math.PI) / 180],
      ],
    ],
    wave: -112,
    cheer: [112, 122],
    search: [-78, -92],
  },
  handAt: { think: [264, 322], call: [345, 255] },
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
  limb: {
    width: 340,
    color: 'FF27CAAC',
    shade: 'FF08AA96',
    outline: { color: 'FF08AA96', width: 18 },
    phoneOutline: { color: 'FFFFE6D9', width: 3 },
    phoneAt: [350, 230],
    smooth: true,
    bones: true,
    boneLegs: false,
    elbowMood: [
      [
        [0, 0.04],
        [120, 0.08],
        [240, 0.04],
      ],
      [
        [0, 0.32],
        [30, 0.58],
        [60, 0.32],
      ],
      [
        [0, -0.12],
        [30, 0.22],
        [60, -0.12],
        [90, 0.22],
        [120, -0.12],
      ],
      [
        [0, 0.3],
        [90, 0.36],
        [180, 0.3],
      ],
      [
        [0, 0.38],
        [90, 0.38],
      ],
      [
        [0, 0.04],
        [45, 0.18],
        [90, 0.04],
      ],
      [
        [0, 0.02],
        [120, 0.02],
        [240, 0.02],
      ],
      [
        [0, 0.28],
        [150, 0.34],
        [300, 0.28],
      ],
    ],
    boneTask: {
      1: {
        right: [
          [0, 0.25],
          [45, 0.34],
          [90, 0.25],
        ],
      },
      2: {
        left: [
          [0, -0.4],
          [40, -0.56],
          [80, -0.4],
          [120, -0.4],
        ],
        right: [
          [0, 0.4],
          [40, 0.56],
          [80, 0.4],
          [120, 0.4],
        ],
      },
      3: {
        right: [
          [0, 0.44],
          [60, 0.32],
          [120, 0.44],
        ],
      },
      4: {
        left: [
          [0, -0.28],
          [15, -0.42],
          [30, -0.28],
          [45, -0.42],
          [60, -0.28],
        ],
        right: [
          [0, 0.28],
          [15, 0.42],
          [30, 0.28],
          [45, 0.42],
          [60, 0.28],
        ],
      },
      5: {
        right: [
          [0, 0.02],
          [30, 0.08],
          [60, 0.02],
        ],
      },
    },
    boneReaction: {
      2: {
        '0:301 rotation': [
          [0, -0.12],
          [12, -0.24],
          [36, -0.08],
          [48, -0.12],
        ],
        '0:304 rotation': [
          [0, 0.12],
          [12, 0.24],
          [36, 0.08],
          [48, 0.12],
        ],
      },
      3: {
        '0:304 rotation': [
          [0, 0.1],
          [10, 0.32],
          [20, 0.22],
          [30, 0.32],
          [40, 0.1],
        ],
      },
      8: {
        '0:37 rotation': [
          [0, -0.1745],
          [25, 1.0472],
          [100, 1.0472],
          [130, -0.1745],
        ],
        '0:304 rotation': [
          [0, 0.32],
          [31, 0.32],
          [106, 0.32],
          [140, 0.32],
        ],
      },
    },
  },
};
