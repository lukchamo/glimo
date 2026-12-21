// Builds a character's Rive scene from its drawing and a small description of where its parts
// are (characters/*.mjs): the same states, tasks, reactions and blink as Compa (build-buddy.mjs).
//   node build-character.mjs characters/<name>.mjs <name>.converted.rml <project>/scene.rml
// The machine reads three view model numbers (see README.md): state, task and reaction.
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { pastimes } from './pastimes.mjs';
import { repeat, taskDetails } from './task-details.mjs';

const C = (await import(url.pathToFileURL(path.resolve(process.argv[2])).href)).default;
const src = fs.readFileSync(process.argv[3], 'utf8');
const content = src
  .match(/<Node x="([^"]*)" y="([^"]*)" scaleX="([^"]*)" scaleY="([^"]*)" name="Content">/)
  .slice(1)
  .map(Number);
const groups = {};
for (const m of src.matchAll(/ {12}<Node name="(\w+)">\n([\s\S]*?) {12}<\/Node>/g)) {
  groups[m[1]] = [
    ...m[2].matchAll(/ {16}<Shape x="([^"]*)" y="([^"]*)" name="path">([\s\S]*?)\n {16}<\/Shape>/g),
  ].map((s) => ({ x: +s[1], y: +s[2], body: s[3] }));
}
// Clips: where one drawn shape is shared by parts that move apart (an arm and the body it grows
// from), each part keeps its piece through a clip (see README.md). The clip moves with its part.
const clips = {};
for (const m of src.matchAll(
  / {12}<Node name="clip-[\w-]+" id="([^"]+)">\n {16}<Shape x="([^"]*)" y="([^"]*)" name="polygon">([\s\S]*?)\n {16}<\/Shape>/g,
)) {
  clips[m[1]] = { x: +m[2], y: +m[3], body: m[4] };
}
let clipId = 400;
const shape = (s, px, py, id, name = 'part') =>
  `<Shape x="${(s.x - px).toFixed(2)}" y="${(s.y - py).toFixed(2)}" name="${name}"${id ? ` id="${id}"` : ''}>${s.body}\n</Shape>`;
const parts = (list, px, py, ids = []) =>
  list
    .map((s, i) => {
      const source = s.body.match(/sourceId="([^"]+)"/)?.[1];
      if (!source) return shape(s, px, py, ids[i]);
      const id = `0:${clipId++}`;
      return `<Node name="clip" id="${id}">${shape(clips[source], px, py, null, 'polygon')}</Node>\n${shape({ ...s, body: s.body.replace(`sourceId="${source}"`, `sourceId="${id}"`) }, px, py, ids[i])}`;
    })
    .join('\n');
const shapes = (names) => names.flatMap((name) => groups[name] ?? []);

// Pivots, in the drawing's own units (characters/*.mjs). The head sits inside the body, so
// its place is given from the body's pivot.
const BODY = C.body.pivot;
const HEAD = [C.head.pivot[0] - BODY[0], C.head.pivot[1] - BODY[1]];
const RIG = C.rig;
const HAS_BONE_LEGS = Boolean(C.limb?.bones && C.limb.boneLegs !== false);
// The eyes squint, widen and look from their own middle.
const EYES = [0, 1].map(
  (k) => groups[C.eyes].reduce((sum, s) => sum + (k ? s.y : s.x), 0) / groups[C.eyes].length,
);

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

