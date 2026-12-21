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
  legs: {
    pivot: [2180, 2790],
    parts: ['legs'],
    hips: [
      { name: 'left leg', id: '0:314', pivot: [1764, 3000], parts: [1] },
      { name: 'right leg', id: '0:315', pivot: [2597, 3000], parts: [0] },
    ],
    hipMotion: [
      [
        [
          [0, 0],
          [120, 0.025],
          [240, 0],
        ],
        [
          [0, 0],
          [120, -0.025],
          [240, 0],
        ],
      ],
      [
        [
          [0, 0],
          [30, -0.025],
          [60, 0],
        ],
        [
          [0, 0],
          [30, 0.025],
          [60, 0],
        ],
      ],
      [
        [
          [0, 0],
          [60, -0.04],
          [120, 0],
        ],
        [
          [0, 0],
          [60, 0.04],
          [120, 0],
        ],
      ],
      [
        [
          [0, 0],
          [90, 0.02],
          [180, 0],
        ],
        [
          [0, 0],
          [90, -0.02],
          [180, 0],
        ],
      ],
      [
        [
          [0, 0],
          [45, 0.04],
          [90, 0],
        ],
        [
          [0, 0],
          [45, -0.04],
          [90, 0],
        ],
      ],
      [
        [
          [0, 0],
          [45, -0.025],
          [90, 0],
        ],
        [
          [0, 0],
          [45, 0.025],
          [90, 0],
        ],
      ],
      [
        [
          [0, 0],
          [120, 0],
          [240, 0],
        ],
        [
          [0, 0],
          [120, 0],
          [240, 0],
        ],
      ],
      [
        [
          [0, 0],
          [150, 0],
          [300, 0],
        ],
        [
          [0, 0],
          [150, 0],
          [300, 0],
        ],
      ],
    ],
    cheer: {
      '0:314': [
        [0, 0],
        [12, -0.18],
        [36, -0.08],
        [48, 0],
      ],
      '0:315': [
        [0, 0],
        [12, 0.1],
        [36, 0.04],
        [48, 0],
      ],
    },
  },
  // Drawn already hanging out: no extra turn at rest (Compa's arms rest at 10 degrees).
  armOffset: [-10, 10],
  rig: [250, 470],
  k: 0.86,
  badge: [448, 52],
  thinkDots: [418, 92],
  // Its arms are long: the hand reaches the chin and the lap from further out than Compa's.
  // It waves out to the side, clear of its own point; blocked or asleep, its arms hang.
  poses: {
    think: [140, 146],
    write: [26, 34],
    writeLeft: -45,
    wave: -118,
    blocked: [12, -12],
    sleeping: [10, -10],
  },
  handAt: { think: [262, 288], yawn: [250, 292], call: [338, 215] },
  // Noodle arms drawn by the builder, joined at the shoulder, with a round hand.
  limb: {
    width: 200,
    color: 'FFFEB81B',
    shade: 'FFC18E0C',
    outline: { color: 'FF15173A', width: 7.5 },
    pencilOutline: { color: 'FF15173A', width: 2.5 },
    phoneOutline: { color: 'FFFFE6D9', width: 3 },
    phoneAt: [338, 185],
    smooth: true,
    bones: true,
    boneLegs: false,
    elbowMood: [
      [
        [0, 0.05],
        [120, 0.05],
        [240, 0.05],
      ],
      [
        [0, 0.7],
        [12, 1.25],
        [24, 0.7],
        [36, 1.25],
        [60, 0.7],
      ],
      [
        [0, -0.2],
        [18, 0.75],
        [36, -0.2],
        [54, 0.75],
        [120, -0.2],
      ],
      [
        [0, 0.28],
        [90, 0.42],
        [180, 0.28],
      ],
      [
        [0, 0.82],
        [45, 0.95],
        [90, 0.82],
      ],
      [
        [0, 0.12],
        [30, 0.42],
        [60, 0.12],
        [90, 0.42],
      ],
      [
        [0, 0.02],
        [120, 0.02],
        [240, 0.02],
      ],
      [
        [0, 0.42],
        [150, 0.52],
        [300, 0.42],
      ],
    ],
    boneTask: {
      1: {
        right: [
          [0, 0.58],
          [45, 0.7],
          [90, 0.58],
        ],
      },
      2: {
        left: [
          [0, -0.84],
          [40, -1.05],
          [80, -0.84],
          [120, -0.84],
        ],
        right: [
          [0, 1.4],
          [40, 1.55],
          [80, 1.4],
          [120, 1.4],
        ],
      },
      3: {
        right: [
          [0, 0.9],
          [60, 0.72],
          [120, 0.9],
        ],
      },
      4: {
        left: [
          [0, -0.58],
          [15, -0.8],
          [30, -0.58],
          [45, -0.8],
          [60, -0.58],
        ],
        right: [
          [0, 0.58],
          [15, 0.8],
          [30, 0.58],
          [45, 0.8],
          [60, 0.58],
        ],
      },
      5: {
        right: [
          [0, 0.05],
          [30, 0.12],
          [60, 0.05],
        ],
      },
    },
    boneReaction: {
      2: {
        '0:301 rotation': [
          [0, -0.22],
          [12, -0.42],
          [36, -0.14],
          [48, -0.22],
        ],
        '0:304 rotation': [
          [0, 0.22],
          [12, 0.42],
          [36, 0.14],
          [48, 0.22],
        ],
      },
      3: {
        '0:304 rotation': [
          [0, 0.16],
          [10, 0.52],
          [20, 0.35],
          [30, 0.52],
          [40, 0.16],
        ],
      },
      8: {
        '0:37 rotation': [
          [0, -0.1745],
          [25, 1.2217],
          [100, 1.2217],
          [130, -0.1745],
        ],
        '0:304 rotation': [
          [0, 0.5],
          [31, 0.5],
          [106, 0.5],
          [140, 0.5],
        ],
      },
    },
    palm: { color: 'FFFEB81B', size: 260 },
  },
};
