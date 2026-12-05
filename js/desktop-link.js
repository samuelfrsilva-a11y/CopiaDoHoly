// O iniciador fornece o mesmo identificador aleatório às duas janelas locais.
(() => {
  if (!['127.0.0.1','localhost'].includes(location.hostname)) return;
  const session = new URLSearchParams(location.hash.slice(1)).get('desk');
  if (!/^[a-f0-9]{32}$/.test(session || '') || typeof BroadcastChannel !== 'function') return;
  const channel = new BroadcastChannel('kasper.desktop.' + session);
  window.H.desktop = {
    session,
    send(message) { channel.postMessage(message); },
    receive(listener) { channel.onmessage = event => listener(event.data); }
  };
})();