// Signals: what the state says besides the pose (never colour alone).
// The small details each task adds (task-details.mjs). R is read when a task is built.
const D = taskDetails({ rect, ellipse, line, fill, stroke, R: (d) => R(d), NAVY, WHITE });
const BADGE = C.badge;
const badge = (body) => body + ellipse(0, 0, 64, 64, fill(NAVY));
const SIGNALS = {
  thinkDots: group('0:40', 'Thinking dots', ...C.thinkDots, D.markup.dots),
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
// Arm poses (the values a task keys, Compa's scale: 10 and -10 hang at rest). A character may
// change them where its arms are longer or start elsewhere.
const POSE = {
  think: [114, 120],
  write: [-4, -12],
  writeLeft: 10,
  search: [-100, -118],
  codeLeft: [-40, -46],
  codeRight: [36, 30],
  call: -173,
  wave: -150,
  cheer: [150, 162],
  blocked: [-28, 28],
  sleeping: [-22, 22],
  // How long the arms look while writing and coding: under 1, they reach towards you (a
  // drawing cannot bend an elbow), so a standing character holds things at its chest.
  reach: 1,
  ...C.poses,
};
const mean = ([a, b]) => (a + b) / 2;
// Where a hand is, in the drawing's units, with its arm at a pose.
const turnOf = (side, v) => v + C.armOffset[side === 'armLeft' ? 0 : 1];
const handAt = (side, v, reach = 1) => {
  const { pivot, hand } = C[side];
  const a = (turnOf(side, v) * Math.PI) / 180;
  const [dx, dy] = [hand[0] - pivot[0], (hand[1] - pivot[1]) * reach];
  return [
    pivot[0] + dx * Math.cos(a) - dy * Math.sin(a),
    pivot[1] + dx * Math.sin(a) + dy * Math.cos(a),
  ];
};
// A drawing point as a prop group takes it (artboard units inside the rig).
const onRig = ([x, y], dy = 0) => [
  +(content[0] + x * content[2]).toFixed(1),
  +(content[1] + y * content[3] + dy).toFixed(1),
];
const between = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// A prop the hand holds: it lives in the arm, so it goes wherever the hand goes. Upright at the
// pose given; it tilts a little as the arm moves, the way a held thing does.
const SOLVED_PROPS = { '0:56': 'call', '0:58': 'write' };
const held = (side, v, id, name, body) => {
  const { pivot, hand } = C[side];
  const rotation =
    SOLVED_PROPS[id] && C.handAt?.[SOLVED_PROPS[id]] ? 0 : -(turnOf(side, v) * Math.PI) / 180;
  return `<Node x="${hand[0] - pivot[0]}" y="${hand[1] - pivot[1]}" rotation="${rotation.toFixed(4)}" scaleX="${(1 / content[2]).toFixed(4)}" scaleY="${(1 / content[3]).toFixed(4)}" opacity="0" name="${name}" id="${id}">${body}</Node>`;
};
const pencilPaint = (color) =>
  fill(color) +
  (C.limb?.pencilOutline ? stroke(C.limb.pencilOutline.color, C.limb.pencilOutline.width) : '');
const PENCIL_DRAWN = `<Node rotation="0.6" name="pencil" id="0:51">${rect(0, 0, 11, 58, 3, pencilPaint('FFFFD43B'))}${rect(0, 33, 11, 9, 2, pencilPaint('FFF4A6A6'))}${line(
  [
    [-5, -29],
    [0, -40],
    [5, -29],
  ],
  fill('FF15173A'),
)}</Node>`;
// Where the writing hand comes from the paper's other side, its pencil leans the other way.
const PENCIL = C.limb?.pencilFlip
  ? `<Node scaleX="-1" name="flip">${PENCIL_DRAWN}</Node>`
  : PENCIL_DRAWN;
const [PHONE_WIDTH, PHONE_HEIGHT, PHONE_SCREEN_WIDTH, PHONE_SCREEN_HEIGHT] = [36, 66, 26, 44];
const HELD = {
  armLeft: [],
  armRight: [
    held('armRight', mean(POSE.write), '0:58', 'Pencil', PENCIL),
    held(
      'armRight',
      mean(POSE.search),
      '0:52',
      'Search',
      `<Node x="-40" y="-48" name="grip"><Node name="lens" id="0:53">${D.markup.glint}${rect(26, 34, 12, 46, 6, fill(NAVY), ' rotation="-0.75"')}${ellipse(0, 0, 66, 66, fill('99E8F4FF') + stroke(NAVY, 9))}</Node></Node>`,
    ),
    held(
      'armRight',
      POSE.call,
      '0:56',
      'Call',
      `<Node rotation="0.32" name="phone" id="0:57">${rect(0, 0, PHONE_WIDTH, PHONE_HEIGHT, 9, fill(NAVY) + (C.limb?.phoneOutline ? stroke(C.limb.phoneOutline.color, C.limb.phoneOutline.width) : ''))}${rect(0, 0, PHONE_SCREEN_WIDTH, PHONE_SCREEN_HEIGHT, 4, fill('FF2A2E6B'))}</Node>${D.markup.waves}`,
    ),
  ],
};
const BONE_IDS = {
  armLeft: { upper: '0:300', lower: '0:301', hand: '0:302' },
  armRight: { upper: '0:303', lower: '0:304', hand: '0:305' },
  legLeft: { upper: '0:310', lower: '0:311' },
  legRight: { upper: '0:312', lower: '0:313' },
};
const boneAngle = (side) => {
  const { pivot, hand } = C[side];
  return Math.atan2(-(hand[0] - pivot[0]), hand[1] - pivot[1]);
};
const boneAxisAngle = (side) => boneAngle(side) + Math.PI / 2;
// The sleeve's centre line, from the shoulder to the middle of its round end.
const sleeveLength = (side) => {
  const { pivot, hand } = C[side];
  const total = Math.hypot(hand[0] - pivot[0], hand[1] - pivot[1]);
  return C.limb.sleeve ? total * C.limb.sleeve - C.limb.width / 2 : total - C.limb.width / 2;
};
// Convert an artboard hand target to the two rotations used by this arm rig. Targets
// are authored in the 500x500 artboard; undo Content's translation and scale first.
const solveHandAt = (side, target, bend = 1) => {
  const { pivot, hand } = C[side];
  const targetDrawing = [
    ((target[0] - RIG[0]) / C.k - (content[0] - RIG[0])) / content[2],
    ((target[1] - RIG[1]) / C.k - (content[1] - RIG[1])) / content[3],
  ];
  const dx = targetDrawing[0] - pivot[0];
  const dy = targetDrawing[1] - pivot[1];
  const reach = Math.hypot(dx, dy);
  const total = Math.hypot(hand[0] - pivot[0], hand[1] - pivot[1]);
  const upper = sleeveLength(side) / 2;
  const lower = total - upper;
  const distance = Math.max(
    Math.abs(upper - lower) + 0.001,
    Math.min(reach, upper + lower - 0.001),
  );
  const base = Math.atan2(dy, dx);
  const shoulderBend =
    Math.acos(
      Math.max(
        -1,
        Math.min(1, (upper * upper + distance * distance - lower * lower) / (2 * upper * distance)),
      ),
    ) * bend;
  const elbowBend = Math.acos(
    Math.max(
      -1,
      Math.min(1, (upper * upper + lower * lower - distance * distance) / (2 * upper * lower)),
    ),
  );
  const elbow = bend * (elbowBend - Math.PI);
  // The turn of the arm group (0:37), the short way round from hanging.
  const turn = base + shoulderBend - boneAxisAngle(side);
  const shoulder = Math.atan2(Math.sin(turn), Math.cos(turn));
  return { shoulder, elbow };
};
// The elbow stays low: inwards for a hand at the face or the paper, outwards for the phone.
const HAND_BEND = { think: -1, yawn: -1, write: -1, call: 1 };
const HAND_POSES = Object.fromEntries(
  Object.entries(C.handAt ?? {}).map(([pose, target]) => [
    pose,
    solveHandAt('armRight', target, HAND_BEND[pose]),
  ]),
);
const SOLVED = new Map();
// Put the right hand at its point (C.handAt); `wave` is the small loop of the elbow around it.
const setTargetPose = (tracks, target, wave) => {
  const pose = HAND_POSES[target];
  if (!pose) return;
  tracks['0:37 rotation'] = [[0, +pose.shoulder.toFixed(4)]];
  tracks['0:37 scaleY'] = [[0, 1]];
  tracks['0:304 rotation'] = wave.map(([f, v]) => [f, +(pose.elbow + v).toFixed(4)]);
  SOLVED.set(tracks, pose);
};
const skinnedPath = (
  id,
  length,
  name,
  color,
  thickness,
  pathAngle,
  offsetX = 0,
  offsetY = 0,
  from = 0,
  to = 1,
) => {
  const mid = length / 2;
  const count = C.limb.smooth ? 14 : 4;
  // A smooth limb bends over its middle half; the others at one point.
  const weightAt = (t) => {
    const lower = C.limb.smooth
      ? Math.round(Math.max(0, Math.min(1, (t - 0.25) / 0.5)) * 255)
      : t < 0.5
        ? 0
        : t > 0.5
          ? 255
          : 127;
    if (lower === 0) return '<Weight/>';
    if (lower === 255) return '<Weight indices="2"/>';
    return `<Weight values="${255 - lower + lower * 256}" indices="513"/>`;
  };
  const vertices = Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)
    .map((t) => {
      const x = offsetX - Math.sin(pathAngle) * length * t;
      const y = offsetY + Math.cos(pathAngle) * length * t;
      return `<StraightVertex x="${x.toFixed(3)}" y="${y.toFixed(3)}">${weightAt(t)}</StraightVertex>`;
    })
    .join('');
  const mat = (a) =>
    `xx="${Math.cos(a).toFixed(5)}" xy="${Math.sin(a).toFixed(5)}" yx="${(-Math.sin(a)).toFixed(5)}" yy="${Math.cos(a).toFixed(5)}"`;
  return `<Shape name="${name}"><PointsPath name="Path">${vertices}<Skin name="Skin"><Tendon boneId="${id.upper}" ${mat(id.angle)} name="Upper"/><Tendon boneId="${id.lower}" ${mat(id.angle)} tx="${(Math.cos(id.angle) * mid).toFixed(3)}" ty="${(Math.sin(id.angle) * mid).toFixed(3)}" name="Lower"/></Skin></PointsPath><Stroke thickness="${thickness}" cap="round" join="round" name="Stroke"><SolidColor colorValue="${color}" name="Color"/></Stroke></Shape>`;
};
const skinnedLimb = (id, length, width, color, shade, pathAngle = 0) =>
  skinnedPath(id, length, 'limb', color, width, pathAngle) +
  skinnedPath(id, length, 'limb shade', shade, width, pathAngle, width * 0.16, width * 0.08);
