# Bitácora de Glimo

Dónde vamos, qué falta y las ideas que van saliendo. Se actualiza con cada cambio o
decisión, en el momento, para no perder nunca el hilo. Qué es Glimo y por qué existe está en el
[PRD](PRD.md); esta bitácora cuenta el avance.

Última actualización: 21 de diciembre de 2026.

## En una frase

Glimo muestra a las IA como personajes vivos (glims) cuyo gesto es su estado real. Hoy
funciona con Claude Code y con Codex en una app de escritorio: el personaje se para en tu
pantalla y te avisa cuando la IA trabaja, piensa, te espera o termina, sin gastar tokens.

## Dónde está cada cosa

| Lugar                                        | Qué tiene                                                                                                                          |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `lukchamo/glimo` (repo de Luis)              | El proyecto original. Desde el 18 dic, Luis aceptó recibir el trabajo por pull request desde la copia pública `pundum/glimo-luis`. |
| `pundum/glimo` (copia privada, remoto `mio`) | Nuestro trabajo. Los PR van a la rama `dev`.                                                                                       |
| `pundum/glimo-app` (público)                 | Solo el instalador, para amigos. Última: v0.1.0-beta.11.                                                                           |
| `pundum/glimo-beta` (privado)                | Betas viejas (1 a 4).                                                                                                              |
| Rama `todo-junto`                            | Copia de seguridad: todo lo hecho hasta el 10 de diciembre, en un commit.                                                          |
| Rama `prueba-rive`                           | Nuestra línea de trabajo: Rive, los cinco personajes y Codex. Se une a `dev` por PR.                                               |

## Línea de tiempo

Lo más nuevo arriba. Una línea por cambio, decisión o descarte; el detalle va en su sección.

