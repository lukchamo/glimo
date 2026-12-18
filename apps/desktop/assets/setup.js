// The welcome window: one button connects Claude Code (the app does the work, see
// src/claude.ts), another leaves it for later. Nothing changes until the person clicks.

const COPY = {
  en: {
    title: 'Glimo for your desktop',
    beta: 'Beta',
    only: 'For now it works with Claude Code only.',
    what: 'I show what Claude Code is doing, right here on your desktop.',
    how: 'To do that I add a few hooks to your Claude Code settings. Only the moment and the kind of tool travel, never your prompts, files or answers, and nothing leaves this computer.',
    connect: 'Connect with Claude Code',
    later: 'Not now',
    failed: 'I could not connect it. You can try again from my icon, next to the clock.',
    ready: 'Done. Restart Claude Code and I will start showing what it does.',
    undo: 'You can disconnect it any time from my icon, next to the clock.',
    ok: 'Got it',
  },
  es: {
    title: 'Glimo para tu escritorio',
    beta: 'Beta',
    only: 'Por ahora solo funciona con Claude Code.',
    what: 'Te muestro lo que está haciendo Claude Code, aquí en tu escritorio.',
    how: 'Para eso agrego unos avisos a la configuración de tu Claude Code. Solo viaja el momento y el tipo de herramienta, nunca tus mensajes, archivos ni respuestas, y nada sale de este computador.',
    connect: 'Conectar con Claude Code',
    later: 'Ahora no',
    failed: 'No pude conectarlo. Puedes intentarlo otra vez desde mi ícono, junto al reloj.',
    ready: 'Listo. Reinicia Claude Code y empiezo a mostrar lo que hace.',
    undo: 'Puedes desconectarlo cuando quieras desde mi ícono, junto al reloj.',
    ok: 'Entendido',
  },
};

const locale = navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
const text = COPY[locale];
document.documentElement.lang = locale;
for (const node of document.querySelectorAll('[data-text]')) {
  node.textContent = text[node.dataset.text];
}

const connect = document.querySelector('#connect');
const error = document.querySelector('#error');
connect.focus();

connect.addEventListener('click', async () => {
  connect.disabled = true;
  error.textContent = '';
  const ok = await window.glimoSetup.connect().catch(() => false);
  if (ok) {
    document.querySelector('#ask').hidden = true;
    document.querySelector('#done').hidden = false;
    document.querySelector('#ok').focus();
  } else {
    error.textContent = text.failed;
    connect.disabled = false;
  }
});
document.querySelector('#later').addEventListener('click', () => window.glimoSetup.close());
document.querySelector('#ok').addEventListener('click', () => window.glimoSetup.close());
