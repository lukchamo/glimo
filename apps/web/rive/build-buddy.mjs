// Builds Compa's Rive scene: regroups the converted drawing into parts with real pivots,
// adds the signals and the props, and writes every animation and the state machine.
//   node build-buddy.mjs buddy.converted.rml <project>/scene.rml
// The machine reads three view model numbers (see README.md): state, task and reaction.
import fs from 'node:fs';
import { pastimes } from './pastimes.mjs';
import { repeat, taskDetails } from './task-details.mjs';

const src = fs.readFileSync(process.argv[2], 'utf8');
const content = src
  .match(/<Node x="([^"]*)" y="([^"]*)" scaleX="([^"]*)" scaleY="([^"]*)" name="Content">/)
  .slice(1)
  .map(Number);
const groups = {};
for (const m of src.matchAll(/ {12}<Node name="(\w+)">\n([\s\S]*?)\n {12}<\/Node>/g)) {
  groups[m[1]] = [
    ...m[2].matchAll(/ {16}<Shape x="([^"]*)" y="([^"]*)" name="path">([\s\S]*?)\n {16}<\/Shape>/g),
  ].map((s) => ({ x: +s[1], y: +s[2], body: s[3] }));
}
const parts = (list, px, py, ids = []) =>
  list
    .map(
      (s, i) =>
        `<Shape x="${(s.x - px).toFixed(2)}" y="${(s.y - py).toFixed(2)}" name="part"${ids[i] ? ` id="${ids[i]}"` : ''}>${s.body}\n</Shape>`,
    )
    .join('\n');

// Pivots, in the drawing's own units: the neck, the bottom of the body, the hip.
const HEAD = [2210, 2060];
const BODY = [2250, 3650];
const LEGS = [2330, 2980];
// The whole character turns and hops from the middle of its seat.
const RIG = [250, 470];

const NAVY = 'FF15173A';
const WHITE = 'FFFFFFFF';
const fill = (c, o = '') =>
  `<Fill name="Fill"${o}><SolidColor colorValue="${c}" name="Color"/></Fill>`;
const stroke = (c, t) =>
  `<Stroke thickness="${t}" cap="round" join="round" name="Stroke"><SolidColor colorValue="${c}" name="Color"/></Stroke>`;
const ellipse = (x, y, w, h, paint, extra = '') =>
  `<Shape x="${x}" y="${y}"${extra} name="e"><Ellipse originX="0.5" originY="0.5" width="${w}" height="${h}" name="Path"/>${paint}</Shape>`;
const rect = (x, y, w, h, r, paint, extra = '') =>
  `<Shape x="${x}" y="${y}"${extra} name="r"><Rectangle originX="0.5" originY="0.5" width="${w}" height="${h}" cornerRadiusTL="${r}" name="Path"/>${paint}</Shape>`;
const line = (points, paint, x = 0, y = 0) =>
  `<Shape x="${x}" y="${y}" name="l"><PointsPath isClosed="false" name="Path">${points
    .map(([px, py]) => `<StraightVertex x="${px}" y="${py}"/>`)
    .join('')}</PointsPath>${paint}</Shape>`;
// A group placed at its pivot (artboard units, inside the rig).
const group = (id, name, x, y, body, opacity = 0) =>
  `<Node x="${x - RIG[0]}" y="${y - RIG[1]}" opacity="${opacity}" name="${name}" id="${id}"><Node scaleX="${SIGNAL_SCALE[id] ?? 1}" scaleY="${SIGNAL_SCALE[id] ?? 1}" name="size">${body}</Node></Node>`;
const SIGNAL_SCALE = {
  '0:40': 1.5,
  '0:41': 1.35,
  '0:42': 1.35,
  '0:43': 1.35,
  '0:44': 1.5,
  '0:45': 1.6,
};

// Arms. The drawing had them fused to the body, so they are drawn here, hung from the shoulders
// (drawing units). A capsule pointing down: a positive rotation swings the hand to the left.
const ARM_W = 190;
const ARM_L = 690;
const SHOULDER_L = [1650, 2330];
const SHOULDER_R = [2890, 2340];
const ARM_Y = ARM_L / 2 - ARM_W / 2;
const arm = () =>
  `<Shape x="0" y="${ARM_Y}" name="arm"><Rectangle originX="0.5" originY="0.5" width="${ARM_W}" height="${ARM_L}" cornerRadiusTL="${ARM_W / 2}" name="Path"/>${fill('FFFD974C')}${stroke('FFAE4915', 16)}</Shape><Shape x="34" y="${ARM_Y + 20}" name="arm shade"><Rectangle originX="0.5" originY="0.5" width="${ARM_W}" height="${ARM_L}" cornerRadiusTL="${ARM_W / 2}" name="Path"/>${fill('FFAE4915')}</Shape>`;
// The small details each task adds (task-details.mjs). R is read when a task is built.
const D = taskDetails({ rect, ellipse, line, fill, stroke, R: (d) => R(d), NAVY, WHITE });
// What the right hand holds lives in the arm, so it goes wherever the hand goes: upright at the
// pose given (the task's arm angle), tilting a little as the arm moves, as a held thing does.
const HAND_Y = ARM_L - ARM_W / 2;
const held = (deg, id, name, body) =>
  `<Node x="0" y="${HAND_Y}" rotation="${(-(deg * Math.PI) / 180).toFixed(4)}" scaleX="${(1 / content[2]).toFixed(4)}" scaleY="${(1 / content[3]).toFixed(4)}" opacity="0" name="${name}" id="${id}">${body}</Node>`;
const SEARCH_ARM = [-100, -118];
const CALL_ARM = -173;
const HELD = [
  held(
    (SEARCH_ARM[0] + SEARCH_ARM[1]) / 2,
    '0:52',
    'Search',
    `<Node x="-40" y="-48" name="grip"><Node name="lens" id="0:53">${D.markup.glint}${rect(26, 34, 12, 46, 6, fill('FF15173A'), ' rotation="-0.75"')}${ellipse(0, 0, 66, 66, fill('99E8F4FF') + stroke('FF15173A', 9))}</Node></Node>`,
  ),
  held(
    CALL_ARM,
    '0:56',
    'Call',
    `<Node rotation="0.32" name="phone" id="0:57">${rect(0, 0, 36, 66, 9, fill('FF15173A'))}${rect(0, 0, 26, 44, 4, fill('FF2A2E6B'))}</Node>${D.markup.waves}`,
  ),
].join('');
const ARMS = `<Node x="${SHOULDER_L[0]}" y="${SHOULDER_L[1]}" name="armLeft" id="0:36">${arm()}</Node>
<Node x="${SHOULDER_R[0]}" y="${SHOULDER_R[1]}" name="armRight" id="0:37">${HELD}${arm()}</Node>`;

// Signals: what the state says besides the pose (never colour alone).
const BADGE = [392, 92];
const badge = (body) => body + ellipse(0, 0, 64, 64, fill(NAVY));
const SIGNALS = {
  thinkDots: group('0:40', 'Thinking dots', 372, 112, D.markup.dots),
  wait: group(
    '0:41',
    'Waiting',
    ...BADGE,
    badge(rect(0, -8, 9, 28, 4, fill(WHITE)) + ellipse(0, 17, 10, 10, fill(WHITE))),
  ),
  blocked: group(
    '0:42',
    'Blocked',
    ...BADGE,
    rect(0, 0, 36, 9, 4, fill(WHITE)) + ellipse(0, 0, 64, 64, fill('FFF0525A')),
  ),
  done: group(
    '0:43',
    'Done',
    ...BADGE,
    badge(
      line(
        [
          [-14, 1],
          [-4, 11],
          [15, -10],
        ],
        stroke(WHITE, 7),
      ),
    ),
  ),
  tired: group(
    '0:44',
    'Tired',
    ...BADGE,
    rect(-17, 0, 8, 14, 1, fill('FFF0525A')) +
      rect(-2, 0, 46, 26, 5, stroke(NAVY, 4)) +
      rect(24, 0, 5, 10, 2, fill(NAVY)),
  ),
  sleep: group(
    '0:45',
    'Sleeping',
    ...BADGE,
    line(
      [
        [-16, 6],
        [2, 6],
        [-16, 24],
        [2, 24],
      ],
      stroke(NAVY, 5),
    ) +
      line(
        [
          [8, -22],
          [22, -22],
          [8, -8],
          [22, -8],
        ],
        stroke(NAVY, 4),
      ),
  ),
};
// Props: what it is doing while it works.
const PROPS = {
  write: group(
    '0:50',
    'Write',
    318,
    392,
    `<Node rotation="-0.18" name="paper">${D.markup.paperLines}${rect(0, 0, 74, 92, 6, fill(WHITE) + stroke('FFD9DCEF', 2))}</Node>` +
      `<Node x="34" y="-40" rotation="0.6" name="pencil" id="0:51">${rect(0, 0, 11, 58, 3, fill('FFFFD43B'))}${rect(0, 33, 11, 9, 2, fill('FFF4A6A6'))}${line(
        [
          [-5, -29],
          [0, -40],
          [5, -29],
        ],
        fill('FF15173A'),
      )}</Node>`,
  ),
  code: group(
    '0:54',
    'Code',
    252,
    372,
    `<Node name="laptop" id="0:55">${rect(0, -6, 150, 92, 8, fill(NAVY))}${ellipse(0, -6, 16, 16, fill('FF2A2E6B'))}${rect(0, 44, 176, 12, 5, fill('FF2A2E6B'))}</Node>${D.markup.tags}`,
  ),
};

// ---------- animations ----------
const EASE = '<CubicEaseInterpolator x1="0.42" y1="0" x2="0.58" y2="1"/>';
const R = (d) => +((d * Math.PI) / 180).toFixed(4);
const frames = (list) =>
  list
    .map(
      ([f, v]) =>
        `<KeyFrameDouble frame="${f}" value="${v}" interpolationType="cubic">${EASE}</KeyFrameDouble>`,
    )
    .join('');
const track = (id, prop, list) =>
  `<KeyedObject objectId="${id}"><KeyedProperty property="${prop}">${frames(list)}</KeyedProperty></KeyedObject>`;
const hx = HEAD[1];
// Everything a mood may move, at rest. Each mood keys all of it, so nothing leaks between moods.
const MOOD_REST = {
  '0:10 y': hx,
  '0:10 x': HEAD[0],
  '0:10 rotation': 0,
  '0:11 scaleX': 1,
  '0:11 scaleY': 1,
  '0:11 x': 0,
  '0:11 y': 0,
  '0:20 scaleY': 1,
  '0:35 rotation': 0,
  '0:36 rotation': R(10),
  '0:37 rotation': R(-10),
  '0:40 opacity': 0,
  '0:40 scaleX': 1,
  '0:40 scaleY': 1,
  '0:41 opacity': 0,
  '0:41 scaleX': 1,
  '0:41 scaleY': 1,
  '0:42 opacity': 0,
  '0:43 opacity': 0,
  '0:43 scaleX': 1,
  '0:43 scaleY': 1,
  '0:44 opacity': 0,
  '0:45 opacity': 0,
  '0:45 y': BADGE[1] - RIG[1],
};
const TASK_REST = {
  '0:50 opacity': 0,
  '0:51 rotation': 0.6,
  '0:52 opacity': 0,
  '0:53 x': 0,
  '0:54 opacity': 0,
  '0:55 y': 0,
  '0:56 opacity': 0,
  '0:57 rotation': 0.32,
  ...D.rest,
};
const K = 0.86;
const RIG_REST = { '0:3 y': RIG[1], '0:3 rotation': 0, '0:3 scaleX': K, '0:3 scaleY': K };
const k = (list) => list.map(([f, v]) => [f, +(v * K).toFixed(4)]);
const anim = (id, name, dur, tracks, rest, loop = true) => {
  const keyed = {
    ...Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, [[0, v]]])),
    ...tracks,
  };
  return `<LinearAnimation${loop ? ' loopValue="loop"' : ''} duration="${dur}" name="${name}" id="${id}">${Object.entries(
    keyed,
  )
    .map(([k, list]) => {
      const [obj, prop] = k.split(' ');
      return track(obj, prop, list);
    })
    .join('')}</LinearAnimation>`;
};
const breathe = (d, amount) => ({
  '0:20 scaleY': [
    [0, 1],
    [d / 2, 1 + amount],
    [d, 1],
  ],
  '0:10 y': [
    [0, hx],
    [d / 2, hx - amount * 1400],
    [d, hx],
  ],
});
const sway = (d, deg) => ({
  '0:35 rotation': [
    [0, R(-deg)],
    [d / 2, R(deg)],
    [d, R(-deg)],
  ],
});
const arms = (left, right) => ({ '0:36 rotation': left, '0:37 rotation': right });
const swing = (d, a, b) => [
  [0, R(a)],
  [d / 2, R(b)],
  [d, R(a)],
];
const hold = (deg) => [[0, R(deg)]];
const on = (id, extra = {}) => ({ [`${id} opacity`]: [[0, 1]], ...extra });
const pulse = (id, d, amount) => ({
  [`${id} scaleX`]: [
    [0, 1],
    [d / 2, 1 + amount],
    [d, 1],
  ],
  [`${id} scaleY`]: [
    [0, 1],
    [d / 2, 1 + amount],
    [d, 1],
  ],
});