- **21 dic** · Guardado en dos commits en `prueba-rive`, solo en la PC: personajes con articulaciones y avisos (Codex sin energía, "sigue algo en marcha"). Sin subir; el PR de Luis no cambia hasta que Stiven lo pida.
- **21 dic** · "Sin energía" parecía despierto: los ojos se cerraban solo a la mitad. Corregido en Rive en los cinco personajes: ojos cerrados y, cada 4 segundos, un intento corto de abrirlos que no logra. Se distingue de "durmiendo" por la batería. Instalado y aprobado por Stiven. Regla de Stiven: lo que tenga que ver con cómo se ve o se mueve un personaje se hace en Rive.
- **21 dic** · Instalada en la PC de Stiven la prueba (sigue llamándose beta.11) con los cinco personajes nuevos, Codex sin energía y el arreglo de "sigue algo en marcha". Comprobado con la app real: Codex pasó a sin energía y dice "Me quedé sin uso. Vuelvo el 14 de enero". Stiven aprueba Estrella, Glim y Persona: los cinco personajes quedan aprobados.
- **21 dic** · El personaje de Claude decía "Sigue algo en marcha, espero a que acabe" aunque ya había terminado, y eso tapaba su pregunta. No era por Codex: Claude dejó encendida una página de prueba y Glimo la contó como trabajo pendiente. Página apagada; ahora Glimo reconoce también esas páginas (`claude-hook.mjs`).
- **21 dic** · Error que vio Stiven: Codex se quedó sin cupo y el Faro siguió despierto y callado. Causa: Codex anota 100% usado en sus archivos y Glimo lo lee, pero solo para la batería; nada cambia el estado a "Sin energía", y el aviso de uso sale una sola vez por periodo (desde el 90%). Arreglado (lo hizo Claude con permiso de Stiven, porque Codex no puede): al 100% la app pone sin energía a los personajes de Codex, dice qué día vuelve y los despierta al renovarse o si hay más uso. No interrumpe un turno que sigue ni tapa una pregunta. Cero tokens (`apps/desktop/src/codex-energy.ts`).
- **21 dic** · Estrella, Glim y Persona ya tienen articulaciones, como el Faro: Estrella enérgica y con las piernas sueltas, Glim flota y su sombra se queda en el piso, Persona con mangas que doblan y zapatos quietos. La mano se coloca por punto exacto (`handAt`) y el programa calcula hombro y codo. Codex empezó y se quedó sin cupo (vuelve el 14 ene 2027, 8:38 p. m.); con permiso de Stiven, como excepción para estos tres, los terminó Claude. Ya están en la web local; el Faro no cambió. Falta que Stiven los apruebe, el instalador y el commit.
- **21 dic** · El Faro (el que usa Codex en la pantalla de Stiven) estrena brazos y piernas con huesos, como Compa: codo suave en los 8 estados, las tareas y las reacciones, rodillas al saltar, sin la tirita crema entre las piernas ni las muescas rojas al cerrar los ojos. Codex lo programó; Claude corrigió un fallo que dejaba los codos congelados, los brazos al festejar y el teléfono. Estrella, Glim y Persona salen idénticos. Stiven lo aprobó al verlo moverse; Codex sigue con los otros tres. Sin el brillo de la lámpara. Sin commit.
- **21 dic** · Recraft no se paga todavía: se decide cuando Glimo esté más avanzado o pase al grupo de developer. Hasta entonces los 5 dibujos actuales siguen siendo de prueba (uso personal). Lo siguiente en Rive: dar a Estrella, Faro, Glim y Persona los movimientos suaves que ya tiene Compa.
- **21 dic** · Stiven compró Rive Cadet. Los 5 personajes rehechos y publicados sin la pantalla de Rive (Faro y Glim ya sin las sombras viejas; archivos cerca de un tercio más ligeros; 5 de 500 publicaciones del mes). Comparados con los viejos: iguales en los 8 estados y las 5 tareas, y las 8 reacciones se mueven. De paso, en el navegador el personaje pasa de tardar 2,3 s en verse a 0,1 s: era la pantalla de Rive, muy probable causa del lienzo negro al arrancar; falta confirmarlo en la app instalada. Pasan 108 pruebas. Sin commit.
- **20 dic** · Plan para mañana (21 dic): (1) comprar Rive Cadet y rehacer los 5 personajes sin la pantalla de Rive (Faro y Glim sin sombras viejas); redibujar las partes de Compa que salieron de Recraft gratis. (2) Sin animador todavía: las reacciones de los 5 personajes y el café los hacemos nosotros, para no atrasarnos. (4) Mejoras: que los personajes se miren al colaborar, un "!" más tranquilo tras mucha espera y el lienzo negro de Rive al arrancar.
- **18 dic** · Instalador de Mac: lo arma Luis en su Mac. El código ya contempla Mac (solo esconder personajes en pantalla completa es de Windows y en Mac no hace nada), pero apps/desktop/package.json solo tiene el instalador de Windows: Luis agrega la parte de Mac. Decisión de Stiven: no lo hacemos nosotros.
- **18 dic** · Luis dio el visto bueno: todo el trabajo (Rive, animaciones, app de escritorio, subagentes, frases, bitácora) va a su repo en un pull request desde una copia pública en la cuenta de Stiven (`pundum/glimo-luis`), porque solo tenemos permiso de lectura en su repo. Antes se arreglaron 2 tablas mal alineadas que harían fallar el lint. Abierto como lukchamo/glimo#12 (33 commits, rama feat/rive-desktop); las pruebas automáticas esperan a que Luis las apruebe, por ser la primera vez desde una copia.
- **18 dic** · Commit de todo lo del día (taller, subagentes, movimientos y poses del menú, frases variadas). Antes, revisión de código: 2 arreglos (la frase variada se repetía igual en cada turno; al cambiar de IA el menú repetía la entrada). Revisión de simplificación: arreglos pequeños hechos por Claude; quedan para Codex, si se quiere, ordenar cómo se eligen las frases en el aviso, que la entrada y las llegadas del menú no dependan de temporizadores y unificar las reglas de movimiento reducido del CSS.
- **18 dic** · Las frases ya no son siempre las mismas: cada cosa que dice el personaje (avisos de Claude Code y Codex, y el globito del flotante) tiene 3 formas con el mismo sentido; se elige al cambiar de estado y se mantiene mientras dure, así no hay más avisos a la vitrina. Las preguntas de Claude Code no se tocan (son su texto real). Codex en 1 vuelta; Claude reescribió las frases que sonaban a robot. Pasan 95 + 72 + 108 pruebas. Regla nueva en CLAUDE.local.md: hablarle a Stiven solo en español. Al armar el instalador salieron 2 errores de tipos que dejó Codex (las pruebas no los ven); los corrigió Claude y desde ahora se corre pnpm typecheck antes de cada instalador. Instalado el 18 dic a las 6:00 p. m. (también las poses y la entrada del menú, desde las 4:36 p. m.). Sin commit.
- **18 dic** · Stiven no notaba los movimientos del menú y veía a los personajes de la mesa hacer todos lo mismo. Revisado dentro de la ventana real (Glimo abierto con puerto de depuración desde su terminal): sí estaban vivos, pero el reposo iba en coro y la entrada era muy tenue y en parte ocurría antes de verse la ventana. Codex: cada personaje con su propia pose (inclinación fija; el del frente derecho) y sus pasatiempos (estirarse, mirar, bostezar) en momentos distintos, nunca dos a la vez; entrada más visible (la mesa, los personajes uno tras otro, las secciones 01-03) que espera a que la ventana se vea y se repite al volver a abrirla; puntito en vivo y de estado más visibles. Pasan 107 pruebas; visto en el navegador normal y reducido. Sin commit.
- **18 dic** · El menú deja de cambiar de golpe (Stiven lo sentía seco y plano). 5 movimientos elegidos con la skill find-animation-opportunities: entrada del escenario al abrir, el nombre entra desde el lado del giro, la IA que llega entra (fila y asiento en el taller), el puntito de estado crece una vez al cambiar, el puntito "en vivo" respira. Descartados: hover en filas, fondo animado, parpadeo mientras trabaja. Codex en 2 vueltas; Claude arregló que con movimiento reducido la fila nueva aún se movía y que la entrada se cancelaba al empezar. Pasan 107 pruebas; visto en el navegador normal y reducido. Instalado en la PC de Stiven el 18 dic a las 4:15 p. m. (con la mesa giratoria viva). Sin commit.
- **18 dic** · En la mesa giratoria del menú los personajes de los lados ya no quedan quietos como foto: todos se mueven (antes solo el del frente). Una línea de Claude en Turntable.tsx; con movimiento reducido siguen quietos. Pasan 106 pruebas; visto en el navegador. Instalado el 18 dic a las 4:15 p. m.; sin commit.
- **18 dic** · Los subagentes de Claude Code salen como glims propios, con nombre por oficio ("Explorador · glimo", "Planificador · glimo"), el mismo personaje que su líder y un hilo hacia él en el taller. Usan los avisos `SubagentStart`/`SubagentStop` (confirmados en la documentación de Claude Code); se van al terminar, a los 10 min sin noticias o al cerrar la sesión; como máximo 8; cero tokens, nada de lo que escriben sale de la PC. Solo Claude Code (Codex queda para después). Codex en 1 vuelta; pasan 94 pruebas del CLI y 72 del escritorio; visto en el navegador. Instalado en la PC de Stiven el 18 dic a las 2:44 p. m. (los dos avisos nuevos quedaron en su Claude Code) y probado con un subagente real: apareció y se fue solo al terminar. Luego, a pedido de Stiven, en el taller el subagente se ve más pequeño que su líder (72 %, encogido desde los pies para que siga sentado); cambio de Claude, visto en el navegador e instalado en la PC de Stiven el 18 dic a las 2:54 p. m.; Stiven vio al Explorador en su menú con un subagente real (dura lo que dura el subagente, unos 20 s). Sin commit.
- **18 dic** · Stiven notó que en el taller faltaban animaciones: solo tenían alivio, herramienta y hablar. Ahora tienen las mismas del personaje flotante: festeja al terminar, habla cuando te espera, asiente al despertar, se estira, mira o bosteza cuando descansa (cada uno a su ritmo) y los demás asienten cuando uno termina. Codex (1 vuelta) más un arreglo de Claude: los relojes del descanso se reiniciaban con cada novedad de otra IA. Pasan 106 pruebas; visto en el navegador. Sin instalar ni commit.
- **18 dic** · La sala pasa a ser "el taller": los personajes que eligió Stiven (por IA: cc- Claude, cx- Codex) en Rive, de frente en un mesón, el que te espera se adelanta, hilos entre los que hablan. Antes salían personajes al azar y planos. Codex en 2 vueltas (unos 85 000 tokens) más ajustes de Claude (nombres centrados, patas del mesón en los extremos). Pasan 104 pruebas. Instalado en la PC de Stiven el 18 dic a las 12:58 p. m.; sin commit.
- **17 dic** · Rediseño del menú (pedido: lindo, ambicioso, sin tantas tarjetas redondeadas). Dirección
  "el escenario y la libreta": izquierda azul a sangre con el personaje grande; derecha hoja clara con
  secciones numeradas y líneas finas, sin cajas. Codex lo hizo en 6 vueltas (unos 320 000 tokens: las
  primeras rompían la mesa y la libreta). A Stiven le gustó el rumbo; pulido: mesa que crece y
  se centra, sala que llena su espacio, y en ventanas bajas (menos de 760 px) la sala se oculta y la lista usa ese lugar. Colores: se
  probaron 8 combinaciones y Stiven eligió negro tinta con blanco (sin azul ni amarillo en el menú). Pasan 101 pruebas. Instalado en la PC de Stiven el
  2026-12-17 a las 11:37 p. m. (beta 10 local, sin publicar); a Stiven le gustó. Commit b2a139b; publicado como beta 11.
