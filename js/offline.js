(() => {
  const label = document.getElementById('offlineStatus');
  if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) {
    label.textContent = 'Offline via HTTPS ou localhost';
    return;
  }
  const report = () => { label.textContent = navigator.onLine ? 'Aplicativo disponível offline' : 'Operando offline'; };
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    const watch = worker => {
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'redundant' && !reg.active) label.textContent = 'Offline indisponível. Reabra com internet.';
        if (worker.state === 'installed' && navigator.serviceWorker.controller) label.textContent = 'Atualização pronta · reabra após o culto';
      });
    };
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    return navigator.serviceWorker.ready;
  }).then(() => {
    report();
    addEventListener('online', report);
    addEventListener('offline', report);
  }).catch(() => { label.textContent = 'Aplicativo offline indisponível'; });
})();