// State index: what RiveCharacter writes into `state`.
const MOODS = [
  [
    '0:60',
    'Listo',
    240,
    { ...breathe(240, 0.025), ...sway(240, 3), ...arms(swing(240, 8, 13), swing(240, -13, -8)) },
  ],
  [
    '0:61',
    'Trabajando',
    60,
    {
      ...breathe(60, 0.015),
      ...sway(60, 9),
      '0:10 rotation': [
        [0, R(-2)],
        [30, R(2)],
        [60, R(-2)],
      ],
      ...arms(
        [
          [0, R(4)],
          [15, R(-8)],
          [30, R(4)],
          [45, R(-8)],
          [60, R(4)],
        ],
        [
          [0, R(8)],
          [15, R(-4)],
          [30, R(8)],
          [45, R(-4)],
          [60, R(8)],
        ],
      ),
    },
  ],
  [
    '0:62',
    'Te espera',
    120,
    {
      ...breathe(120, 0.02),
      '0:10 rotation': [[0, R(-9)]],
      '0:11 scaleX': [[0, 1.15]],
      '0:11 scaleY': [[0, 1.15]],
      ...on('0:41', pulse('0:41', 60, 0.12)),
      ...arms(swing(120, 8, 11), [
        [0, R(-150)],
        [20, R(-165)],
        [40, R(-145)],
        [60, R(-165)],
        [80, R(-150)],
        [120, R(-150)],
      ]),
    },
  ],
  [
    '0:63',
    'Pensando',
    180,
    {
      ...breathe(180, 0.02),
      '0:10 rotation': [
        [0, R(4)],
        [90, R(7)],
        [180, R(4)],
      ],
      '0:11 x': [[0, 70]],
      '0:11 y': [[0, -110]],
      ...on('0:40', pulse('0:40', 90, 0.1)),
      ...arms(swing(180, 8, 11), swing(180, 114, 120)),
    },
  ],
  [
    '0:64',
    'Bloqueado',
    90,
    {
      ...breathe(90, 0.01),
      '0:10 y': [[0, hx + 50]],
      '0:10 x': [
        [0, HEAD[0]],
        [8, HEAD[0] - 18],
        [16, HEAD[0] + 18],
        [24, HEAD[0]],
        [90, HEAD[0]],
      ],
      '0:11 scaleY': [[0, 0.45]],
      ...on('0:42'),
      ...arms(hold(-28), hold(28)),
    },
  ],
  [
    '0:65',
    'Hecho',
    90,
    {
      ...breathe(90, 0.02),
      ...sway(90, 12),
      '0:10 rotation': [[0, R(-4)]],
      '0:11 scaleY': [[0, 0.5]],
      ...on('0:43', pulse('0:43', 90, 0.1)),
      ...arms(swing(90, 150, 162), swing(90, -150, -162)),
    },
  ],
  [
    '0:66',
    'Sin energia',
    240,
    {
      '0:20 scaleY': [
        [0, 1],
        [120, 1.012],
        [240, 1],
      ],
      '0:10 y': [[0, hx + 60]],
      '0:10 rotation': [[0, R(7)]],
      '0:11 scaleY': [
        [0, 0.1],
        [110, 0.1],
        [145, 0.24],
        [170, 0.2],
        [205, 0.1],
        [240, 0.1],
      ],
      ...on('0:44'),
      ...arms(swing(240, 1, 3), swing(240, -3, -1)),
    },
  ],
  [
    '0:67',
    'Durmiendo',
    300,
    {
      '0:20 scaleY': [
        [0, 1],
        [150, 1.04],
        [300, 1],
      ],
      '0:10 y': [
        [0, hx + 80],
        [150, hx + 40],
        [300, hx + 80],
      ],
      '0:10 rotation': [[0, R(10)]],
      '0:11 scaleY': [[0, 0.08]],
      '0:45 opacity': [
        [0, 0.3],
        [150, 1],
        [300, 0.3],
      ],
      '0:45 y': [
        [0, BADGE[1] - RIG[1]],
        [150, BADGE[1] - RIG[1] - 10],
        [300, BADGE[1] - RIG[1]],
      ],
      ...arms(hold(-22), hold(22)),
    },
  ],
];
// Task index: 0 none, 1 think, 2 write, 3 search, 4 code, 5 call.
const TASKS = [
  ['0:70', 'Sin tarea', 60, {}],
  ['0:71', 'Pensar', 90, D.tracks.think('0:37', 114)],
  [
    '0:72',
    'Escribir',
    120,
    on('0:50', {
      ...D.tracks.write(),
      '0:51 rotation': repeat(
        [
          [0, 0.45],
          [10, 0.75],
          [20, 0.45],
          [30, 0.75],
          [40, 0.45],
        ],
        40,
        3,
      ),
      '0:37 rotation': repeat(
        [
          [0, R(-4)],
          [10, R(-12)],
          [20, R(-4)],
          [30, R(-12)],
          [40, R(-4)],
        ],
        40,
        3,
      ),
    }),
  ],
  [
    '0:73',
    'Buscar',
    120,
    on('0:52', {
      ...D.tracks.search(),
      '0:37 rotation': [
        [0, R(SEARCH_ARM[0])],
        [60, R(SEARCH_ARM[1])],
        [120, R(SEARCH_ARM[0])],
      ],
    }),
  ],
  [
    '0:74',
    'Programar',
    60,
    on('0:54', {
      ...D.tracks.code(),
      '0:55 y': repeat(
        [
          [0, 0],
          [15, 3],
          [30, 0],
        ],
        30,
        2,
      ),
      ...arms(
        repeat(
          [
            [0, R(-40)],
            [8, R(-46)],
            [15, R(-40)],
            [23, R(-46)],
            [30, R(-40)],
          ],
          30,
          2,
        ),
        repeat(
          [
            [0, R(36)],
            [8, R(30)],
            [15, R(36)],
            [23, R(30)],
            [30, R(36)],
          ],
          30,
          2,
        ),
      ),
    }),
  ],
  [
    '0:75',
    'Llamar',
    60,
    on('0:56', {
      ...D.tracks.call(),
      '0:57 rotation': [
        [0, 0.26],
        [6, 0.38],
        [12, 0.26],
        [18, 0.38],
        [24, 0.32],
        [60, 0.32],
      ],
      '0:37 rotation': hold(CALL_ARM),
    }),
  ],
];
// Reaction index: 1 nod, 2 cheer, 3 talk, 4 tool, 5 relief; 6 stretch, 7 look, 8 yawn (pastimes). Each plays once.
const REACTIONS = [
  ['0:80', 'Quieto', 60, {}],
  [
    '0:81',
    'Asentir',
    36,
    {
      '0:3 scaleY': k([
        [0, 1],
        [12, 0.93],
        [24, 1.02],
        [36, 1],
      ]),
    },
  ],
  [
    '0:82',
    'Celebrar',
    48,
    {
      '0:3 y': [
        [0, RIG[1]],
        [16, RIG[1] - 46],
        [32, RIG[1]],
        [40, RIG[1] - 10],
        [48, RIG[1]],
      ],
      '0:3 scaleY': k([
        [0, 1],
        [6, 0.92],
        [16, 1.05],
        [32, 0.95],
        [48, 1],
      ]),
      ...arms(
        [
          [0, R(10)],
          [12, R(155)],
          [36, R(155)],
          [48, R(10)],
        ],
        [
          [0, R(-10)],
          [12, R(-155)],
          [36, R(-155)],
          [48, R(-10)],
        ],
      ),
    },
  ],
  [
    '0:83',
    'Hablar',
    40,
    {
      '0:3 scaleX': k([
        [0, 1],
        [14, 1.06],
        [40, 1],
      ]),
      '0:3 scaleY': k([
        [0, 1],
        [14, 1.06],
        [40, 1],
      ]),
      '0:37 rotation': [
        [0, R(-10)],
        [12, R(-55)],
        [28, R(-55)],
        [40, R(-10)],
      ],
    },
  ],
  [
    '0:84',
    'Herramienta',
    40,
    {
      '0:3 rotation': [
        [0, 0],
        [14, -0.12],
        [40, 0],
      ],
    },
  ],
  [
    '0:85',
    'Alivio',
    50,
    {
      '0:3 rotation': [
        [0, 0],
        [8, 0.08],
        [16, -0.08],
        [24, 0.06],
        [32, -0.04],
        [50, 0],
      ],
    },
  ],
];
// Pastimes while it rests: reactions 6, 7 and 8 (pastimes.mjs).
REACTIONS.push(...pastimes({ R, k, up: 150, chin: 114 }));