- **17 dic** · Beta 10: personajes nítidos en el menú y sesiones ya abiertas seguidas en vivo. Commit
  en `prueba-rive`, subido a la copia privada y publicado en `glimo-app` para el amigo de Stiven.
- **17 dic** · Stiven confirma que Compa ya dice que espera algo en segundo plano. Beta 10 de prueba
  (personajes nítidos) instalándose en su PC; sin commit ni publicar.
- **17 dic** · Al amigo de Stiven, un proyecto abierto antes de instalar Glimo no avisa (un chat nuevo
  sí). Causa probable: Claude Code lee los avisos al abrir una sesión; las ya abiertas no los ven.
  Stiven quiere que funcione sin reiniciar: Glimo seguirá en vivo los archivos
  de sesión de Claude Code (ocupada/libre), no solo al abrir. Codex lo hizo en 2 vueltas (unos 109 000
  tokens); revisado, 263 pruebas pasan. Beta 10 de prueba instalada; falta probarlo con una sesión abierta antes.
- **17 dic** · Personajes pixelados en la mesa giratoria del menú: cada uno se dibuja al tamaño que
  tenía al cargar (ya encogido) y luego se estira al girar. Encargado a Codex: dibujarlos a su tamaño
  real con margen. Codex lo hizo (unos 33 000 tokens): se dibujan a 2x (máx. 512 px); Claude ajustó una
  línea para no bajar nunca de la nitidez de la pantalla. Probado girando la mesa; sin instalar ni commit.