const boneLegs = () => {
  const settings = C.limb.boneLegs ?? {
    legLeft: { x: -320, angle: -0.01 },
    legRight: { x: 180, angle: 0.01 },
    y: 58,
    width: 282,
    length: 439,
  };
  const one = (side, { x, angle }) => {
    const ids = BONE_IDS[side];
    const { width, length } = settings;
    const half = length / 2;
    const a = angle + Math.PI / 2;
    return `<Node x="${x}" y="${settings.y}" name="${side}"><RootBone length="${half}" rotation="${a}" name="${side} upper" id="${ids.upper}"><Bone length="${half}" name="${side} lower" id="${ids.lower}"/></RootBone>${skinnedLimb({ ...ids, angle: a }, length, width, C.limb.color, C.limb.shade)}</Node>`;
  };
  return one('legLeft', settings.legLeft) + one('legRight', settings.legRight);
};
const drawnHipLegs = () =>
  C.legs.hips
    .map(({ name, id, pivot: hip, parts: indexes }) => {
      const selected = shapes(C.legs.parts).filter((_, i) => indexes.includes(i));
      return `<Node x="${hip[0] - C.legs.pivot[0]}" y="${hip[1] - C.legs.pivot[1]}" name="${name}" id="${id}">${parts(selected, ...hip)}</Node>`;
    })
    .join('');
