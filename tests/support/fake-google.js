// Google sign-in through the Auth emulator, without Google's servers.
//
// signInWithPopup talks to the emulator's helper iframe through gapi.iframes, which
// Firebase loads from apis.google.com/js/api.js (the emulator's iframe loads it too).
// Tests never reach Google, so that script is answered with this small stand-in: the
// two halves of gapi.iframes the SDK and the emulator iframe use (open/ping/register/
// send), as plain postMessage between the page and the iframe. Everything else is the
// real flow: the SDK opens the emulator's sign-in popup, the test picks an account in
// it, the emulator relays the result and the SDK signs in with it.
const GAPI_URL = 'https://apis.google.com/js/api.js**';

/* Runs in the page and in the emulator's iframe; no access to the test's scope. */
const FAKE_GAPI = `(() => {
  const TAG = '__lifexpFakeGapi';
  // The page waits for the iframe to say it is ready; the iframe's parent is there already.
  function channel(peer, readyNow) {
    const handlers = {}, inbox = {}, replies = {};
    let nextId = 1, readyResolve;
    const ready = new Promise((resolve) => (readyResolve = resolve));
    if (readyNow) readyResolve();
    const post = (msg) => peer().postMessage(Object.assign({ [TAG]: true }, msg), '*');
    const answer = (msg) => {
      Promise.resolve(handlers[msg.name](msg.data)).then((result) => post({ kind: 'reply', id: msg.id, responses: [result] }));
    };
    window.addEventListener('message', (e) => {
      const msg = e.data;
      if (!msg || !msg[TAG] || e.source !== peer()) return;
      if (msg.kind === 'ready') readyResolve();
      else if (msg.kind === 'send') handlers[msg.name] ? answer(msg) : (inbox[msg.name] = inbox[msg.name] || []).push(msg);
      else if (msg.kind === 'reply' && replies[msg.id]) replies[msg.id](msg.responses);
    });
    return {
      ready,
      register(name, handler) {
        handlers[name] = handler;
        (inbox[name] || []).splice(0).forEach(answer);
      },
      send(name, data, callback) {
        const id = nextId++;
        replies[id] = callback || (() => {});
        ready.then(() => post({ kind: 'send', name, data, id }));
      },
    };
  }

  const context = {
    // The page side: Firebase opens the emulator's helper iframe.
    open(options, onOpen) {
      const el = document.createElement('iframe');
      const attributes = options.attributes || {};
      Object.assign(el.style, attributes.style || {});
      el.setAttribute('aria-hidden', 'true');
      el.tabIndex = -1;
      el.src = options.url;
      const link = channel(() => el.contentWindow, false);
      const iframe = {
        restyle: () => Promise.resolve(),
        ping: (callback) => link.ready.then(() => callback && callback()),
        register: link.register,
        send: link.send,
      };
      options.where.appendChild(el);
      return Promise.resolve(onOpen(iframe));
    },
    // The iframe side: the emulator's page talks back to the page that opened it.
    getParentIframe() {
      return parentLink;
    },
  };
  const parentLink = window.parent !== window ? channel(() => window.parent, true) : null;
  if (parentLink) window.parent.postMessage({ [TAG]: true, kind: 'ready' }, '*');

  window.gapi = {
    load(_name, options) {
      setTimeout(() => (typeof options === 'function' ? options() : options.callback()));
    },
    iframes: { CROSS_ORIGIN_IFRAMES_FILTER: () => true, getContext: () => context },
  };
  const onload = new URL(document.currentScript.src).searchParams.get('onload');
  if (onload && typeof window[onload] === 'function') window[onload]();
  else if (typeof window.gapi_onload === 'function') window.gapi_onload();
})();`;

/** Answer api.js for this page (and its iframes) with the stand-in. */
async function fakeGoogleApis(page) {
  await page.route(GAPI_URL, (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_GAPI }));
}

/**
 * Click `button` (which calls signInWithPopup), then sign in as a new Google account
 * in the emulator's popup. Resolves once the popup has closed itself.
 */
async function signInWithEmulatedGoogle(page, button, { email, name }) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), button.click()]);
  await popup.waitForLoadState();
  await popup.locator('#add-account-button button').click();
  await popup.locator('#email-input').fill(email);
  await popup.locator('#display-name-input').fill(name);
  await popup.locator('#sign-in').click();
  await popup.waitForEvent('close');
}

module.exports = { fakeGoogleApis, signInWithEmulatedGoogle };
