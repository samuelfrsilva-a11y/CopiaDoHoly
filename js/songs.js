// Louvores do usuário: criar, editar, duplicar, excluir, exportar/importar.
(function () {
  const H = (window.H = window.H || {});
  let lib;
  const CATS = ['Louvor', 'Harpa', 'Hino', 'Outro'];
  const CAT_COLOR = { Louvor: '#2e4a9e', Harpa: '#1a7f4b', Hino: '#7d3c98', Outro: '#475569' };
  const save = (l) => H.ls.set('songs', l);
  const uid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const all = () => {
    const songs = H.ls.get('songs', [], true);
    if (!Array.isArray(songs) || songs.some(s => !s || typeof s.title !== 'string')) {
      H.catalog.invalid('Não foi possível ler os louvores salvos. O acervo original foi preservado.');
    }
    const used = new Set();
    let repaired = false;
    songs.forEach((song) => {
      if (!song.id || used.has(String(song.id))) {
        song.id = uid();
        repaired = true;
      }
      used.add(String(song.id));
    });
    if (repaired) save(songs);
    return songs;
  };

  H.songs = {
    all,
    add(s) {
      const l = all();
      // Sempre cria um ID novo, mesmo que o objeto recebido contenha id antigo/undefined.
      const n = { ...H.catalog.song(s), id: uid() };
      l.push(n);
      save(l);
      lib && lib.refresh();
      return n;
    },
    update(s) {
      save(all().map((x) => (x.id === s.id ? s : x)));
      lib && lib.refresh();
    },
    remove(id) {
      save(all().filter((x) => x.id !== id));
      lib && lib.refresh();
    },
    slides(s) {
      const slides = H.buildSlides(H.songStanzas(s), s.title + (s.author ? ' – ' + s.author : ''), H.state.style.repeatChorus);
      if (Array.isArray(s.durs) && s.durs.length === slides.length) slides.forEach((slide, i) => { slide.dur = s.durs[i]; });
      return slides;
    },
    get lib() { return lib; },
  };

  function edit(song) {
    const s = song || { title: '', author: '', category: 'Louvor', key: '', lyrics: '' };
    H.modal.open(`<h3>${song ? 'Editar louvor' : 'Novo louvor'}</h3>
      <div class="form">
        <label>Título<input id="sT"></label>
        <label>Artista / autor<input id="sA"></label>
        <label>Categoria<select id="sC">${CATS.map((c) => `<option>${c}</option>`).join('')}</select></label>
        <label>Tom (opcional)<input id="sK" placeholder="Ex.: G"></label>
      </div>
      <div class="ed">
        <label>Letra <small>Separe as estrofes com uma linha em branco. Comece uma estrofe com [CORO] para marcar o refrão.</small><textarea id="sL"></textarea></label>
        <div><small>Pré-visualização dos slides</small><div class="list" id="sPrev"></div></div>
      </div>
      <div class="actions"><button id="sCancel">Cancelar</button><button id="sSave" class="primary">${H.ico('save')}Salvar</button></div>`);
    H.$('#sT').value = s.title;
    H.$('#sA').value = s.author || '';
    H.$('#sC').value = s.category || 'Louvor';
    H.$('#sK').value = s.key || '';
    H.$('#sL').value = s.lyrics || '';
    const prev = () => {
      const sl = H.buildSlides(H.songStanzas({...s, lyrics: H.$('#sL').value}), '', false);
      H.$('#sPrev').innerHTML = sl.map((x) => `<div class="row"><small>${H.esc(x.label)}</small><div style="white-space:pre-line">${H.esc(x.blocks[0].text)}</div></div>`).join('') || '<div class="empty"><p>Digite a letra…</p></div>';
    };
    H.$('#sL').oninput = prev;
    prev();
    H.$('#sCancel').onclick = H.modal.close;
    H.$('#sSave').onclick = () => {
      const t = H.$('#sT').value.trim();
      if (!t) { H.toast('Informe o título.'); return; }
      const n = {
        ...s,
        title: t,
        author: H.$('#sA').value.trim(),
        category: H.$('#sC').value,
        key: H.$('#sK').value.trim(),
        lyrics: H.$('#sL').value,
      };
      if (n.lyrics !== s.lyrics) delete n.durs; // os tempos valiam para a letra anterior
      try {
        H.catalog.song(n);
        if (song) H.songs.update(n);
        else n.id = H.songs.add(n).id;
      } catch (error) { H.toast(error.message); return; }
      H.modal.close();
      lib.refresh();
      lib.select(n.id);
      H.toast('Louvor salvo.');
    };
    H.$('#sT').focus();
  }

  H.songs.init = function () {
    lib = H.library(H.$('#pane-louvores'), {
      placeholder: 'Buscar louvor por título, autor ou letra',
      min: 230, kind: 'song', idPrefix: 'song',
      empty: 'Nenhum louvor ainda.<br>Clique em <b>Novo louvor</b> para criar, ou importe pela aba Internet.',
      items: () => all().map((s) => ({
        key: s.id,
        label: s.title,
        sub: [s.category, s.author, s.key && 'Tom ' + s.key].filter(Boolean).join(' · '),
        search: `${s.title} ${s.author}`,
        text: s.lyrics || '',
        color: CAT_COLOR[s.category] || CAT_COLOR.Outro,
        data: s,
      })),
      tile: (i) => `<strong>${H.esc(i.label)}</strong><small>${H.esc(i.sub)}</small>`,
      toSlides: (s) => H.songs.slides(s),
      actions: () => `<button data-a="edit">${H.ico('edit')}Editar</button><button data-a="dup">${H.ico('copy')}Duplicar</button><button data-a="del" class="danger">${H.ico('trash')}Excluir</button>`,
      onAction: (a, it) => {
        if (!it) return;
        if (a === 'edit') edit(it.data);
        else if (a === 'dup') {
          const c = H.songs.add({ ...it.data, title: it.data.title + ' (cópia)' });
          lib.select(c.id);
        } else if (a === 'del' && confirm(`Excluir "${it.data.title}"?`)) {
          H.songs.remove(it.data.id);
          lib.clearSel();
        }
      },
      tools: (t) => {
        t.innerHTML = `<button class="primary" data-t="new">${H.ico('plus')}Novo louvor</button><button data-t="exp">${H.ico('download')}Exportar</button><button data-t="imp">${H.ico('upload')}Importar</button>`;
        t.onclick = (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.t === 'new') edit(null);
          else if (b.dataset.t === 'exp') H.download('louvores.json', JSON.stringify(all(), null, 2));
          else if (b.dataset.t === 'imp') H.pickFile('.json,application/json', async (f) => {
            try {
              const j = JSON.parse(await f.text());
              if (!Array.isArray(j)) throw new Error('formato inválido');
              const current = all();
              const identity = s => JSON.stringify([H.norm(s.title.trim()), H.norm(s.author || ''), s.lyrics]);
              const known = new Set(current.map(identity));
              const additions = j.map(H.catalog.song).filter(song => {
                const key = identity(song);
                if (known.has(key)) return false;
                known.add(key); return true;
              }).map(song => ({...song, id: uid()}));
              save([...current, ...additions]);
              lib.refresh();
              H.toast(additions.length + ' louvor(es) importado(s).');
            } catch (err) {
              H.toast('Falha ao importar: ' + err.message);
            }
          });
        };
      },
    });
  };
  H.songs.edit = edit;
})();