const boneArm = (side) => {
  const { pivot, hand, handParts } = C[side];
  const total = Math.hypot(hand[0] - pivot[0], hand[1] - pivot[1]);
  const length = sleeveLength(side);
  const half = length / 2;
  const ids = { ...BONE_IDS[side], angle: boneAxisAngle(side) };
  const held = HELD[side]
    .map((s) => {
      const rotation = Number(s.match(/rotation="([^"]+)"/)?.[1] ?? 0);
      const prop = s.match(/id="(0:\d+)"/)?.[1];
      const [x, y] = C.limb.propOffsets?.[prop] ?? [0, 0];
      const [propX, propY] =
        prop === '0:56' && C.limb.phoneAt && C.handAt?.call
          ? [
              (C.limb.phoneAt[0] - C.handAt.call[0]) / (K * content[2]),
              (C.limb.phoneAt[1] - C.handAt.call[1]) / (K * content[3]),
            ]
          : [x, y];
      return s.replace(
        /<Node x="[^"]+" y="[^"]+" rotation="[^"]+"/,
        `<Node x="${+propX.toFixed(3)}" y="${+propY.toFixed(3)}" rotation="${rotation.toFixed(5)}"`,
      );
    })
    .join('');
  const handDrawing = handParts
    ? parts(
        shapes(C[side].parts).filter((_, i) => handParts.includes(i)),
        ...hand,
      )
    : '';
  // The held things hang from the hand node, which can counter the arm's turn; the drawn hand
  // and the palm turn with the forearm.
  const wrist = (total - half).toFixed(3);
  const at = `x="${wrist}" y="0" rotation="${(-ids.angle).toFixed(5)}"`;
  const drawn = handDrawing ? `<Node ${at} name="drawn hand">${handDrawing}</Node>` : '';
  const chain = `<RootBone length="${half.toFixed(3)}" rotation="${ids.angle.toFixed(5)}" name="arm upper" id="${ids.upper}"><Bone length="${half.toFixed(3)}" name="arm lower" id="${ids.lower}"><Node ${at} name="hand" id="${ids.hand}">${held}</Node>${drawn}</Bone></RootBone>`;
  const { width, color, shade, outline, palm } = C.limb;
  const angle = boneAngle(side);
  const skin = skinnedLimb(ids, length, width, color, shade, angle);
  // The round hand and the contour bend with the arm as strokes of their own: one silhouette,
  // no line across the wrist, open where the arm leaves the body.
  const tip = (total + (palm?.size ?? 0) * 0.12) / length;
  const palmPath = (name, paint, size) =>
    skinnedPath(ids, length, name, paint, size, angle, 0, 0, tip - 0.001, tip);
  const hand2 = palm ? palmPath('palm', palm.color, palm.size) : '';
  const contour = outline
    ? skinnedPath(
        ids,
        length,
        'contour',
        outline.color,
        width + outline.width * 2,
        angle,
        0,
        0,
        0.2,
        1,
      ) + (palm ? palmPath('palm contour', outline.color, palm.size + outline.width * 2) : '')
    : '';
  // A drawn hand comes out from under its sleeve.
  return drawn ? skin + chain : chain + hand2 + skin + contour;
};
// The pencil keeps its shape while the arm reaches (it is drawn inside the arm).
const HELD_SCALE = +(1 / content[3]).toFixed(4);
const reaching =
  POSE.reach === 1
    ? {}
    : {
        '0:36 scaleY': [[0, POSE.reach]],
        '0:37 scaleY': [[0, POSE.reach]],
      };