const when = (path, value) =>
  `<TransitionViewModelCondition opValue="equal"><TransitionPropertyViewModelComparator><BindablePropertyNumber><DataBindContext sourcePathIds="0:100-${path}" propertyKey="636"/></BindablePropertyNumber></TransitionPropertyViewModelComparator><TransitionValueNumberComparator value="${value}"/></TransitionViewModelCondition>`;
const VM = { state: '0:101', task: '0:102', reaction: '0:103' };
const sid = (n) => `0:${200 + n}`;
const layer = (id, name, list, field, base) => {
  const states = list
    .map(([animId], i) => `<AnimationState animationId="${animId}" id="${sid(base + i)}"/>`)
    .join('');
  return `<StateMachineLayer name="${name}" id="${id}"><AnyState>${list
    .map(
      (_, i) =>
        `<StateTransition stateToId="${sid(base + i)}" duration="250">${when(VM[field], i)}</StateTransition>`,
    )
    .join(
      '',
    )}</AnyState><ExitState/><EntryState><StateTransition stateToId="${sid(base)}"/></EntryState>${states}</StateMachineLayer>`;
};
const reactionLayer = () => {
  const base = 40;
  const states = REACTIONS.map(([animId], i) => {
    const back =
      i === 0
        ? REACTIONS.slice(1)
            .map(
              (_, k) =>
                `<StateTransition stateToId="${sid(base + k + 1)}">${when(VM.reaction, k + 1)}</StateTransition>`,
            )
            .join('')
        : `<StateTransition stateToId="${sid(base)}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100"/>`;
    return `<AnimationState animationId="${animId}" id="${sid(base + i)}">${back}</AnimationState>`;
  }).join('');
  return `<StateMachineLayer name="Reaccion" id="0:94"><AnyState/><ExitState/><EntryState><StateTransition stateToId="${sid(base)}"/></EntryState>${states}</StateMachineLayer>`;
};