- **17 dic** · Beta 9: menú ancho sin scroll, personajes vuelven tras un juego en pantalla completa,
  globito de espera fijo y la pregunta final releída. Commit en `prueba-rive`, subido a la copia
  privada, publicado en `glimo-app` e instalado en la PC de Stiven, para que un amigo lo pruebe.
- **17 dic** · A veces Glimo avisa "terminé" sin la pregunta final. Causa probable: el aviso lee la
  conversación antes de que Claude Code guarde el último mensaje. Encargado a Codex: releer unas
  veces si no la encuentra (hasta 3, cada 200 ms; no espera si el mensaje final ya está guardado). Lo
  hizo Codex (unos 47 000 tokens); revisado, 90 pruebas pasan. En la beta 9 Stiven confirmó que la pregunta ya sale.
- **17 dic** · Compa no decía que espera mientras trabaja Codex: el aviso llegaba, pero el globito
  se borraba a los 8 s. Ahora se queda hasta que cambia el estado (una línea, Claude). Probado en el
  navegador; sin instalar ni commit.
- **17 dic** · Error: tras cerrar un juego en pantalla completa, los personajes quedan detrás de todo.
  Causa: Windows les quita el "siempre encima" y nada lo devuelve. Encargado a Codex: vigilar la
  pantalla completa y, al salir, volver a ponerlos encima. Codex lo hizo (unos 48 000 tokens); revisado, 70 pruebas pasan y el vigilante responde en esta PC. Instalado como beta 9 de prueba (con el menú ancho) para que Stiven lo pruebe con un juego; sin commit ni publicar.
