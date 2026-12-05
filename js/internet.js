// Buscar louvores na internet: LRCLIB + Karalyr, com fallback para Lyrics.ovh.
(function () {
  const H = (window.H = window.H || {});
  const LRCLIB = 'https://lrclib.net/api/';
  const KARALYR = 'https://www.karalyr.com/api/';
  const LYRICS_OVH = 'https://api.lyrics.ovh/';
  const artistKey = artist => normalizeText(String(artist || '').replace(/&/g, ' e '));
  const identity = item => JSON.stringify([artistKey(item.artist), normalizeText(item.title)]);
  let selectedKey = null;
  let missingItem = null;
  const SEARCH_STOP_WORDS = new Set([
    'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em',
    'no', 'na', 'nos', 'nas', 'um', 'uma', 'uns', 'umas', 'ao', 'aos',
    'por', 'para', 'pra', 'pro', 'com', 'que'
  ]);

  let results = [];
  let searchSeq = 0;
  let openSeq = 0;
  let activeSearchCtl = null;
  let activeOpenCtl = null;

  const searchCache = new Map();
  const lyricsCache = new Map();

  function remember(cache, key, value, limit = 80) {
    cache.delete(key);
    cache.set(key, value);
    if (cache.size > limit) cache.delete(cache.keys().next().value);
  }

  function stripAccents(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function normalizeText(str) {
    return H.norm(stripAccents(str))
      .replace(/[’'`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cleanTrackTitle(title) {
    return String(title || '')
      .replace(/\s*[\[(][^\])]*(?:ao vivo|live|ac[uú]stico|acoustic|remaster(?:ed)?|vers[aã]o|version|playback|feat\.?|ft\.?|part\.?)[^\])]*[\])]/gi, ' ')
      .replace(/\s*[-–—]\s*(?:ao vivo|live|ac[uú]stico|acoustic|playback|remaster(?:ed)?|single).*$/gi, '')
      .replace(/\s+(?:feat\.?|ft\.?|part\.?)\s+.+$/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function cleanArtistName(artist) {
    return String(artist || '')
      .replace(/\s+(?:feat\.?|ft\.?|part\.?)\s*.+$/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  async function getJson(url, timeoutMs = 10000, externalSignal = null) {
    const ctl = new AbortController();
    const onExternalAbort = () => ctl.abort();

    if (externalSignal) {
      if (externalSignal.aborted) {
        const err = new Error('busca cancelada');
        err.isAbort = true;
        throw err;
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: ctl.signal,
        headers: { Accept: 'application/json' },
      });

      if (response.status === 404) return null;
      if (response.status === 429) {
        const retry = response.headers.get('Retry-After');
        throw new Error(retry
          ? `limite da API atingido; tente novamente em ${retry}s`
          : 'limite da API atingido; tente novamente em instantes');
      }
      if ([502, 503, 504].includes(response.status)) {
        throw Object.assign(new Error('serviço temporariamente indisponível'), {retryable:true});
      }
      if (!response.ok) {
        let detail = '';
        try {
          const body = await response.json();
          detail = body.message || body.error || '';
        } catch (_) { /* algumas respostas de erro não são JSON */ }
        throw new Error(detail ? `erro ${response.status}: ${detail}` : `erro HTTP ${response.status}`);
      }

      const raw = await response.text();
      if (!raw || !raw.trim()) return null;
      try {
        return JSON.parse(raw);
      } catch (_) {
        throw new Error('resposta inválida do servidor');
      }
    } catch (e) {
      if (externalSignal && externalSignal.aborted) {
        const err = new Error('busca cancelada');
        err.isAbort = true;
        throw err;
      }
      if (e.name === 'AbortError') throw Object.assign(new Error('tempo esgotado'), {retryable:true});
      if (e.message === 'Failed to fetch' || e.name === 'TypeError') {
        throw Object.assign(new Error('falha de conexão ou bloqueio de rede'), {retryable:true});
      }
      throw e;
    } finally {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  function stripLrc(synced) {
    return String(synced || '')
      .replace(/^\[(?:ar|ti|al|au|by|re|ve|length|offset):[^\]]*\]\s*$/gim, '')
      .replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, '')
      .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '');
  }

  function cleanLyrics(raw) {
    return String(raw || '')
      .replace(/\r/g, '')
      .replace(/^Paroles de la chanson[^\n]*\n+/i, '')
      .split('\n')
      .map((line) => line.trimEnd())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractLyrics(item) {
    if (!item || item.instrumental) return '';
    if (item.plainLyrics && item.plainLyrics.trim()) return cleanLyrics(item.plainLyrics);
    if (item.syncedLyrics && item.syncedLyrics.trim()) return cleanLyrics(stripLrc(item.syncedLyrics));
    return '';
  }

  function mapLrcItems(data, source) {
    if (!Array.isArray(data)) return [];
    const out = [];
    for (const item of data) {
      if (!item || item.instrumental) continue;
      const title = String(item.trackName || item.name || '').trim();
      const artist = String(item.artistName || '').trim();
      if (!title) continue;
      const lyrics = extractLyrics(item);
      out.push({
        source,
        id: item.id ?? null,
        title,
        artist,
        album: String(item.albumName || '').trim(),
        lyrics: lyrics || null,
        _score: (item.plainLyrics ? 100000 : 0) + (lyrics ? lyrics.length : 0),
      });
    }
    return out;
  }

  async function searchLrcCompatible(baseUrl, source, query, signal) {
    const q = String(query || '').trim();
    if (!q) return [];

    async function lookup(term, field = 'q') {
      const data = await getJson(baseUrl + 'search?' + new URLSearchParams({[field]:term}), 14000, signal);
      if (data != null && !Array.isArray(data)) throw new Error('formato inesperado da fonte');
      return rankResults(mapLrcItems(data, source), q);
    }
    const direct = await lookup(q);
    if (direct.some(item => item.lyrics)) return direct;
    // Fontes podem exigir a ordem exata ou não combinar título e intérprete.
    const titleQuery = q.replace(/^(?:hino|louvor|letra)\s+(?:(?:de|do|da)\s+)?/i, '');
    const words = queryTokens(titleQuery);
    const phrases = [words.join(' '), words.slice(0,-1).join(' '), words.slice(1).join(' '),
      ...words.slice().sort((a,b) => b.length - a.length)];
    const variants = [...new Set(phrases)].filter(term => term.length >= 3 && term !== normalizeText(q));
    const batches = [direct];
    if (words.length && !signal.aborted) {
      const byTitle = await lookup(titleQuery, 'track_name').catch(() => []);
      if (byTitle.some(item => item.lyrics)) return mergeResults([direct, byTitle]);
      batches.push(byTitle);
    }
    for (let i = 0; i < variants.length && i < 4; i += 2) {
      if (signal.aborted) break;
      const pair = await Promise.allSettled(variants.slice(i,i+2).map(term => lookup(term)));
      for (const response of pair) if (response.status === 'fulfilled') batches.push(response.value);
      if (batches.some(rows => rows.some(item => item.lyrics))) break;
    }
    return mergeResults(batches);
  }

  async function searchLyricsOvh(q, signal) {
    const data = await getJson(LYRICS_OVH + 'suggest/' + encodeURIComponent(q), 10000, signal);
    const out = [];
    for (const item of (data && data.data) || []) {
      const title = String(item.title || '').trim();
      const artist = String(item.artist && item.artist.name ? item.artist.name : '').trim();
      if (!title) continue;
      out.push({
        source: 'ovh',
        id: item.id ?? null,
        title,
        artist,
        album: String(item.album && item.album.title ? item.album.title : '').trim(),
        lyrics: null,
        _score: 0,
      });
    }
    return out;
  }

  function mergeResults(lists) {
    const byKey = new Map();
    for (const list of lists) {
      for (const item of list || []) {
        const key = identity(item);
        if (!key) continue;
        const previous = byKey.get(key);
        if (!previous || (item._score || 0) > (previous._score || 0) || (!previous.lyrics && item.lyrics)) {
          byKey.set(key, item);
        }
      }
    }
    return Array.from(byKey.values());
  }

  function queryTokens(value) {
    return [...new Set(normalizeText(value)
      .split(' ')
      .filter((word) => word.length > 1 && !SEARCH_STOP_WORDS.has(word)))];
  }

  function rankResults(items, query) {
    const queryText = normalizeText(query);
    const keywords = queryTokens(query.replace(/^(?:hino|louvor|letra)\s+(?:(?:de|do|da)\s+)?/i, ''));
    const tokens = keywords.length ? keywords : queryText.split(' ').filter(Boolean);
    if (!tokens.length) return [];
    const tokenHits = (words, term) => words.some(w => w === term || (term.length >= 3 && w.startsWith(term)));
    const ranked = [];
    for (const item of items) {
      const title = normalizeText(item.title), artist = normalizeText(item.artist);
      const tw = title.split(' '), aw = artist.split(' ');
      const titleHits = tokens.filter(t => tokenHits(tw,t)).length;
      const artistHits = tokens.filter(t => tokenHits(aw,t)).length;
      const covered = tokens.filter(t => tokenHits(tw,t) || tokenHits(aw,t)).length;
      const lyricText = item.lyrics ? normalizeText(item.lyrics) : '';
      let score = 0;
      if (title === queryText) score = 150;
      else if (titleHits === tokens.length) score = title.includes(queryText) ? 135 : 125;
      else if (covered === tokens.length) score = artistHits === tokens.length ? 96 : 110;
      else if (queryText.length >= 5 && lyricText.includes(queryText)) score = 90;
      else if (tokens.length >= 3 && covered >= Math.ceil(tokens.length * 0.75) && titleHits >= 2) score = 60;
      if (score) ranked.push({...item, _match:score});
    }
    return ranked.sort((a,b) => b._match - a._match || Number(!!b.lyrics) - Number(!!a.lyrics)
      || a.title.localeCompare(b.title,'pt-BR') || a.artist.localeCompare(b.artist,'pt-BR'));
  }

  function pickBestMatch(items, targetTitle, targetArtist) {
    if (!items || !items.length) return null;
    const targetT = normalizeText(cleanTrackTitle(targetTitle));
    const targetA = artistKey(cleanArtistName(targetArtist));

    for (const item of items) {
      if (!item || !item.lyrics) continue;
      const title = normalizeText(cleanTrackTitle(item.title));
      const artist = artistKey(cleanArtistName(item.artist));

      // Para carregar uma letra, a identidade precisa ser precisa. Não aceitamos
      // apenas 60–75% de semelhança: isso pode devolver outro hino do mesmo cantor.
      if (!targetT || title !== targetT) continue;
      if (targetA && artist !== targetA) continue;
      return item;
    }
    return null;
  }

  async function fetchLrcByTrack(baseUrl, source, title, artist, signal) {
    const params = new URLSearchParams({ track_name: title });
    if (artist) params.set('artist_name', artist);
    const data = await getJson(`${baseUrl}search?${params.toString()}`, 9000, signal);
    const matches = mapLrcItems(data, source);
    return pickBestMatch(matches, title, artist);
  }

  async function fetchFallbackLyrics(result, signal) {
    const key = identity(result);
    if (lyricsCache.has(key)) return lyricsCache.get(key);
    const title = cleanTrackTitle(result.title) || result.title;
    const artist = cleanArtistName(result.artist) || result.artist;

    // Uma fonte lenta não segura a letra já confirmada por outra.
    const requests = new AbortController();
    const cancel = () => requests.abort();
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, {once:true});
    const firstText = jobs => Promise.any(jobs.map(async job => {
      const lyrics = await job;
      if (!lyrics) throw new Error('Sem letra correspondente.');
      return lyrics;
    }));
    const services = [[LRCLIB, 'lrclib'], [KARALYR, 'karalyr']];
    const requestSignal = requests.signal;
    try {
      const exact = services.map(async ([base, source]) =>
        (await fetchLrcByTrack(base, source, title, artist, requestSignal))?.lyrics);
      if (['lrclib','karalyr'].includes(result.source) && result.id != null) {
        const base = result.source === 'lrclib' ? LRCLIB : KARALYR;
        exact.push(getJson(base + 'get/' + encodeURIComponent(result.id), 10000, requestSignal)
          .then(record => pickBestMatch(mapLrcItems([record], result.source), title, artist)?.lyrics));
      }
      if (result.artist) {
        const path = [result.artist, result.title].map(v => encodeURIComponent(v.replace(/\//g,' '))).join('/');
        exact.push(getJson(LYRICS_OVH + 'v1/' + path, 10000, requestSignal)
          .then(record => cleanLyrics(record?.lyrics || '')));
      }
      let lyrics;
      try { lyrics = await firstText(exact); }
      catch {
        if (signal.aborted) throw new Error('Busca cancelada.');
        // Título separado do artista recupera grafias alternativas de duplas e grupos.
        lyrics = await firstText(services.map(async ([base, source]) => {
          const items = await searchLrcCompatible(base, source, title, requestSignal);
          return pickBestMatch(items, title, artist)?.lyrics;
        }));
      }
      remember(lyricsCache, key, lyrics);
      return lyrics;
    } catch {
      throw Object.assign(new Error('Nenhuma fonte forneceu a letra desta gravação. Escolha outra versão na lista.'), {isAbort:signal.aborted});
    } finally {
      cancel();
      signal.removeEventListener('abort', cancel);
    }
  }

  function renderResults(items, sourceLabel) {
    const list = H.$('#iList');
    const lead = H.$('#iLead');
    if (!list) return;
    if (lead && sourceLabel) lead.textContent = sourceLabel;

    if (!items.length) {
      list.innerHTML = `<div class="empty">${H.ico('search')}<p>Nenhum resultado confiável encontrado. Tente pesquisar pelo título e pelo cantor.</p></div>`;
      return;
    }

    const expanded = !!list.querySelector('details[open]');
    const ready = [], unchecked = [];
    items.forEach((item, index) => {
      const sub = [item.artist, item.album].filter(Boolean).join(' · ');
      const color = item.source === 'lrclib'
        ? '#244061'
        : item.source === 'karalyr'
          ? '#24524a'
          : '#2b3a55';
      const status = item.lyrics ? item.lyrics.split('\n').find(line => line.trim()) : 'Selecionar para carregar a letra';
      const card = `<button type="button" class="tile ${identity(item) === selectedKey ? 'sel' : ''}" data-i="${index}" style="--tc:${color}">
        <strong>${H.esc(item.title)}</strong>
        <small>${H.esc(sub || 'Artista desconhecido')}</small>
        <small>${H.esc(status)}</small>
      </button>`;
      (item.lyrics ? ready : unchecked).push(card);
    });
    list.innerHTML = ready.join('') + (unchecked.length ?
      `<details ${expanded ? 'open' : ''}><summary>Consultar gravações sem letra confirmada (${unchecked.length})</summary><div class="unverified-list">${unchecked.join('')}</div></details>` : '');
    if (lead) lead.textContent = ready.length + ' com letra disponível · ' + sourceLabel;
    if (missingItem) alternatives(missingItem);
  }

  async function search() {
    const query = H.$('#iQuery').value.trim();
    activeSearchCtl?.abort(); activeOpenCtl?.abort();
    const seq = ++searchSeq;
    ++openSeq; selectedKey = null; missingItem = null; results = [];
    H.$('#iPreview').hidden = true;
    if (/^net:/.test(H.rail.meta().id || '')) H.rail.clear();
    const list = H.$('#iList'), lead = H.$('#iLead');
    if (!query) { list.replaceChildren(); lead.textContent = 'Digite o título, artista ou palavras-chave.'; return; }
    list.replaceChildren();
    const key = normalizeText(query);
    const cached = searchCache.get(key);
    if (cached && Date.now() - cached.time < 300000) {
      results = cached.items; renderResults(results,cached.label); return;
    }
    const ctl = new AbortController(); activeSearchCtl = ctl;
    const saved = H.songs.all().filter(s => s.source === 'internet').map(s => ({
      title:s.title, artist:s.author || '', lyrics:s.lyrics, source:'local', _score:0
    }));
    const found = [saved]; let pending = 3;
    const failures = [];
    const refresh = () => {
      if (seq !== searchSeq || ctl.signal.aborted) return;
      results = rankResults(mergeResults(found).map(item => item.lyrics ? item :
        {...item, lyrics:lyricsCache.get(identity(item)) || null}),query);
      const selected = selectedKey && results.find(item => identity(item) === selectedKey);
      if (selected?.lyrics && H.$('#iPreview [data-send]').disabled && H.$('#pane-internet').classList.contains('active')) {
        ++openSeq; activeOpenCtl?.abort(); activeOpenCtl = null;
        showInRail(selected, selected.lyrics);
      }
      const count = results.length + (results.length === 1 ? ' resultado' : ' resultados');
      const label = pending ? count + ' · consultando fontes…' :
        count + (failures.length ? ' · indisponível: ' + failures.join(', ') : '');
      if (results.length) renderResults(results,label);
      else {
        lead.textContent = pending ? 'Buscando por “' + query + '”…' : label;
        list.textContent = pending ? '' : failures.length === 3 ?
          'As fontes estão indisponíveis. Confira a conexão e tente novamente.' : 'Nenhuma correspondência. Tente outra palavra do título ou o nome do artista.';
      }
      if (!pending && results.length && !failures.length) remember(searchCache,key,{items:results,label,time:Date.now()});
    };
    refresh();
    const sources = [
      ['LRCLIB', () => searchLrcCompatible(LRCLIB,'lrclib',query,ctl.signal)],
      ['Karalyr', () => searchLrcCompatible(KARALYR,'karalyr',query,ctl.signal)],
      ['Lyrics.ovh', () => searchLyricsOvh(query,ctl.signal)]
    ];
    await Promise.all(sources.map(async ([name,lookup]) => {
      try {
        try { found.push(await lookup()); }
        catch (error) {
          if (!error.retryable || ctl.signal.aborted || !navigator.onLine || results.some(item => item.lyrics)) throw error;
          found.push(await lookup());
        }
      } catch (error) { if (!ctl.signal.aborted) failures.push(name); }
      finally { pending--; refresh(); }
    }));
    if (seq === searchSeq) activeSearchCtl = null;
  }

  function alternatives(item) {
    const root = H.$('#iAlternatives');
    root.replaceChildren();
    const title = normalizeText(cleanTrackTitle(item.title));
    const matches = results.filter(row => row.lyrics && normalizeText(cleanTrackTitle(row.title)) === title);
    if (matches.length) {
      const label = document.createElement('p');
      label.textContent = 'Outras gravações com letra para conferir';
      root.append(label);
    }
    for (const row of matches) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = row.artist + ' · ' + row.title;
      button.onclick = () => openResult(results.indexOf(row));
      root.append(button);
    }
  }

  function preview(item, lyrics, message = '') {
    const root = H.$('#iPreview');
    missingItem = null; H.$('#iAlternatives').replaceChildren();
    root.hidden = false;
    root.querySelector('h3').textContent = item.title;
    root.querySelector('small').textContent = item.artist || 'Artista desconhecido';
    root.querySelector('pre').textContent = lyrics || message;
    root.querySelector('[data-send]').disabled = !lyrics;
  }
  function showInRail(item, lyrics) {
    preview(item,lyrics);
    const song = {
      source:'internet',
      title: item.title,
      author: item.artist,
      category: 'Louvor',
      key: '',
      lyrics,
    };
    let saved = H.songs.all().some(entry => entry.source === 'internet' &&
      identity({artist:entry.author, title:entry.title}) === identity(item));
    H.rail.show({
      title: item.title,
      sub: item.artist || 'Internet',
      kind: 'song',
      id: `net:${item.artist}|${item.title}`,
      slides: H.buildSlides(
        H.songStanzas(song),
        `${item.title}${item.artist ? ' – ' + item.artist : ''}`,
        H.state.style.repeatChorus
      ),
      actions: `<button type="button" data-a="save">${H.ico('save')}Salvar na biblioteca</button>`,
      onAction: (action) => {
        if (action !== 'save') return;
        if (saved) {
          H.toast('Este louvor já foi salvo em Louvores.');
          return;
        }
        try { H.songs.add(song); } catch (error) { H.toast(error.message); return; }
        saved = true;
        H.toast('Salvo em Louvores.');
      },
    });
  }

  async function openResult(index) {
    const item = results[index];
    if (!item) return;
    selectedKey = identity(item);
    if (activeOpenCtl) activeOpenCtl.abort();
    const controller = new AbortController();
    activeOpenCtl = controller;
    const signal = controller.signal;
    const seq = ++openSeq;

    H.$$('#iList .tile').forEach(tile => tile.classList.toggle('sel', Number(tile.dataset.i) === index));

    if (item.lyrics) {
      showInRail(item, item.lyrics);
      activeOpenCtl = null;
      return;
    }

    preview(item,null,'Carregando letra…');
    H.rail.show({ title: item.title, sub: 'Carregando e conferindo a letra…', slides: [] });
    try {
      const lyrics = await fetchFallbackLyrics(item, signal);
      if (seq !== openSeq || signal.aborted) return;
      const current = results.find(row => identity(row) === selectedKey);
      if (current) current.lyrics = lyrics;
      item.lyrics = lyrics;
      renderResults(results, results.length + ' resultados');
      remember(lyricsCache, identity(item), lyrics);
      showInRail(item, lyrics);
    } catch (e) {
      if (seq !== openSeq || e.isAbort) return;
      preview(item,null,'A fonte não forneceu a letra desta gravação.');
      missingItem = item; alternatives(item);
      H.rail.show({
        title: item.title,
        sub: 'Não foi possível carregar uma letra correspondente: ' + e.message,
        slides: [],
      });
    } finally {
      if (seq === openSeq) activeOpenCtl = null;
    }
  }

  H.internet = {
    init() {
      H.on('tab', name => {
        if (name !== 'internet') {
          openSeq++;
          activeOpenCtl?.abort();
        }
      });
      const button = H.$('#iGo');
      const input = H.$('#iQuery');
      const list = H.$('#iList');
      H.$('#iPreview [data-send]').onclick = () => {
        const item = results.find(r => identity(r) === selectedKey);
        const lyrics = item?.lyrics || lyricsCache.get(selectedKey);
        if (item && lyrics) { showInRail(item,lyrics); H.rail.go(0); }
      };
      if (button) button.onclick = search;
      if (input) input.onkeydown = (e) => { if (e.key === 'Enter') search(); };
      if (list) list.onclick = (e) => {
        const row = e.target.closest('[data-i]');
        if (row) openResult(+row.dataset.i);
      };
    },
  };
})();
