# Bitácora de Glimo

Dónde vamos, qué falta y las ideas que van saliendo. Se actualiza al cerrar cada tanda de
trabajo, para no perder nunca el hilo. Qué es Glimo y por qué existe está en el
[PRD](PRD.md); esta bitácora cuenta el avance.

Última actualización: 11 de diciembre de 2026.

## En una frase

Glimo muestra a las IA como personajes vivos (glims) cuyo gesto es su estado real. Hoy
funciona con Claude Code en una app de escritorio: el personaje se para en tu pantalla y te
avisa cuando la IA trabaja, piensa, te espera o termina, sin gastar tokens.

## Dónde está cada cosa

| Lugar | Qué tiene |
| --- | --- |
| `lukchamo/glimo` (repo de Luis) | El proyecto original. No se toca hasta que Luis dé acceso. |
| `pundum/glimo` (copia privada, remoto `mio`) | Nuestro trabajo. Los PR van a la rama `dev`. |
| `pundum/glimo-app` (público) | Solo el instalador, para amigos. Última: v0.1.0-beta.5. |
| `pundum/glimo-beta` (privado) | Betas viejas (1 a 4). |
| Rama `todo-junto` | Copia de seguridad: todo lo hecho hasta el 10 de diciembre, en un commit. |
| Rama `prueba-rive` | La prueba del motor Rive con el personaje Compa. Sin commit todavía. |

## Lo que ya funciona

- **Conexión con Claude Code sin tokens.** Los hooks de Luis (`claude-hook.mjs`) son la
  única conexión; la app los instala sola en `~/.glimo`. Manda solo un estado y una frase
  de una lista fija; nunca prompts, respuestas ni archivos.
- **App de escritorio** (`apps/desktop`, Electron): trae su propia vitrina local, el
  personaje flota siempre encima, no se sale de los bordes de la pantalla, se arrastra, se
  puede hacer más grande o más pequeño (4 tamaños), camina un poco y te llama cuando no
  estás mirando a tu IA.
- **Ventana "Glimo"** al abrir: mesa giratoria para elegir personaje, tamaños, las IA
  conectadas con el color de su estado y una sala donde se ve cómo hablan entre ellas.
- **Personajes**: Glim, Estrella, Faro, Persona y, en la prueba, Compa.
  - Persona tiene gestos de tarea (pensar, escribir, buscar, programar, llamar) y uno por
    estado (café, saludar, pulgar, rascarse).
  - Estrella, Faro y Glim usan guantes flotantes para sus gestos.
  - Faro trabajando enciende la lámpara con halo y dos haces de luz.
- **Avisos**: globito con las palabras de la IA cuando termina o te necesita, saltito, y
  sin uso se ve como batería vacía hasta que Claude Code vuelve.
- **Cambiar de personaje** ya no muestra un cuadro blanco: se cambia sin recargar.

## La prueba con Rive (rama `prueba-rive`)

Objetivo: ver si un motor gráfico de verdad hace que los personajes se muevan más limpio,
para mostrárselo a Luis. Si dice que no, se vuelve a `todo-junto`.

- **Rive** (rive.app): el motor dibuja y anima; su CLI deja que Claude escriba las
  animaciones como texto (RML) y las revise con capturas. Plan gratis: el archivo lleva la
  marca de Rive. Sin marca: plan Cadet, 17 dólares al mes por persona.
- **Recraft** (recraft.ai): genera dibujos vectoriales (SVG). Plan gratis: los dibujos son
  públicos y no se pueden usar comercialmente; sirven para la prueba. Con derechos: plan
  Basic, unos 10 dólares al mes. Conectado a Claude por su conector (MCP).
- **Compa**: el personaje sentado que salió de Recraft, pasado a Rive. Tiene los 8 estados
  con su señal ("!", puntitos, check, batería, señal roja, "zz"), los gestos de tarea
  (papel y lápiz, lupa, laptop, teléfono) y las 5 reacciones (asentir, celebrar, hablar,
  herramienta, alivio). Mueve los brazos en cada estado y gesto. Probado en la app
  instalada con estados reales.