- **17 dic** · Al menú no le gusta el scroll a Stiven. Decide: ventana ancha con todo a la vista
  (tres columnas: personajes, IA, sala). Codex lo hizo en 4 vueltas (unos 150 000 tokens): ventana de hasta 1180x720,
  tres columnas desde 1080 px, la mesa giratoria se achica en pantallas bajas. Revisado de 1080x560 a 1904x1000. Sin instalar ni commit.
- **17 dic** · Beta 8: menú en dos columnas, un "En pantalla" por IA, sin personaje al desconectar
  todas las IA y Compa esperando mientras trabaja Codex. Commit en `prueba-rive`, subido a la copia
  privada, publicado en `glimo-app` e instalado en la PC de Stiven.
- **17 dic** · Con trabajo en segundo plano, el globito mostraba la pregunta final de Claude en
  vez de la espera. Ahora gana la espera y la pregunta sale al terminar de verdad. Lo hizo Codex
  (unos 24 000 tokens); revisado, 88 pruebas pasan. Stiven lo aprueba así; el instalador queda para después.
- **17 dic** · Menú no responsive: bien de 360 a 560 px, pero en ventanas anchas se queda en una
  columna de 560 px. Codex lo hizo (solo CSS): dos columnas desde 880 px; Claude ajustó una línea para que la columna derecha no quede angosta. Probado de 360 a 1920 px, sin instalar.
- **17 dic** · Regla escrita en CLAUDE.local.md: programa Codex; Claude solo hace cambios mínimos
  (un texto, un color, una línea). Los arreglos del 16 y 17 de diciembre los programó Claude.
- **17 dic** · Menú: un "En pantalla" por IA ("Claude Code en pantalla", "Codex en pantalla"),
  uno debajo del otro, en vez de uno solo que cambiaba según la IA elegida arriba. En local.
- **17 dic** · Portada de `glimo-app` al día: beta 7, Codex y la diferencia entre "En pantalla" y
  desconectar una IA.
- **17 dic** · Beta 7 publicada en `pundum/glimo-app` (Claude Code y Codex) e instalada en la PC de
  Stiven. Versión de la app: 0.1.0-beta.7. Sin commit todavía.
- **17 dic** · Menú: al desconectar las dos IA volvía a salir Claude dormido (y se iba al
  conectar Codex). Ahora, si Stiven las desconecta todas, no queda ningún personaje. En local,
  instalado. Ojo: "En pantalla" oculta al personaje; los interruptores de cada IA la desconectan.
- **17 dic** · La compra de Rive queda para después. Ahora: arreglar errores del menú de Glimo.
- **16 dic** · Stiven ya no ve los cuatro brazos. Le aprobaron comprar Rive: se recomienda Cadet
  (9 dólares al mes por persona, 500 publicaciones al mes, sin la pantalla de Rive al inicio).
  Después de comprar: rehacer los cinco `.riv` y abrir el PR a `dev`.
