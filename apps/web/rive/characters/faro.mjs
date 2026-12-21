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
    // Up and out: straight up, a cream arm melts into the cream band.
    cheer: [126, 138],
  },
  // The drawing leaves the red band open behind the eyes: closed, or they show as they squint.
  patches: [
    {
      color: 'FFFE6B63',
      points: [
        [1885, 1935],
        [2115, 1935],
        [2115, 2037],
        [2000, 2047],
        [1885, 2064],
      ],
    },
    {
      color: 'FFFE6B63',
      points: [
        [2370, 1935],
        [2575, 1935],
        [2575, 2056],
        [2470, 2044],
        [2370, 2037],
      ],
    },
  ],
  // Short cream arms drawn by the builder, with the tower's navy shadow.
  limb: {
    width: 270,
    color: 'FFE5DEC7',
    shade: 'FF141542',
    bones: true,
    boneLegs: {
      legLeft: { x: -320, angle: -0.01 },
      legRight: { x: 180, angle: 0.01 },
      y: 58,
      width: 282,
      length: 439,
    },
    elbowMood: [
      [
        [0, 0.18],
        [120, 0.3],
        [240, 0.18],
      ],
      [
        [0, 0.95],
        [15, 1.4],
        [30, 0.95],
        [45, 1.4],
        [60, 0.95],
      ],
      [
        [0, -0.25],
        [20, 0.55],
        [40, -0.25],
        [60, 0.55],
        [80, -0.25],
        [120, -0.25],
      ],
      [
        [0, 0.5],
        [90, 0.6],
        [180, 0.5],
      ],
      [
        [0, 0.7],
        [90, 0.7],
      ],
      [
        [0, 0.05],
        [45, 0.35],
        [90, 0.05],
      ],
      [
        [0, 0.04],
        [120, 0.04],
        [240, 0.04],
      ],
      [
        [0, 0.6],
        [150, 0.66],
        [300, 0.6],
      ],
    ],
    boneTask: {
      1: {
        right: [
          [0, 0.5],
          [45, 0.58],
          [90, 0.5],
        ],
      },
      2: {
        left: [
          [0, -0.72],
          [40, -0.95],
          [80, -0.72],
          [120, -0.72],
        ],
        right: [
          [0, 0.72],
          [40, 0.95],
          [80, 0.72],
          [120, 0.72],
        ],
      },
      3: {
        right: [
          [0, 0.85],
          [60, 0.65],
          [120, 0.85],
        ],
      },
      4: {
        left: [
          [0, -0.5],
          [15, -0.72],
          [30, -0.5],
          [45, -0.72],
          [60, -0.5],
        ],
        right: [
          [0, 0.5],
          [15, 0.72],
          [30, 0.5],
          [45, 0.72],
          [60, 0.5],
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
          [0, -0.2],
          [18, -0.35],
          [42, -0.1],
          [48, -0.2],
        ],
        '0:304 rotation': [
          [0, 0.2],
          [18, 0.35],
          [42, 0.1],
          [48, 0.2],
        ],
      },
      3: {
        '0:304 rotation': [
          [0, 0.2],
          [16, 0.75],
          [26, 0.5],
          [36, 0.75],
          [40, 0.2],
        ],
      },
      6: {
        '0:301 rotation': [
          [0, 0],
          [30, 0],
          [80, 0],
          [120, 0],
        ],
        '0:304 rotation': [
          [0, 0],
          [30, 0],
          [80, 0],
          [120, 0],
        ],
        '0:20 y': [
          [0, 3060],
          [35, 3052],
          [80, 3060],
          [120, 3060],
        ],
      },
      8: {
        '0:37 rotation': [
          [0, -0.1745],
          [25, 1.3963],
          [100, 1.3963],
          [130, -0.1745],
        ],
        '0:304 rotation': [
          [0, 0.6],
          [31, 0.6],
          [106, 0.6],
          [140, 0.6],
        ],
        '0:305 rotation': [
          [0, -1.71487],
          [31, -1.71487],
          [106, -1.71487],
          [140, -1.71487],
        ],
      },
    },
    propOffsets: { '0:52': [40, -70] },
  },
};