// Props on the lap, where both hands meet.
const WRITE_AT = onRig(
  between(
    handAt('armLeft', POSE.writeLeft, POSE.reach),
    handAt('armRight', mean(POSE.write), POSE.reach),
  ),
  // Held up in front when the arms reach forward; resting on the lap otherwise.
  POSE.reach < 1 ? -46 : 14,
);
const CODE_AT = onRig(
  between(
    handAt('armLeft', mean(POSE.codeLeft), POSE.reach),
    handAt('armRight', mean(POSE.codeRight), POSE.reach),
  ),
  C.limb?.bones ? 20 : -40,
);
// Props: what it is doing while it works.
const PROPS = {
  write: group(
    '0:50',
    'Write',
    ...WRITE_AT,
    `<Node rotation="-0.18" name="paper">${D.markup.paperLines}${rect(0, 0, 74, 92, 6, fill(WHITE) + stroke('FFD9DCEF', 2))}</Node>`,
  ),
  code: group(
    '0:54',
    'Code',
    ...CODE_AT,
    `<Node name="laptop" id="0:55">${rect(0, -6, 150, 92, 8, fill(NAVY))}${ellipse(0, -6, 16, 16, fill('FF2A2E6B'))}${rect(0, 44, 176, 12, 5, fill('FF2A2E6B'))}</Node>${D.markup.tags}`,
  ),
};
const PAPER_IN_BODY = C.limb?.paperBehind
  ? PROPS.write.replace(
      /<Node x="[^"]+" y="[^"]+" opacity=/,
      `<Node x="${((WRITE_AT[0] - content[0]) / content[2] - BODY[0]).toFixed(2)}" y="${((WRITE_AT[1] - content[1]) / content[3] - BODY[1]).toFixed(2)}" scaleX="${(1 / content[2]).toFixed(4)}" scaleY="${(1 / content[3]).toFixed(4)}" opacity=`,
    )
  : '';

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
// Arms drawn at their own angle: every arm key is turned by the character's offset.
const ARM_OFFSET = { '0:36': R(C.armOffset[0]), '0:37': R(C.armOffset[1]) };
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
  ...(C.limb?.bones ? {} : { '0:35 rotation': 0 }),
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
  ...(C.limb?.bones
    ? {
        '0:20 x': BODY[0],
        '0:20 y': BODY[1],
        '0:20 rotation': 0,
        '0:20 scaleX': 1,
        ...Object.fromEntries(
          ['0:301', '0:304', ...(HAS_BONE_LEGS ? ['0:311', '0:313'] : [])].map((id) => [
            `${id} rotation`,
            0,
          ]),
        ),
      }
    : {}),
  ...(C.float ? { '0:35 scaleX': 1, '0:35 scaleY': 1 } : {}),
  ...Object.fromEntries((C.legs.hips ?? []).map(({ id }) => [`${id} rotation`, 0])),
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
  '0:58 opacity': 0,
  '0:58 scaleY': HELD_SCALE,
  '0:36 scaleY': 1,
  '0:37 scaleY': 1,
  ...D.rest,
};
const K = C.k;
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
      const turn = prop === 'rotation' ? (ARM_OFFSET[obj] ?? 0) : 0;
      // A head on a neck turns less than a whole figure that tilts (C.headTurn).
      const ease = obj === '0:10' && prop === 'rotation' ? (C.headTurn ?? 1) : 1;
      return track(
        obj,
        prop,
        list.map(([f, v]) => [f, +(v * ease + turn).toFixed(4)]),
      );
    })
    .join('')}</LinearAnimation>`;
};
const breathe = (d, amount) => ({
  '0:20 scaleY': [
    [0, 1],
    [d / 2, 1 + amount],
    [d, 1],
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
const lagCycle = (keys, duration, lag = 8) => [
  [0, keys[0][1]],
  ...keys
    .slice(1)
    .filter(([f]) => f < duration)
    .map(([f, v]) => [Math.min(duration - 1, f + lag), v]),
  [duration, keys[0][1]],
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
        [0, R(POSE.wave)],
        [20, R(POSE.wave - 15)],
        [40, R(POSE.wave + 5)],
        [60, R(POSE.wave - 15)],
        [80, R(POSE.wave)],
        [120, R(POSE.wave)],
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
      ...arms(swing(180, 8, 11), swing(180, ...POSE.think)),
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
      ...arms(hold(POSE.blocked[0]), hold(POSE.blocked[1])),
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
      ...arms(swing(90, ...POSE.cheer), swing(90, -POSE.cheer[0], -POSE.cheer[1])),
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
      // Its lids are too heavy: closed, it tries to open them once in a while and cannot.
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
      ...arms(hold(POSE.sleeping[0]), hold(POSE.sleeping[1])),
    },
  ],
];
if (C.limb?.bones) {
  const elbows = C.limb.elbowMood ?? [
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
  ];
  MOODS.forEach((mood, i) => {
    const [, , duration, tracks] = mood;
    const right = lagCycle(elbows[i], duration, 8);
    tracks['0:304 rotation'] = right;
    tracks['0:301 rotation'] = right.map(([f, v]) => [f, -v]);
    if (HAS_BONE_LEGS) {
      tracks['0:311 rotation'] = [
        [0, i === 4 ? 0.08 : i === 6 ? 0.1 : 0.04],
        [duration, i === 4 ? 0.08 : i === 6 ? 0.1 : 0.04],
      ];
      tracks['0:313 rotation'] = [
        [0, i === 4 ? -0.08 : 0],
        [duration, i === 4 ? -0.08 : 0],
      ];
    }
    const lean = i === 1 ? 0.018 : i === 2 ? -0.025 : i === 5 ? -0.02 : 0.012;
    tracks['0:20 rotation'] = [
      [0, 0],
      [duration / 2, lean],
      [duration, 0],
    ];
    tracks['0:20 y'] =
      i === 1
        ? [
            [0, BODY[1]],
            [18, BODY[1] - 7],
            [42, BODY[1] + 5],
            [60, BODY[1]],
          ]
        : i === 2
          ? [
              [0, BODY[1]],
              [30, BODY[1] + 7],
              [70, BODY[1] - 3],
              [120, BODY[1]],
            ]
          : [
              [0, BODY[1]],
              [duration / 2, BODY[1] + (i === 5 ? -5 : 3)],
              [duration, BODY[1]],
            ];
  });
  setTargetPose(MOODS[3][3], 'think', [
    [0, 0],
    [90, 0.05],
    [180, 0],
  ]);
}
if (C.legs.hips) {
  MOODS.forEach((mood, i) => {
    const motion = C.legs.hipMotion[i];
    mood[3][`${C.legs.hips[0].id} rotation`] = motion[0];
    mood[3][`${C.legs.hips[1].id} rotation`] = motion[1];
  });
}
if (C.float) {
  MOODS.forEach((mood, i) => {
    const [, , duration, tracks] = mood;
    delete tracks['0:35 rotation'];
    tracks['0:35 scaleX'] = [
      [0, 1.04],
      [duration / 2, 0.96],
      [duration, 1.04],
    ];
    tracks['0:35 scaleY'] = [
      [0, 0.96],
      [duration / 2, 1.04],
      [duration, 0.96],
    ];
    if (i === 0) {
      tracks['0:10 y'] = [
        [0, hx],
        [duration / 2, hx - 14],
        [duration, hx],
      ];
    }
  });
}
// Task index: 0 none, 1 think, 2 write, 3 search, 4 code, 5 call.
const TASKS = [
  ['0:70', 'Sin tarea', 60, {}],
  ['0:71', 'Pensar', 90, D.tracks.think('0:37', POSE.think[0])],
  [
    '0:72',
    'Escribir',
    120,
    on('0:50', {
      ...D.tracks.write(),
      '0:58 opacity': [[0, 1]],
      '0:58 scaleY': [[0, +(HELD_SCALE / POSE.reach).toFixed(4)]],
      ...reaching,
      '0:36 rotation': hold(POSE.writeLeft),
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
          [0, R(POSE.write[0])],
          [10, R(POSE.write[1])],
          [20, R(POSE.write[0])],
          [30, R(POSE.write[1])],
          [40, R(POSE.write[0])],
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
      '0:37 rotation': swing(120, ...POSE.search),
    }),
  ],
  [
    '0:74',
    'Programar',
    60,
    on('0:54', {
      ...reaching,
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
            [0, R(POSE.codeLeft[0])],
            [8, R(POSE.codeLeft[1])],
            [15, R(POSE.codeLeft[0])],
            [23, R(POSE.codeLeft[1])],
            [30, R(POSE.codeLeft[0])],
          ],
          30,
          2,
        ),
        repeat(
          [
            [0, R(POSE.codeRight[0])],
            [8, R(POSE.codeRight[1])],
            [15, R(POSE.codeRight[0])],
            [23, R(POSE.codeRight[1])],
            [30, R(POSE.codeRight[0])],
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
      '0:37 rotation': hold(POSE.call),
    }),
  ],
];
if (C.limb?.bones) {
  const tap = (d, by) => [
    [0, 0],
    [d / 8, by],
    [d / 4, 0],
    [(d * 3) / 8, by],
    [d / 2, 0],
    [d, 0],
  ];
  setTargetPose(TASKS[1][3], 'think', tap(88, 0.09));
  TASKS[1][3]['0:304 rotation']?.at(-1).splice(0, 1, TASKS[1][2]);
  setTargetPose(TASKS[2][3], 'write', tap(120, 0.07));
  setTargetPose(TASKS[5][3], 'call', tap(56, 0.04));
  TASKS[5][3]['0:304 rotation']?.at(-1).splice(0, 1, TASKS[5][2]);
  if (HAND_POSES.write) TASKS[2][3]['0:58 scaleY'] = [[0, HELD_SCALE]];
  for (const [index, pose] of Object.entries(C.limb.boneTask ?? {})) {
    if (Number(index) === 1 && HAND_POSES.think) continue;
    if (Number(index) === 5 && HAND_POSES.call) continue;
    const tracks = TASKS[Number(index)][3];
    if (pose.left) tracks['0:301 rotation'] = pose.left;
    if (pose.right && !SOLVED.has(tracks)) tracks['0:304 rotation'] = pose.right;
  }
  TASKS.forEach((task) => {
    const tracks = task[3];
    for (const [bone, hand] of [
      ['0:301', null],
      ['0:304', '0:305'],
    ]) {
      const keys = tracks[`${bone} rotation`];
      if (keys) {
        tracks[`${bone} rotation`] = lagCycle(keys, task[2], 6);
        if (hand) {
          const shoulder = boneAxisAngle('armRight') + (SOLVED.get(tracks)?.shoulder ?? 0);
          tracks[`${hand} rotation`] = tracks[`${bone} rotation`].map(([f, v]) => [
            f,
            -shoulder - v,
          ]);
        }
      }
    }
  });
}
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
        C.poses.cheerReaction?.[0] ?? [
          [0, R(10)],
          [12, R(155)],
          [36, R(155)],
          [48, R(10)],
        ],
        C.poses.cheerReaction?.[1] ?? [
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
REACTIONS.push(...pastimes({ R, k, up: POSE.cheer[0], chin: POSE.think[0] }));
if (C.legs.hips && C.legs.cheer) {
  for (const [id, keys] of Object.entries(C.legs.cheer)) REACTIONS[2][3][`${id} rotation`] = keys;
}
if (C.limb?.bones) {
  for (const index of [1, 3]) {
    const tracks = REACTIONS[index][3];
    delete tracks['0:3 scaleY'];
    tracks['0:20 scaleY'] =
      index === 1
        ? [
            [0, 1],
            [12, 0.93],
            [24, 1.02],
            [36, 1],
          ]
        : [
            [0, 1],
            [14, 1.06],
            [40, 1],
          ];
    if (index === 3) {
      delete tracks['0:3 scaleX'];
      tracks['0:20 scaleX'] = [
        [0, 1],
        [14, 1.06],
        [40, 1],
      ];
    }
  }
  for (const index of [4, 5]) {
    const tracks = REACTIONS[index][3];
    const rotation = tracks['0:3 rotation'];
    delete tracks['0:3 rotation'];
    tracks['0:20 rotation'] = rotation;
  }
  const stretch = REACTIONS[6][3];
  delete stretch['0:3 scaleX'];
  delete stretch['0:3 scaleY'];
  stretch['0:20 scaleY'] = [
    [0, 1],
    [35, 1.06],
    [80, 1.06],
    [120, 1],
  ];
  stretch['0:20 scaleX'] = [
    [0, 1],
    [35, 0.97],
    [80, 0.97],
    [120, 1],
  ];
  delete REACTIONS[8][3]['0:3 scaleY'];
  REACTIONS[8][3]['0:20 scaleY'] = [
    [0, 1],
    [45, 1.04],
    [100, 1.04],
    [135, 1],
  ];
  Object.assign(REACTIONS[2][3], {
    '0:301 rotation': [
      [0, -0.2],
      [12, -0.35],
      [36, -0.1],
      [48, -0.2],
    ],
    '0:304 rotation': [
      [0, 0.2],
      [12, 0.35],
      [36, 0.1],
      [48, 0.2],
    ],
  });
  Object.assign(REACTIONS[3][3], {
    '0:304 rotation': [
      [0, 0.2],
      [10, 0.75],
      [20, 0.5],
      [30, 0.75],
      [40, 0.2],
    ],
  });
  Object.assign(REACTIONS[6][3], {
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
      [0, BODY[1]],
      [35, BODY[1] - 8],
      [80, BODY[1]],
      [120, BODY[1]],
    ],
  });
  Object.assign(REACTIONS[8][3], {
    '0:37 rotation': [
      [0, R(-10)],
      [25, R(80)],
      [100, R(80)],
      [130, R(-10)],
    ],
    '0:304 rotation': [
      [0, 0.6],
      [25, 0.6],
      [100, 0.6],
      [140, 0.6],
    ],
    '0:305 rotation': [
      [0, -boneAxisAngle('armRight') - 0.6],
      [25, -boneAxisAngle('armRight') - 0.6],
      [100, -boneAxisAngle('armRight') - 0.6],
      [140, -boneAxisAngle('armRight') - 0.6],
    ],
  });
  for (const index of [2, 3, 8]) {
    const [, , duration, tracks] = REACTIONS[index];
    for (const bone of ['0:301', '0:304']) {
      const keys = tracks[`${bone} rotation`];
      if (keys) tracks[`${bone} rotation`] = lagCycle(keys, duration, 6);
    }
    if (tracks['0:304 rotation'] && tracks['0:305 rotation']) {
      const shoulder = boneAxisAngle('armRight');
      tracks['0:305 rotation'] = tracks['0:304 rotation'].map(([f, v]) => [f, -shoulder - v]);
    }
  }
  for (const [index, tracks] of Object.entries(C.limb.boneReaction ?? {})) {
    Object.assign(REACTIONS[Number(index)][3], tracks);
  }
  if (HAND_POSES.yawn) {
    const { shoulder, elbow } = HAND_POSES.yawn;
    const there = (from, to) => [
      [0, from],
      [28, to],
      [100, to],
      [134, from],
    ];
    REACTIONS[8][3]['0:37 rotation'] = there(R(-10), +shoulder.toFixed(4));
    REACTIONS[8][3]['0:304 rotation'] = there(0.05, +elbow.toFixed(4));
  }
  if (C.float) {
    const base = C.shadow.pivot[1];
    const lift = (dy) => +(base + dy / (K * content[3])).toFixed(3);
    REACTIONS[2][3]['0:35 y'] = [
      [0, base],
      [16, lift(46)],
      [32, base],
      [40, lift(10)],
      [48, base],
    ];
  }
  if (HAS_BONE_LEGS)
    Object.assign(REACTIONS[2][3], {
      '0:311 rotation': [
        [0, 0],
        [12, -0.14],
        [36, -0.1],
        [48, 0],
      ],
      '0:313 rotation': [
        [0, 0],
        [12, 0.14],
        [36, 0.1],
        [48, 0],
      ],
    });
}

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

// Arms riding on a figure that leans (the head group): a mood that tilts it would turn them
// too, so they take that tilt back and point where the pose says.
const steady = (tracks) => {
  const tilt = tracks['0:10 rotation'];
  if (ARMS_ON !== 'head' || !tilt) return tracks;
  const lean = (tilt.reduce((sum, [, v]) => sum + v, 0) / tilt.length) * (C.headTurn ?? 1);
  const arm = (key) =>
    (tracks[key] ?? [[0, MOOD_REST[key]]]).map(([f, v]) => [f, +(v - lean).toFixed(4)]);
  return {
    ...tracks,
    '0:36 rotation': arm('0:36 rotation'),
    // A hand placed on the face goes with it.
    '0:37 rotation': SOLVED.has(tracks) ? tracks['0:37 rotation'] : arm('0:37 rotation'),
  };
};
const pivot = ([x, y]) => `x="${x}" y="${y}"`;
// One body: the arms hang from the group that holds the shoulders, so they breathe, lean and
// sink with it. Where the whole figure is one piece (the head group holds it), that one.
const ARMS_ON = C.body.parts.length ? 'body' : 'head';
const armsAt = ([
  px,
  py,
]) => `<Node x="${C.armRight.pivot[0] - px}" y="${C.armRight.pivot[1] - py}" name="armRight" id="0:37">
${
  C.limb?.bones
    ? boneArm('armRight')
    : `${HELD.armRight.join('\n')}
${C.limb ? limb('armRight') : parts(shapes(C.armRight.parts), ...C.armRight.pivot)}`
}
</Node>
<Node x="${C.armLeft.pivot[0] - px}" y="${C.armLeft.pivot[1] - py}" name="armLeft" id="0:36">
${
  C.limb?.bones
    ? boneArm('armLeft')
    : `${HELD.armLeft.join('\n')}
${C.limb ? limb('armLeft') : parts(shapes(C.armLeft.parts), ...C.armLeft.pivot)}`
}
</Node>`;
// Arms drawn here, like Compa's, instead of cut out of the drawing: a rounded limb from inside
// the shoulder to the hand, so it stays joined to the body at any angle (C.limb). At rest it
// points where the drawn arm did, so poses and held things keep their places.
const limb = (side) => {
  const { pivot, hand, handParts } = C[side];
  const { width: w, color, shade, outline, palm, cuff, sleeve = 1 } = C.limb;
  const [dx, dy] = [hand[0] - pivot[0], hand[1] - pivot[1]];
  // A sleeve stops at the wrist (C.limb.sleeve, a share of the way to the hand).
  const length = Math.hypot(dx, dy) * sleeve + w / 2;
  const turn = Math.atan2(-dx, dy).toFixed(4);
  const capsule = (x, y, paint) =>
    `<Shape x="${x}" y="${y}" name="limb"><Rectangle originX="0.5" originY="0.5" width="${w}" height="${length}" cornerRadiusTL="${w / 2}" name="Path"/>${paint}</Shape>`;
  const mid = length / 2 - w / 2;
  const end = length - w / 2;
  const hands = palm
    ? `${cuff ? rect(0, end - palm.size * 0.55, w * 1.02, w * 0.28, w * 0.1, fill(cuff)) : ''}${ellipse(0, end + palm.size * 0.12, palm.size, palm.size, fill(palm.color))}`
    : '';
  // The drawing's own hand, where it has one (C[side].handParts: shapes of the drawn arm), in
  // its place, under the sleeve: a hand, not a stump.
  const drawnHand = handParts
    ? parts(
        shapes(C[side].parts).filter((_, i) => handParts.includes(i)),
        ...pivot,
      )
    : '';
  return `<Node rotation="${turn}" name="limb">${hands}${capsule(0, mid, fill(color) + (outline ? stroke(outline, w * 0.08) : ''))}${capsule(w * 0.16, mid + w * 0.08, fill(shade))}</Node>\n${drawnHand}`;
};
// Where an arm rested, the drawing has no body (the arm covered it): a fill of the body's
// colour, over the body and under the arms, closes that gap when the arm moves away (C.patches).
const patches = ([px, py]) =>
  (C.patches ?? [])
    .map(({ color, points }) =>
      line(
        points.map(([x, y]) => [x - px, y - py]),
        fill(color),
      ).replace('isClosed="false"', 'isClosed="true"'),
    )
    .join('\n');
const out = `<Rive version="1" kind="fragment">
<Artboard defaultStateMachineId="0:90" viewModelId="0:100" width="500" height="500" name="${C.name}" id="0:1">
<Node x="${RIG[0]}" y="${RIG[1]}" scaleX="${K}" scaleY="${K}" name="rig" id="0:3">
${Object.values(SIGNALS).join('\n')}
${Object.values(PROPS)
  .filter((_prop, i) => !(C.limb?.paperBehind && i === 0))
  .join('\n')}