- **16 dic** · Guardado en un commit en `prueba-rive` (`fbf46f0`): batería de Codex, Codex abierto,
  espera en segundo plano y cuatro brazos. Subido a la copia privada, sin PR.
- **16 dic** · Codex no salía si solo estaba abierto (sus avisos llegan al escribirle). Ahora
  Glimo nota que está abierto y lo muestra "Listo"; y no llama a Stiven mientras usa Codex.
  El globito también avisa la espera en segundo plano. Instalado; Stiven ve la Estrella despierta.
- **16 dic** · Instalados en la PC de Stiven la batería de Codex y los arreglos de "terminé" y de
  los cuatro brazos. Sin commit; falta que los vea y confirme.
- **16 dic** · "Cuatro brazos" en los personajes que no son Compa: no se pudo reproducir fijo.
  Arreglado en local que la imagen fija y la animada salgan a la vez al cargar; falta que Stiven
  lo confirme. En Faro y Glim también quedaban sombras del brazo viejo: quitadas de la fuente,
  pero sus `.riv` siguen sin rehacer.
- **16 dic** · El cupo de Rive está agotado (50 de 50) hasta el 1 de enero. Publicar en local
  (`rive . --publish`) también gasta cupo: antes creíamos que no.
- **16 dic** · "Terminé, te toca" salía con trabajo en segundo plano. Ahora dice que espera, y
  mientras espera o descansa hace algo cada 25 a 60 segundos (antes, de 2 a 5 minutos). En
  local, sin instalar. El café de los personajes de Rive no existe: hay que animarlo.
- **16 dic** · Batería de Codex hecha y probada en el navegador, sin instalar ni commit. La
  programó Codex (gastó cerca del 4% de su plan mensual); Claude revisó y corrigió seis
  detalles.
- **16 dic** · Regla: cada cambio o decisión se anota aquí en el mismo turno.
- **16 dic** · Batería de uso: Stiven aprueba hacerla solo para Codex; en Claude queda descartada.
- **16 dic** · Compa rehecho: aprobado, instalado en la PC de Stiven y subido a `prueba-rive`
  (`23c10a6`).
- **16 dic** · Primera tarea para Codex (Compa): la dejó casi sin hacer y la terminó Claude. En
  su entorno no existe `pnpm`: darle los comandos directos (`node node_modules\vitest\vitest.mjs run`).
- **16 dic** · Forma de trabajo: Stiven ordena, Claude organiza y revisa, Codex programa lo grande.
- **16 dic** · Codex conectado, un personaje por IA y dormir arreglado (`2a23128`, PR 5 en `dev`).
- **14 dic** · El globito muestra la pregunta entera; el personaje se sacude al desatascarse
  (`aa992b8`, PR 4). Aviso de turno interrumpido.
- **13 dic** · Se pensó en un animador externo para las reacciones de los cinco personajes en Rive (el 20 dic todavía no hay ninguno).
- **11 dic** · Cinco personajes en Rive, gestos de trabajo y descanso, reconexión sola (PR 2 y 3).
  Instalador beta 6 para amigos.
- **10 dic** · Batería vacía al quedarse sin uso. Stiven descarta leerla de la terminal.
- **9 dic** · App de escritorio que se instala sola, con su propia vitrina.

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

- **Codex** (desde el 15 de diciembre): se conecta solo, sin gastar tokens. Cada IA tiene su
  personaje en pantalla (hoy Claude es Compa y Codex el Faro) y cada uno se puede ocultar.
- **Turno interrumpido** (14 de diciembre): si detienes a la IA a la mitad, el personaje pasa
  a reposo y lo dice, en vez de quedarse trabajando.
- **Compa rehecho** (16 de diciembre): brazos y piernas con huesos, boca que cambia y ojos
  que se cierran en su sitio. Fuente: `apps/web/rive/compa/scene.rml`. El archivo del editor
  de Rive en internet quedó atrás: comparar antes de aceptar lo que entregue el animador.

## La prueba con Rive (rama `prueba-rive`)

