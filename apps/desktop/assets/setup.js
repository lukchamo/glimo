// The first-run window: the person pastes their vitrina link. The app (setup.cts) checks it
// and keeps only the address; this page never sees anything but its own text.

const COPY = {
  en: {
    title: 'Glimo for your desktop',
    beta: 'Beta',
    only: 'For now it works with Claude Code only.',
    step1: 'In your project, create a vitrina with "glimo init".',
    step2: 'Connect Claude Code with "glimo connect claude".',
    step3: 'Paste here the vitrina link that "glimo init" gave you.',
    label: 'Your vitrina link',
    save: 'Show my glim',
    key: 'Only the address is kept. The key after the # is never saved.',
    wrong: 'That does not look like a vitrina link. It looks like https://glimo.dev/v/ and a code.',
  },
  es: {
    title: 'Glimo para tu escritorio',
    beta: 'Beta',
    only: 'Por ahora solo funciona con Claude Code.',
    step1: 'En tu proyecto, crea una vitrina con "glimo init".',
    step2: 'Conecta Claude Code con "glimo connect claude".',
    step3: 'Pega aquí el enlace de la vitrina que te dio "glimo init".',
    label: 'El enlace de tu vitrina',
    save: 'Mostrar mi glim',
    key: 'Solo se guarda la dirección. La llave que va después del # nunca se guarda.',
    wrong: 'Eso no parece el enlace de una vitrina. Se ve como https://glimo.dev/v/ y un código.',
  },
};

const locale = navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
const text = COPY[locale];
document.documentElement.lang = locale;
for (const node of document.querySelectorAll('[data-text]')) {
  node.textContent = text[node.dataset.text];
}

const form = document.querySelector('form');
const input = document.querySelector('#link');
const error = document.querySelector('#error');
input.focus();

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  error.textContent = '';
  const ok = await window.glimoSetup.save(input.value);
  if (!ok) {
    error.textContent = text.wrong;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
});
