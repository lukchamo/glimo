// What each task adds besides the pose and the prop: a small detail that tells what the
// character is doing. Shared by build-buddy.mjs (Compa) and build-character.mjs (the rest).
//
// - Think: the hand taps the chin and the three thinking dots come one after another.
// - Write: the lines on the paper get written, one by one.
// - Search: the lens sweeps from side to side and catches a glint.
// - Code: little code tags (</>) rise from the laptop.
// - Call: sound waves come out of the phone.
//
// In RML the first sibling draws on top, so marks come before what they sit on.
// Only opacity, scale, position and rotation move. Each builder passes its own drawing helpers.

const ID = {
  dots: ['0:120', '0:121', '0:122'],
  lines: ['0:123', '0:124', '0:125'],
  glint: '0:126',
  tags: ['0:127', '0:128'],
  waves: ['0:129', '0:130'],
};

// Keys that bring a value in over a stretch of frames, hold it, and let it go at the end.
const appear = (from, to, start, len, end, out = 8) => [
  [0, from],
  [start, from],
  [start + len, to],
  [end - out, to],
  [end, from],
];

/** The same keys again, `times` times, `period` frames apart. */
export const repeat = (keys, period, times) =>
  Array.from({ length: times }, (_, i) =>
    keys.filter(([f]) => i === 0 || f > 0).map(([f, v]) => [f + i * period, v]),
  ).flat();

