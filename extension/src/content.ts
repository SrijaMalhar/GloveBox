import { shieldOpenMessages } from './shield';

// Gmail is a single-page app: watch for messages being opened and check each once.
let pending = false;
const run = () => {
  pending = false;
  shieldOpenMessages(document);
};
new MutationObserver(() => {
  if (pending) return;
  pending = true;
  window.setTimeout(run, 300);
}).observe(document.body, { childList: true, subtree: true });
run();
