# Rive trial (branch `prueba-rive`)

A trial of the Rive engine for one character, "Buddy" ("Compa"), to show Luis.
Not part of the product rules yet: it adds a dependency and a JavaScript render loop.

- `compa/scene.rml`: source of `buddy.riv`, edited directly and published locally with
  `rive . --publish`, which writes `compa/build/Compa (Glimo).riv`: copy it over `buddy.riv`.
- `buddy.converted.rml` and `build-buddy.mjs`: used to make the first version from the
  original SVG drawing. That drawing is from Recraft (free plan, not for commercial use), and
  `compa/scene.rml` still comes from it.
- `../public/rive/buddy.riv`: the locally published file (watermarked on the free plan).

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
- `reaction`: 1 nod, 2 cheer, 3 talk, 4 tool, 5 relief, and the pastimes (pastimes.mjs) the
  floating character plays now and then while it rests: 6 stretch, 7 look around, 8 yawn.
  Each plays once and returns to rest;
  the component puts the number back to 0 after 250 ms, ready for the next one.

A fourth layer blinks on its own. Reduced motion and `data-glim-motion="off"` pause the player.
