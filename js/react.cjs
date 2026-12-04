'use strict';
// "ateliq/react": a React hook for the Ateliq try-on. React is your app's own (an optional peer dependency).
// Safe in server rendering: the try-on loads in an effect, which runs only in the browser.

const React = require('react');
const { loadTryOn } = require('./tryon.cjs');

/**
 * Load the try-on and get { ready, error, open, close, scan }.
 * onAdd, onEvent and onClose may change between renders; the latest one is called.
 * @param {import('./tryon').TryOnOptions} options
 */
function useTryOn(options) {
  const o = options || {};
  const latest = React.useRef(o);
  latest.current = o;
  const [handle, setHandle] = React.useState(null);
  const [error, setError] = React.useState(null);
  // an add handler replaces the store's own cart, so it is set only when the first render passes onAdd
  const hasAdd = typeof o.onAdd === 'function';
  const { host, platform, homeButton, autoButton, nonce, timeoutMs } = o;

  React.useEffect(() => {
    let live = true;
    let h = null;
    setError(null);
    loadTryOn({ host, platform, homeButton, autoButton, nonce, timeoutMs }).then(
      (x) => {
        h = x;
        if (!live) { h.dispose(); return; }
        if (hasAdd) h.on('add', (item) => latest.current.onAdd(item));
        h.on('event', (e) => { if (typeof latest.current.onEvent === 'function') latest.current.onEvent(e); });
        h.on('close', () => { if (typeof latest.current.onClose === 'function') latest.current.onClose(); });
        setHandle(h);
      },
      (err) => { if (live) setError(err); },
    );
    return () => {
      live = false;
      if (h) h.dispose();
      setHandle(null);
    };
  }, [host, platform, homeButton, autoButton, nonce, timeoutMs, hasAdd]);

  const open = React.useCallback((target) => { if (handle) handle.open(target); }, [handle]);
  const close = React.useCallback(() => { if (handle) handle.close(); }, [handle]);
  const scan = React.useCallback((root) => { if (handle) handle.scan(root); }, [handle]);
  return { ready: !!handle, error, open, close, scan, handle };
}

module.exports = { useTryOn };
