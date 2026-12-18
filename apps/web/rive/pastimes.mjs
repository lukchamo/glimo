// What a character does now and then while it has nothing to tell you: one-shot reactions
// (reaction 6, 7 and 8) the page plays at random while it rests. Shared by build-buddy.mjs
// (Compa) and build-character.mjs (the rest). Only rotation, scale and position move; the
// shapes that carry a state (eyes, signals) come back exactly as they were.
//
// - Stretch: both arms up, the body grows a little, the eyes squeeze.
// - Look around: the eyes and the head go to one side, then the other.
// - Yawn: a hand to the mouth, the head back, the eyes nearly closed.

/**
 * @param {object} o
 * @param {(deg: number) => number} o.R degrees to radians
 * @param {(keys: number[][]) => number[][]} o.k scales keys by the rig's own scale
 * @param {number} o.up the arm angle of a cheer (left arm; the right one mirrors it)
 * @param {number} o.chin the right arm's angle with the hand at the chin
 */
export const pastimes = ({ R, k, up, chin }) => [
  [
    '0:87',
    'Estirarse',
    120,
    {
      '0:36 rotation': [
        [0, R(10)],
        [30, R(up + 8)],
        [80, R(up + 8)],
        [120, R(10)],
      ],
      '0:37 rotation': [
        [0, R(-10)],
        [30, R(-up - 8)],
        [80, R(-up - 8)],
        [120, R(-10)],
      ],
      '0:3 scaleY': k([
        [0, 1],
        [35, 1.06],
        [80, 1.06],
        [120, 1],
      ]),
      '0:3 scaleX': k([
        [0, 1],
        [35, 0.97],
        [80, 0.97],
        [120, 1],
      ]),
      '0:11 scaleY': [
        [0, 1],
        [30, 0.45],
        [80, 0.45],
        [110, 1],
      ],
    },
  ],
  [
    '0:88',
    'Mirar',
    150,
    {
      '0:11 x': [
        [0, 0],
        [18, -70],
        [55, -70],
        [75, 70],
        [115, 70],
        [140, 0],
      ],
      '0:10 rotation': [
        [0, 0],
        [18, R(-6)],
        [55, R(-6)],
        [75, R(6)],
        [115, R(6)],
        [140, 0],
      ],
    },
  ],
  [
    '0:89',
    'Bostezar',
    140,
    {
      '0:37 rotation': [
        [0, R(-10)],
        [25, R(chin)],
        [100, R(chin)],
        [130, R(-10)],
      ],
      '0:10 rotation': [
        [0, 0],
        [35, R(-6)],
        [100, R(-6)],
        [135, 0],
      ],
      '0:11 scaleY': [
        [0, 1],
        [30, 0.15],
        [100, 0.15],
        [125, 1],
      ],
      '0:3 scaleY': k([
        [0, 1],
        [45, 1.04],
        [100, 1.04],
        [135, 1],
      ]),
    },
  ],
];