const out = `<Rive version="1" kind="fragment">
<Artboard defaultStateMachineId="0:90" viewModelId="0:100" width="500" height="500" name="Compa" id="0:1">
<Node x="${RIG[0]}" y="${RIG[1]}" scaleX="${K}" scaleY="${K}" name="rig" id="0:3">
${Object.values(SIGNALS).join('\n')}
${Object.values(PROPS).join('\n')}
<Node x="${content[0] - RIG[0]}" y="${content[1] - RIG[1]}" scaleX="${content[2]}" scaleY="${content[3]}" name="Content">
${ARMS}
${parts(groups.neck, 0, 0)}
<Node x="${HEAD[0]}" y="${HEAD[1]}" name="headGroup" id="0:10">
${parts(groups.shade, ...HEAD)}
<Node name="eyes" x="0" y="0" id="0:11">
${parts(groups.eyes, ...HEAD, ['0:12', '0:13'])}
</Node>
${parts(groups.head, ...HEAD)}
</Node>
<Node x="${BODY[0]}" y="${BODY[1]}" name="bodyGroup" id="0:20">
${parts(
  groups.body.filter((_, i) => i !== 1),
  ...BODY,
)}
</Node>
<Node x="${LEGS[0]}" y="${LEGS[1]}" name="legsGroup" id="0:35">
${parts(groups.legs, ...LEGS)}
</Node>
</Node>
</Node>
<StateMachine name="Glimo" id="0:90">
${layer('0:91', 'Estado', MOODS, 'state', 0)}
${layer('0:92', 'Tarea', TASKS, 'task', 20)}
${reactionLayer()}
<StateMachineLayer name="Parpadeo" id="0:93"><AnyState/><ExitState/><EntryState><StateTransition stateToId="${sid(60)}"/></EntryState><AnimationState animationId="0:86" id="${sid(60)}"/></StateMachineLayer>
</StateMachine>
${MOODS.map(([id, name, d, t]) => anim(id, name, d, t, MOOD_REST)).join('\n')}
${TASKS.map(([id, name, d, t]) => anim(id, name, d, t, TASK_REST)).join('\n')}
${REACTIONS.map(([id, name, d, t], i) => anim(id, name, d, t, RIG_REST, i === 0)).join('\n')}
${anim(
  '0:86',
  'Parpadeo',
  270,
  {
    '0:12 scaleY': [
      [0, 1],
      [250, 1],
      [258, 0.08],
      [266, 1],
      [270, 1],
    ],
    '0:13 scaleY': [
      [0, 1],
      [250, 1],
      [258, 0.08],
      [266, 1],
      [270, 1],
    ],
  },
  {},
)}
</Artboard>
<ViewModel defaultInstanceId="0:104" name="Glimo" id="0:100">
<ViewModelPropertyNumber name="state" id="0:101"/>
<ViewModelPropertyNumber name="task" id="0:102"/>
<ViewModelPropertyNumber name="reaction" id="0:103"/>
<ViewModelInstance exports="true" name="Instance" id="0:104">
<ViewModelInstanceNumber propertyValue="0" viewModelPropertyId="0:101"/>
<ViewModelInstanceNumber propertyValue="0" viewModelPropertyId="0:102"/>
<ViewModelInstanceNumber propertyValue="0" viewModelPropertyId="0:103"/>
</ViewModelInstance>
</ViewModel>
</Rive>
`;
fs.writeFileSync(process.argv[3], out);