<Node x="${content[0] - RIG[0]}" y="${content[1] - RIG[1]}" scaleX="${content[2]}" scaleY="${content[3]}" name="Content">
${(C.front ?? []).map((name) => parts(groups[name], 0, 0)).join('\n')}
<Node ${pivot(BODY)} name="bodyGroup" id="0:20">
${ARMS_ON === 'body' ? armsAt(BODY) + patches(BODY) : ''}${C.limb?.paperBehind ? `\n${PAPER_IN_BODY}` : ''}
<Node ${pivot(HEAD)} name="headGroup" id="0:10">
${ARMS_ON === 'head' && !C.limb?.bones ? armsAt(C.head.pivot) + patches(C.head.pivot) : ''}
<Node name="eyesAt" ${pivot([EYES[0] - C.head.pivot[0], EYES[1] - C.head.pivot[1]])}>
<Node name="eyes" x="0" y="0" id="0:11">
${parts(groups[C.eyes], ...EYES, ['0:12', '0:13'])}
</Node>
</Node>
${ARMS_ON === 'head' && C.limb?.bones ? `${armsAt(C.head.pivot)}\n${patches(C.head.pivot)}` : ''}${parts(shapes(C.head.parts), ...C.head.pivot)}
</Node>
${parts(shapes(C.body.parts), ...BODY)}
</Node>
<Node ${pivot(C.float ? C.shadow.pivot : C.legs.pivot)} name="legsGroup" id="0:35">
${C.limb?.bones && C.limb.boneLegs !== false ? boneLegs() : C.legs.hips ? drawnHipLegs() : C.float ? parts(shapes(C.shadow.parts), ...C.shadow.pivot) : parts(shapes(C.legs.parts), ...C.legs.pivot)}
</Node>
${(C.back ?? [])
  .filter((_name) => !C.float)
  .map((name) => parts(groups[name], 0, 0))
  .join('\n')}