Objetivo: ver si un motor gráfico de verdad hace que los personajes se muevan más limpio,
para mostrárselo a Luis. Si dice que no, se vuelve a `todo-junto`.

- **Rive** (rive.app): el motor dibuja y anima; su CLI deja que Claude escriba las
  animaciones como texto (RML) y las revise con capturas. Plan gratis: el archivo lleva la
  marca de Rive. Sin marca: plan Cadet, 9 dólares al mes por persona (precio de la página el 16 de diciembre).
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

- [ ] Que Luis revise el PR lukchamo/glimo#12 (Rive, app de escritorio, todo) y decida si sigue Rive.
- [ ] Si sigue Rive (Cadet ya pagado el 21 dic): rehacer el dibujo final con derechos de uso y
      pulir la sombra del cuello de Compa.
- [ ] Unir a `dev` el Compa rehecho (subido a `prueba-rive` el 16 de diciembre, sin PR).
- [ ] Antes de vender Glimo: los dibujos de los CINCO personajes (no solo Compa) salieron de
      Recraft con el plan gratis. Sus reglas (leídas el 21 dic): esos dibujos y sus modificaciones
      son de Recraft, solo para uso personal; lo creado con plan pagado sí es nuestro. Ya están en
      el PR público #12 y en el instalador público: decirle a Luis antes de que acepte. Salida:
      dibujos nuevos (a mano o con Recraft pagado), no calcar estos; o preguntarle a Recraft.
- [ ] Confirmar en la app instalada que los personajes nuevos ya no arrancan en negro, y sumarlos al PR lukchamo/glimo#12.
- [ ] Animar el café en los personajes de Rive (lo hacemos nosotros, plan del 21 dic).
- [ ] Reacciones de los 5 personajes en Rive: no hay animador todavía, las hacemos nosotros (plan del 21 dic).
- [ ] Campo `task` en la Glimo Spec (necesita RFC y visto bueno de Luis).
- [ ] Que los personajes se miren al colaborar (`talkingTo`) y gestos por `world.activity`.
- [ ] Conectar más IA, además de Claude Code y Codex.
- [ ] Hacer más tranquilo el "!" cuando la IA lleva muchos minutos esperando.
- [ ] Hallazgos de revisión sin resolver: las respuestas que lee `--read-questions` van a
      vitrinas en la nube, el `ask.json` compartido, y que al cerrar sesión se quite la
      batería de "sin uso".
- [ ] Las pruebas de navegador (`pnpm e2e`) no corren: falta descargar el navegador de
      Playwright (pedir permiso).
- [ ] Electron y Rive son dependencias nuevas: van declaradas en el PR #12; Luis decide si las acepta.

## La batería de uso

Ya se investigó dos veces (10 y 16 de diciembre). No repetirlo salvo que Claude Code cambie.

- **Qué quiere Stiven**: un aviso cuando ya se usó cerca del 90%, y que le sirva a todo el
  mundo, también a quien no usa la terminal.
- **Claude Code**: el porcentaje solo llega a la barra de estado de la terminal. Los hooks no
  lo traen y la app de escritorio no ejecuta esa barra (vigilado las dos veces).
- **Decidido**: no depender de la barra de la terminal, porque a otra gente no le
  funcionaría. Tampoco usar la llave privada de Claude.
- **Lo que sí hay con Claude**: batería vacía cuando Claude Code avisa que se acabó el uso.
- **Codex**: anota el porcentaje y la fecha de renovación en sus archivos de sesión, en la
  PC (`rate_limits`). Se puede leer sin tokens, también con su app de escritorio.
- **Cómo quedó en Codex**: batería con número al pasar el mouse, fija desde el 90% usado; dice
  cuándo se renueva y avisa una sola vez por periodo, sin tapar una pregunta. Sin dato seguro
  no sale. Solo se leen el porcentaje y la fecha (`apps/desktop/src/usage.ts`).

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
- Las tareas grandes de código van a Codex; las pequeñas las hace Claude, que revisa todo.
- Los ojos de Compa van lisos, sin puntos de brillo.