- **Al arrancar**, el lienzo de Rive se queda negro unos segundos (no sabemos por qué).
  Mientras tanto se ve un dibujo quieto de Compa sentado, y se cambia al animado cuando
  el lienzo ya muestra al personaje.
- **Agarrarlo con el ratón**: cuelga como un péndulo del punto donde lo agarras
  (`apps/web/src/lib/swing.ts`). La fuerza de la mano decide cuánto se mece; una
  sacudida fuerte lo hace dar vueltas y al soltarlo sale mareado con estrellitas.
- **La ventanita** trae desde el inicio espacio invisible alrededor para que se columpie
  sin cortarse, y ese espacio deja pasar los clics. Nunca cambia de tamaño al agarrarlo:
  en Windows eso dejaba copias fantasma en pantalla.
- Fuentes y cómo rehacerlo: `apps/web/rive/README.md`.
- **Para hablar con Luis antes de aceptarlo**, porque choca con reglas del proyecto:
  agrega una librería (`@rive-app/canvas-lite`) y el motor dibuja con un bucle de
  JavaScript, cuando las reglas piden animar solo con CSS.

## Lo que falta

- [ ] Mostrarle la prueba de Rive a Luis y decidir: seguir con Rive o volver a `todo-junto`.
- [ ] Si sigue Rive: pagar los planes, rehacer el dibujo final con derechos de uso, mover
      las dos piernas de Compa por separado y pulir la sombra del cuello.
- [ ] Guardar en commits lo de `prueba-rive` (cuando Stiven lo apruebe) y abrir el PR a
      `dev` de la copia.
- [ ] Pasar la revisión de código (code-review y simplify) antes del PR.
- [ ] Campo `task` en la Glimo Spec (necesita RFC y visto bueno de Luis).
- [ ] Que los personajes se miren al colaborar (`talkingTo`) y gestos por `world.activity`.
- [ ] Conectar otras IA además de Claude Code (por MCP).
- [ ] Hacer más tranquilo el "!" cuando la IA lleva muchos minutos esperando.
- [ ] Hallazgos de revisión sin resolver: las respuestas que lee `--read-questions` van a
      vitrinas en la nube, el `ask.json` compartido, y que al cerrar sesión se quite la
      batería de "sin uso".
- [ ] Las pruebas de navegador (`pnpm e2e`) no corren: falta descargar el navegador de
      Playwright (pedir permiso).
- [ ] Electron y Rive son dependencias nuevas: necesitan un issue aceptado antes de subir
      al repo de Luis.

## Ideas para después

- **Espacio de trabajo**: varias IA del equipo juntas, viendo en qué trabaja cada una y
  cómo reaccionan entre ellas. Encaja con el "Mundo vivo" del diseño y con `world` y
  `talkingTo` de la spec.
- **Persona hombre o mujer**, a elección.
- **Catálogo de personajes**: cada uno con significado y oficio (Estrella = impulso,
  ventas; Faro = vigilar; Gota = fluir; Panal = orden). Los clientes podrán pedir uno a
  medida.
- **Cara de la Estrella**: quedó la cara simple; decidir viendo las dos versiones lado a
  lado.
- **Costo en tokens**: decidir al final cómo evitar que Glimo gaste tokens de la persona
  con otras IA.

## Decisiones tomadas

- Los personajes tienen significado, no son decoración. El estado nunca depende solo del
  color: también ojos, señal y nombre.
- Nada de la conversación sale de la PC: solo estados, frases fijas y palabras de tarea.
- Nada se sube al repo de Luis sin su permiso. Commits y PR solo con el visto bueno de
  Stiven.
- Probar todo en local antes de proponer subirlo.
- Máximo una prueba que gaste créditos de IA por verificación.
