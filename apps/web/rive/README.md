# Rive trial (branch `prueba-rive`)

A trial of the Rive engine for one character, "Buddy" ("Compa"), to show Luis.
Not part of the product rules yet: it adds a dependency and a JavaScript render loop.

- `compa/scene.rml`: source of `buddy.riv`, edited directly and published locally with
  `rive . --publish`, which writes `compa/build/Compa (Glimo).riv`: copy it over `buddy.riv`.
- `buddy.converted.rml` and `build-buddy.mjs`: used to make the first version from the
  original SVG drawing. That drawing is from Recraft (free plan, not for commercial use), and
  `compa/scene.rml` still comes from it.
- `../public/rive/buddy.riv`: the locally published file. Publish signed in to the paid workspace (`rive whoami`): on the
  free plan the file opens with the Rive splash screen, about 2.3 s before the character shows.
- The other four: `node build-character.mjs characters/<name>.mjs <name>.converted.rml <dir>/scene.rml`,
  then `rive <dir> --publish`, and copy the `.riv` to `../public/rive/<name>.riv`.

The state machine reads three view model numbers. `RiveCharacter.tsx` writes them.

- `state`: 0 idle, 1 working, 2 waiting, 3 thinking, 4 blocked, 5 done, 6 tired, 7 sleeping.
  Each state keys the pose and its signal (dots, "!", no entry, check, battery, "zz"),
  so a state never rests on colour alone.
- `task`: 0 none, 1 think, 2 write, 3 search, 4 code, 5 call. The props: paper and pencil,
  magnifier, laptop, phone. Each adds a small detail (task-details.mjs): think taps the chin
  while the dots come one by one, write fills the lines on the paper, search sweeps the lens
  and catches a glint, code sends up </> tags, call sends out sound waves.
- Arms: drawn in the builder (the drawing had them fused to the body) and hung from the
  shoulders, so every state, task and reaction can move them.
- Characters opt into jointed arms with `limb.bones: true`. Each arm uses upper and lower
  bones with a skinned stroke (`limb.smooth` bends it along the whole middle), and held tools sit under the hand bone. Set
  `limb.boneLegs` to provide optional leg dimensions and pivots; `false` leaves drawn legs in
  place. `limb.elbowMood`, `limb.boneTask` and `limb.boneReaction` hold character-specific
  elbow cycles for states, tasks and reactions. Estrella keeps its
  curved leg drawings and uses `legs.hips` plus `legs.hipMotion` for independent hip swings.
- A character can set `handAt` targets in 500x500 artboard pixels (for example,
  `handAt: { think: [250, 224], call: [318, 200] }`). The builder converts them through
  the Content transform and solves the upper and lower arm rotations with the law of cosines;
  pose motion stays as a small offset around that centre. `limb.phoneAt` places a phone centre
  in the same artboard coordinates.
  Glim uses `float` and `shadow` to bob over a floor shadow that only scales.
- `limb.outline` (`color` and `width`) draws one contour round the arm and its round hand, open at
  the shoulder. `limb.pencilFlip` leans the pencil the other way. `limb.pencilOutline` and `limb.phoneOutline` style those held props;
  `limb.paperBehind` places writing paper between the hands and torso. Floating characters keep
  the shadow's local y at its floor position during the cheer jump.
- `reaction`: 1 nod, 2 cheer, 3 talk, 4 tool, 5 relief, and the pastimes (pastimes.mjs) the
  floating character plays now and then while it rests: 6 stretch, 7 look around, 8 yawn.
  Each plays once and returns to rest;
  the component puts the number back to 0 after 250 ms, ready for the next one.

A fourth layer blinks on its own. Reduced motion and `data-glim-motion="off"` pause the player.
