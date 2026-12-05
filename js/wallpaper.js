// Papel de parede (tela de espera, ex.: logo da igreja) e fundo dos textos.
(function () {
  const H = (window.H = window.H || {});
  let uploads = [];
  let idle = null;
  const urls = [];

  const persistFx = () => H.ls.set('wpfx', { dim: H.state.dim, blur: H.state.blur });

  // ---- Papel de parede (aparece em tela cheia com ESC) ----
  const showIdleName = () => {
    const el = H.$('#idleName');
    if (el) el.textContent = idle ? idle.name || 'Papel de parede' : 'Nenhum definido';
  };
  function pickIdle() {
    H.pickFile('image/*,video/*', (f) => applyIdle({
      id: 'idle-' + Date.now(), name: f.name, kind: f.type.startsWith('video') ? 'video' : 'image', blob: f,
      fit: (idle && idle.fit) || 'contain', color: (idle && idle.color) || '#000000',
    }));
  }
  async function applyIdle(w) {
    if (w) await H.idb.set('idle_current', w); else await H.idb.del('idle_current');
    idle = w;
    H.state.idle = w;
    showIdleName();
    H.send();
    render();
  }

  // ---- Fundo dos textos ----
  async function apply(w) {
    await H.idb.set('wp_current', w);
    H.state.wallpaper = w;
    H.send();
    render();
  }

  function mediaUrl(input) {
    try {
      const url = new URL(input);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }

  function thumb(w, extra = '') {
    const src = w.blob ? (urls[urls.length] = URL.createObjectURL(w.blob)) : w.value;
    let media;
    if (w.kind === 'css') media = `<div style="width:100%;height:100%;background:${w.value}"></div>`;
    else if (w.kind === 'image') media = `<img src="${H.esc(src)}" alt="">`;
    else media = `<video src="${H.esc(src)}#t=0.1" muted preload="metadata"></video>`;
    const on = H.state.wallpaper && H.state.wallpaper.id === w.id;
    return `<div class="thumb ${on ? 'on' : ''}" data-id="${H.esc(w.id)}">${media}<span>${H.esc(w.name || w.kind)}</span>${extra}</div>`;
  }

  function render() {
    urls.splice(0).forEach((u) => URL.revokeObjectURL(u));
    const root = H.$('#pane-parede');
    const fit = (idle && idle.fit) === 'cover' ? 'cover' : 'contain';
    const idleSrc = idle && (idle.blob ? (urls[urls.length] = URL.createObjectURL(idle.blob)) : idle.value);
    const idleMedia = !idle ? `<div class="empty">${H.ico('image')}<p>Nenhum papel de parede definido.<br>Sem ele, o ESC mostra só o fundo dos textos.</p></div>`
      : idle.kind === 'video' ? `<video src="${H.esc(idleSrc)}" muted loop autoplay playsinline style="object-fit:${fit}"></video>`
        : `<img src="${H.esc(idleSrc)}" alt="" style="object-fit:${fit}">`;

    root.innerHTML = `<div class="cards">
      <section class="card">
        <h3>Papel de parede (tela de espera)</h3>
        <p class="lead">Aparece em tela cheia quando você aperta <kbd>ESC</kbd> ao terminar um louvor ou mensagem, no lugar do texto. Use, por exemplo, a logo da igreja.</p>
        <div class="row-actions">
          <button id="iUp" class="primary">${H.ico('upload')}Escolher logo / imagem / vídeo…</button>
          <input id="iUrl" placeholder="…ou cole a URL de uma imagem/vídeo"><button id="iUrlGo">Usar URL</button>
          <button id="iRm" class="danger">${H.ico('trash')}Remover</button>
        </div>
        <div class="fx"><label>Ajuste</label><select id="iFit"><option value="contain">Ajustar (mostra a logo inteira)</option><option value="cover">Preencher a tela (corta as bordas)</option></select>
          <label>Cor de fundo</label><input type="color" id="iColor" value="${idle ? idle.color || '#000000' : '#000000'}"></div>
        <div class="idle-preview" style="background:${idle ? idle.color || '#000' : 'var(--bg)'}">${idleMedia}</div>
        <div class="row-actions"><button id="iTest">${H.ico('eye')}Mostrar agora (como o ESC)</button></div>
      </section>

      <section class="card">
        <h3>Fundo dos textos</h3>
        <p class="lead">Imagem ou gradiente que fica atrás das letras dos hinos e versículos.</p>
        <div class="gal">${H.WALLS.map((w) => thumb(w)).join('')}</div>
        <h3 style="margin-top:6px">Meus fundos</h3>
        <div class="row-actions"><button id="wUp">${H.ico('upload')}Enviar imagem ou vídeo…</button>
          <input id="wUrl" placeholder="…ou cole a URL de uma imagem/vídeo"><button id="wUrlGo">Usar URL</button></div>
        <div class="gal">${uploads.map((w) => thumb(w, `<button class="x" data-del="${H.esc(w.id)}" title="Remover">${H.ico('x')}</button>`)).join('') || '<small>Nenhum enviado ainda.</small>'}</div>
        <div class="fx"><label>Escurecer: <b id="dimV">${H.state.dim}%</b></label><input type="range" id="wDim" min="0" max="80" value="${H.state.dim}">
          <label>Desfoque: <b id="blurV">${H.state.blur}</b></label><input type="range" id="wBlur" min="0" max="20" value="${H.state.blur}"></div>
        <small>Vídeos tocam em loop e sem som. A escolha fica salva neste navegador.</small>
      </section></div>`;

    root.onclick = async (e) => {
      const del = e.target.closest('[data-del]');
      if (del) {
        e.stopPropagation();
        uploads = uploads.filter((w) => w.id !== del.dataset.del);
        await H.idb.set('wp_uploads', uploads);
        if (H.state.wallpaper.id === del.dataset.del) await apply(H.WALLS[0]); else render();
        return;
      }
      const t = e.target.closest('.thumb');
      if (t) { const w = [...H.WALLS, ...uploads].find((x) => x.id === t.dataset.id); if (w) apply(w); }
    };

    H.$('#iFit').value = fit;
    H.$('#iUp').onclick = pickIdle;
    H.$('#iUrlGo').onclick = () => {
      const u = mediaUrl(H.$('#iUrl').value);
      if (!/^https?:\/\//i.test(u)) { H.toast('Cole uma URL http(s) válida.'); return; }
      applyIdle({ id: 'idle-' + Date.now(), name: 'URL', kind: /\.(mp4|webm|ogv)(\?|#|$)/i.test(u) ? 'video' : 'image', value: u, fit: H.$('#iFit').value, color: H.$('#iColor').value });
    };
    H.$('#iRm').onclick = () => applyIdle(null);
    H.$('#iFit').onchange = () => idle && applyIdle({ ...idle, id: idle.id + 'f', fit: H.$('#iFit').value });
    H.$('#iColor').onchange = () => idle && applyIdle({ ...idle, id: idle.id + 'c', color: H.$('#iColor').value });
    H.$('#iTest').onclick = () => { H.clear(); H.toast('Papel de parede exibido'); };

    H.$('#wUp').onclick = () => {
      const i = document.createElement('input');
      i.type = 'file'; i.accept = 'image/*,video/*'; i.multiple = true;
      i.onchange = async () => {
        let last;
        [...i.files].forEach((f, n) => {
          last = { id: `up-${Date.now()}-${n}`, name: f.name, kind: f.type.startsWith('video') ? 'video' : 'image', blob: f };
          uploads.push(last);
        });
        if (!last) return;
        await H.idb.set('wp_uploads', uploads);
        apply(last);
      };
      i.click();
    };
    H.$('#wUrlGo').onclick = async () => {
      const u = mediaUrl(H.$('#wUrl').value);
      if (!/^https?:\/\//i.test(u)) { H.toast('Cole uma URL http(s) válida.'); return; }
      const w = { id: 'url-' + Date.now(), name: 'URL', kind: /\.(mp4|webm|ogv)(\?|#|$)/i.test(u) ? 'video' : 'image', value: u };
      uploads.push(w);
      await H.idb.set('wp_uploads', uploads);
      apply(w);
    };
    H.$('#wDim').oninput = (e) => { H.state.dim = +e.target.value; H.$('#dimV').textContent = e.target.value + '%'; persistFx(); H.send(); };
    H.$('#wBlur').oninput = (e) => { H.state.blur = +e.target.value; H.$('#blurV').textContent = e.target.value; persistFx(); H.send(); };
  }

  H.wallpaper = {
    async init() {
      uploads = (await H.idb.get('wp_uploads')) || [];
      const cur = await H.idb.get('wp_current');
      if (cur) H.state.wallpaper = cur;
      idle = (await H.idb.get('idle_current')) || null;
      H.state.idle = idle;
      showIdleName();
      H.$('#idlePick').onclick = pickIdle;
      H.$('#idleGo').onclick = () => { H.clear(); H.toast('Papel de parede exibido'); };
      render();
      H.send();
    },
  };
})();
