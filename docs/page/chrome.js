// Stands in for Chrome, so the extension's own popup can run on the project page.
// The page makes one of these, and the popup inside it shares it.
(() => {
  const shared = parent !== window && parent.demo;
  const demo = shared || makeDemo();
  window.demo = demo;
  window.chrome = demo.chrome;

  // Light and dark come from the switch on the page.
  const real = window.matchMedia.bind(window);
  window.matchMedia = (query) => (query === '(prefers-color-scheme: dark)' ? demo.dark : real(query));
  const tint = () => { document.documentElement.style.colorScheme = demo.dark.matches ? 'dark' : 'light'; };
  demo.dark.addEventListener('change', tint);
  tint();

  function makeDemo() {
    const looks = JSON.parse(localStorage.getItem('appearance') || '{}');
    const store = { theme: 'amber', popupStyle: 'bloom', ...looks };
    const listeners = [];
    const dark = new EventTarget();
    dark.matches = window.matchMedia('(prefers-color-scheme: dark)').matches;
    dark.set = (on) => {
      dark.matches = on;
      dark.dispatchEvent(new Event('change'));
    };
    const demo = { dark, store, asked: () => {}, refresh: async () => ({ success: true }) };
    demo.chrome = {
      storage: {
        local: {
          get: async (keys) => structuredClone(Object.fromEntries([keys].flat().filter((key) => key in store).map((key) => [key, store[key]]))),
          set: async (values) => {
            const changes = {};
            for (const [key, newValue] of Object.entries(structuredClone(values))) {
              changes[key] = { oldValue: store[key], newValue };
              store[key] = newValue;
            }
            for (const listener of listeners) listener(changes, 'local');
          }
        },
        onChanged: { addListener: (listener) => listeners.push(listener) }
      },
      runtime: {
        getManifest: () => ({ version: 'VERSION' }), // filled in by site.sh
        getURL: (path) => path,
        openOptionsPage: () => demo.asked('settings'),
        sendMessage: () => demo.refresh()
      },
      tabs: { create: ({ url }) => demo.asked(url.includes('history') ? 'history' : 'profile') }
    };
    return demo;
  }
})();