</Node>
</Node>
<StateMachine name="Glimo" id="0:90">
${layer('0:91', 'Estado', MOODS, 'state', 0)}
${layer('0:92', 'Tarea', TASKS, 'task', 20)}
${reactionLayer()}
<StateMachineLayer name="Parpadeo" id="0:93"><AnyState/><ExitState/><EntryState><StateTransition stateToId="${sid(60)}"/></EntryState><AnimationState animationId="0:86" id="${sid(60)}"/></StateMachineLayer>
</StateMachine>
${MOODS.map(([id, name, d, t]) => anim(id, name, d, steady(t), MOOD_REST)).join('\n')}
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
fs.writeFileSync(process.argv[4], out);

// Where the still drawing goes over the canvas (RiveCharacter shows it until the canvas holds
// the character), as shares of the artboard: the drawing, through Content and the rig.
const [vx, vy, vw, vh] = fs
  .readFileSync(path.join(path.dirname(url.fileURLToPath(import.meta.url)), C.drawing), 'utf8')
  .match(/viewBox="([^"]+)"/)[1]
  .split(' ')
  .map(Number);
const at = (v, i) => RIG[i] + K * (content[i] + v * content[2 + i] - RIG[i]);
const share = (v) => +((v / 500) * 100).toFixed(2);
console.log(
  JSON.stringify({
    left: share(at(vx, 0)),
    top: share(at(vy, 1)),
    width: share(K * vw * content[2]),
    height: share(K * vh * content[3]),
  }),
);
