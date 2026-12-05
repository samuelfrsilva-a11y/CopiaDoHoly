// O painel é a autoridade da saída. Só a janela que ele abriu recebe os slides.
(() => {
  'use strict';
  const H = window.H;
  const hooks = new Map();
  H.on = (event, handler) => {
    if (!hooks.has(event)) hooks.set(event, new Set());
    hooks.get(event).add(handler);
    return () => hooks.get(event).delete(handler);
  };
  H.emit = (event, ...args) => {
    for (const handler of hooks.get(event) || []) {
      try { handler(...args); } catch (error) { console.error(event, error); }
    }
  };

  const fx = H.ls.get('wpfx', {});
  H.state = {
    screen: 'normal', slide: null, idle: null, wallpaper: H.WALLS[0],
    dim: fx.dim ?? 35, blur: fx.blur ?? 0,
    style: { ...H.DEFAULT_STYLE, ...H.ls.get('style', {}) }
  };
  const token = () => globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  let session = token();
  try {
    session = sessionStorage.getItem('kasper.output') || session;
    sessionStorage.setItem('kasper.output', session);
  } catch { /* A sessão continua na memória. */ }
  if (H.desktop) session = H.desktop.session;
  const target = location.protocol === 'file:' ? '*' : location.origin;
  const preview = H.$('#preview');
  const previewButton = H.$('#togglePreview');
  function showPreview(visible) {
    preview.hidden = !visible;
    previewButton.setAttribute('aria-expanded', String(visible));
    previewButton.textContent = visible ? 'Ocultar prévia' : 'Mostrar prévia';
    if (visible) H.renderStage(preview, H.state);
    else { for (const video of preview.querySelectorAll('video')) video.pause(); }
  }
  showPreview(H.ls.get('showPreview', true));
  previewButton.onclick = () => {
    showPreview(preview.hidden);
    if (!preview.hidden) for (const video of preview.querySelectorAll('video[src]')) video.play().catch(() => {});
    H.ls.set('showPreview', !preview.hidden);
  };
  let ready = false;
  let sentDeck;
  let nativeOutput = false, lastContact = 0;
  let waitingForState = true;
  H.projWin = null;
  H.live = null;

  function status(label, connected = false) {
    const pill = H.$('#projStatus');
    pill.classList.toggle('on', connected);
    pill.title = label;
    pill.querySelector('span').textContent = label;
    H.$('#btnProj .btn-label').textContent = connected ? 'Ver projeção' : 'Abrir projeção';
  }

  function sendFrame() {
    if (ready && (nativeOutput || (H.projWin && !H.projWin.closed))) {
      const deck = H.live;
      const changed = sentDeck !== deck?.slides;
      const cursor = deck ? { idx: deck.idx, end: deck.end } : null;
      const frame = { app: 'ad-kasper', session, type: 'state', state: H.state,
        ...(changed ? { deck } : {}), cursor };
      if (nativeOutput) H.desktop.send(frame); else H.projWin.postMessage(frame,target);
      sentDeck = deck?.slides;
    }
  }
  H.send = () => {
    if (!preview.hidden) H.renderStage(preview, H.state);
    sendFrame();
    const { screen, slide } = H.state;
    H.$('#nowLabel').textContent = screen === 'normal' ? slide?.label || 'Papel de parede' : screen === 'black' ? 'Tela preta' : 'Tela branca';
    H.$('#outputMode').textContent = screen !== 'normal' ? 'Coberta' : slide ? 'Slide ativo' : 'Em espera';
    for (const [id, mode] of [['cBlack','black'], ['cWhite','white']]) {
      H.$('#' + id).setAttribute('aria-pressed', String(screen === mode));
    }
  };

  H.project = (slide, live = null) => {
    waitingForState = false;
    H.live = live;
    Object.assign(H.state, { slide, screen: 'normal' });
    H.send();
    H.emit('slide', slide);
  };
  H.clear = () => {
    waitingForState = false;
    H.live = null;
    Object.assign(H.state, { slide: null, screen: 'normal' });
    H.send();
    H.emit('clear');
  };
  H.toggleScreen = (kind) => {
    waitingForState = false;
    H.state.screen = H.state.screen === kind ? 'normal' : kind;
    H.emit('cover');
    H.send();
  };
  H.step = (direction) => {
    const live = H.live;
    if (!live || live.uid === H.rail.meta().uid) return H.rail.step(direction);
    const index = direction > 0 ? live.end + 1 : live.idx - 1;
    if (live.slides[index]) H.project(live.slides[index], { ...live, idx: index, end: index });
  };

  function receive(m, source, native) {
    if (m?.app !== 'ad-kasper' || m.session !== session) return;
    if (native && H.projWin && !H.projWin.closed) return;
    if (native) lastContact = Date.now();
    if (m.type === 'hello') {
      H.projWin = source; nativeOutput = native;
      ready = true; sentDeck = undefined;
      if (waitingForState && m.frame) {
        Object.assign(H.state, { slide: m.frame.slide, screen: m.frame.screen });
        H.live = m.frame.deck || null;
        waitingForState = false;
      }
      status('Projeção conectada', true); H.send();
    } else if (m.type === 'key' && ready) H.remoteKey?.(m.key);
    else if (m.type === 'tick' && ready) H.emit('tick');
    else if (m.type === 'bye' && native) {
      nativeOutput = ready = false; status('Projeção fechada');
    } else if (m.type === 'probe' && !ready) {
      const reply = {app:'ad-kasper',session,type:'identify'};
      if (native) H.desktop.send(reply); else source.postMessage(reply,target);
    }
  }
  window.addEventListener('message', event => {
    if (!H.isProjectionOrigin(event.origin) || event.data?.app !== 'ad-kasper' || event.data.session !== session) return;
    if (!event.source || (event.source !== H.projWin && (H.projWin || event.source.opener !== window))) return;
    receive(event.data,event.source,false);
  });
  H.desktop?.receive(message => receive(message,null,true));
  setInterval(() => {
    if (H.projWin?.closed || (nativeOutput && Date.now() - lastContact > 15000)) {
      nativeOutput = false;
      ready = false;
      H.projWin = null;
      status('Projeção fechada');
    }
  }, 750);

  let blocked = false;
  H.openProjection = async (automatic = false) => {
    if (nativeOutput && ready) {
      if (!automatic) H.desktop.send({app:'ad-kasper',session,type:'focus'});
      return;
    }
    if (H.projWin && !H.projWin.closed) { if (!automatic) H.projWin.focus(); return; }
    const url = new URL('projetor.html', location.href);
    url.hash = session;
    const output = window.open(url.href, '_blank', 'popup,fullscreen=yes,width=1280,height=720');
    if (!output) {
      blocked = true;
      status('Aguardando interação');
      if (!automatic) H.toast('Permita pop-ups para este site e tente novamente.');
      return;
    }
    blocked = false;
    H.projWin = output;
    ready = false;
    status('Conectando…');
    try {
      if (!window.getScreenDetails) return;
      if (automatic) {
        const perm = await navigator.permissions.query({name:'window-management'});
        if (perm.state !== 'granted') return;
      }
      const detail = await window.getScreenDetails();
      const screen = detail.screens.find(s => s !== detail.currentScreen);
      if (screen && !output.closed) {
        output.moveTo(screen.availLeft, screen.availTop);
        output.resizeTo(screen.availWidth, screen.availHeight);
      }
    } catch { /* O operador pode deslocar a janela e usar F para tela cheia. */ }
  };
  H.startOutput = () => {
    if (H.desktop) return; // O iniciador abre diretamente a janela de saída.
    const reload = performance.getEntriesByType('navigation')[0]?.type === 'reload';
    if (reload) setTimeout(() => { if (!ready && !H.projWin) H.openProjection(true); }, 1800);
    else H.openProjection(true);
    function retry(event) {
      if (!blocked || !event.isTrusted || !navigator.userActivation?.isActive || event.target.closest?.('#btnProj')) return;
      blocked = false;
      H.openProjection(true);
    }
    document.addEventListener('click', retry, {capture:true});
    document.addEventListener('keydown', retry, {capture:true});
  };
})();