export const taskDetails = ({ rect, ellipse, line, fill, stroke, R, NAVY, WHITE }) => {
  // A bar that grows from its left end.
  const bar = (id, x, y, w) =>
    `<Node x="${x - w / 2}" y="${y}" name="line" id="${id}">${rect(w / 2, 0, w, 5, 2, fill('FF5B6190'))}</Node>`;
  const tag = (id, x, y) =>
    `<Node x="${x}" y="${y}" opacity="0" name="tag" id="${id}"><Node scaleX="1.7" scaleY="1.7" name="size">${line(
      [
        [-14, -8],
        [-22, 0],
        [-14, 8],
      ],
      stroke(NAVY, 4),
    )}${line(
      [
        [4, -10],
        [-4, 10],
      ],
      stroke(NAVY, 4),
    )}${line(
      [
        [14, -8],
        [22, 0],
        [14, 8],
      ],
      stroke(NAVY, 4),
    )}${rect(0, 0, 62, 38, 12, fill('FF27CAAC') + stroke(NAVY, 3))}</Node></Node>`;
  // A ")" beside the phone: an arc of radius r.
  // A light edge goes under the navy mark, so it reads on a dark desktop and on a light page.
  const EDGE = 'FFFFFFFF';
  const wave = (id, r) => {
    const arc = [-50, -25, 0, 25, 50].map((a) => [
      +(r * Math.cos((a * Math.PI) / 180)).toFixed(1),
      +(r * Math.sin((a * Math.PI) / 180)).toFixed(1),
    ]);
    return `<Node x="6" y="0" opacity="0" name="wave" id="${id}">${line(arc, stroke(NAVY, 10))}${line(arc, stroke(EDGE, 18))}</Node>`;
  };

  const markup = {
    /** The three thinking dots (same places as before), each on its own. */
    dots:
      ellipse(-14, 18, 13, 13, fill(NAVY) + stroke(EDGE, 4), ` id="${ID.dots[0]}"`) +
      ellipse(10, -6, 18, 18, fill(NAVY) + stroke(EDGE, 4), ` id="${ID.dots[1]}"`) +
      ellipse(40, -38, 25, 25, fill(NAVY) + stroke(EDGE, 4), ` id="${ID.dots[2]}"`),
    /** The lines on the paper (same places as before). */
    paperLines:
      bar(ID.lines[0], -4, -22, 46) + bar(ID.lines[1], -8, -6, 38) + bar(ID.lines[2], -6, 10, 42),
    /** A shine on the lens glass. */
    glint: ellipse(-14, -14, 18, 18, fill(WHITE), ` opacity="0" id="${ID.glint}"`),
    /** Two code tags beside the laptop. */
    tags: tag(ID.tags[0], -120, -20) + tag(ID.tags[1], 120, -20),
    /** Two sound waves beside the phone. */
    waves: wave(ID.waves[0], 40) + wave(ID.waves[1], 62),
  };

  // Every value these details move, at rest, so nothing leaks from one task into the next.
  const rest = {
    ...Object.fromEntries(ID.dots.map((id) => [`${id} opacity`, 1])),
    ...Object.fromEntries(
      ID.lines.flatMap((id) => [
        [`${id} scaleX`, 1],
        [`${id} opacity`, 1],
      ]),
    ),
    [`${ID.glint} opacity`]: 0,
    [`${ID.glint} scaleX`]: 1,
    [`${ID.glint} scaleY`]: 1,
    ...Object.fromEntries(
      ID.tags.flatMap((id, i) => [
        [`${id} opacity`, 0],
        [`${id} y`, -20],
        [`${id} x`, i ? 120 : -120],
      ]),
    ),
    ...Object.fromEntries(
      ID.waves.flatMap((id) => [
        [`${id} opacity`, 0],
        [`${id} scaleX`, 1],
        [`${id} scaleY`, 1],
      ]),
    ),
  };

  const tracks = {
    /** 90 frames: the dots come one by one; the hand (arm `arm` at `chin` degrees) taps twice. */
    think: (arm, chin) => ({
      ...Object.fromEntries(
        ID.dots.map((id, i) => [`${id} opacity`, appear(0, 1, i * 18, 12, 90, 12)]),
      ),
      [`${arm} rotation`]: [
        [0, R(chin)],
        [8, R(chin + 6)],
        [16, R(chin)],
        [24, R(chin + 6)],
        [32, R(chin)],
        [90, R(chin)],
      ],
    }),
    /** 120 frames: one line written every 30 frames, then the page clears. */
    write: () => ({
      ...Object.fromEntries(
        ID.lines.flatMap((id, i) => [
          [
            `${id} scaleX`,
            [
              [0, 0],
              [i * 30, 0],
              [i * 30 + 26, 1],
              [116, 1],
              [118, 0],
            ],
          ],
          [
            `${id} opacity`,
            [
              [0, 1],
              [104, 1],
              [116, 0],
              [120, 1],
            ],
          ],
        ]),
      ),
    }),
    /** 120 frames: the lens sweeps and catches the light at each end. */
    search: () => ({
      '0:53 x': [
        [0, -12],
        [60, 12],
        [120, -12],
      ],
      [`${ID.glint} opacity`]: [
        [0, 0],
        [50, 0],
        [60, 1],
        [72, 0],
        [110, 0],
        [118, 0.8],
        [120, 0],
      ],
      [`${ID.glint} scaleX`]: appear(0.6, 1.2, 50, 10, 72, 12),
      [`${ID.glint} scaleY`]: appear(0.6, 1.2, 50, 10, 72, 12),
    }),
    /** 60 frames: a code tag rises on each side, one after the other. */
    code: () =>
      Object.fromEntries(
        ID.tags.flatMap((id, i) => {
          const s = i * 30;
          const side = i ? 1 : -1;
          return [
            [
              `${id} opacity`,
              [
                [0, 0],
                [s, 0],
                [s + 6, 1],
                [s + 20, 1],
                [s + 30, 0],
                ...(s + 30 < 60 ? [[60, 0]] : []),
              ],
            ],
            [`${id} y`, [[0, -20], [s, -20], [s + 30, -90], ...(s + 30 < 60 ? [[60, -20]] : [])]],
            [
              `${id} x`,
              [
                [0, side * 120],
                [s, side * 120],
                [s + 30, side * 140],
                ...(s + 30 < 60 ? [[60, side * 120]] : []),
              ],
            ],
          ];
        }),
      ),
    /** 60 frames: two waves pulse out of the phone. */
    call: () =>
      Object.fromEntries(
        ID.waves.flatMap((id, i) => {
          const s = i * 10;
          return [
            [`${id} opacity`, appear(0, 1, s, 10, s + 40, 14)],
            [`${id} scaleX`, appear(0.8, 1.1, s, 20, s + 40, 14)],
            [`${id} scaleY`, appear(0.8, 1.1, s, 20, s + 40, 14)],
          ];
        }),
      ),
  };

  return { markup, rest, tracks };
};
