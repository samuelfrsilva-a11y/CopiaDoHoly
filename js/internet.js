// Buscar louvores na internet pelo título, pelo artista ou por um trecho da letra.
// Letras.mus.br encontra a música por um verso; LRCLIB fornece as letras; Lyrics.ovh sugere gravações.
// O Karalyr foi removido: a rota /api/search devolve sempre lista vazia e /api/ não responde a navegadores.
(function () {
  const H = (window.H = window.H || {});
  const LRCLIB = 'https://lrclib.net/api/';
  const LYRICS_OVH = 'https://api.lyrics.ovh/';
  // Autocompletar público do Letras.mus.br (JSONP, liberado por CORS). Pesquisa título e letra e
  // devolve até 3 músicas por consulta com o trecho encontrado. Não fornece a letra completa.
  const LETRAS = 'https://solr.sscdn.co/letras/m1/';
  let lastQuery = '';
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

  // O LRCLIB aceita uma rajada de cerca de 10 consultas e depois ~1 por segundo; acima disso
  // responde HTTP 429 (Retry-After: 1). As consultas a ele esperam a vez num controle igual,
  // um pouco mais folgado: até 8 de uma vez e depois uma a cada 1,1 s.
  const LRCLIB_BURST = 8;
  const LRCLIB_REFILL_MS = 1100;
  let lrclibTokens = LRCLIB_BURST;
  let lrclibStamp = Date.now();
  let lrclibLine = Promise.resolve();
  function lrclibTurn(signal) {
    const turn = lrclibLine.then(async () => {
      for (;;) {
        if (signal && signal.aborted) throw Object.assign(new Error('busca cancelada'), { isAbort: true });
        const now = Date.now();
        lrclibTokens = Math.min(LRCLIB_BURST, lrclibTokens + (now - lrclibStamp) / LRCLIB_REFILL_MS);
        lrclibStamp = now;
        if (lrclibTokens >= 1) { lrclibTokens -= 1; return; }
        await pause((1 - lrclibTokens) * LRCLIB_REFILL_MS, signal);
      }
    });
    lrclibLine = turn.catch(() => {});
    return turn;
  }

  function pause(ms, signal) {
    return new Promise((resolve, reject) => {
      const stop = () => {
        clearTimeout(timer);
        reject(Object.assign(new Error('busca cancelada'), { isAbort: true }));
      };
      const timer = setTimeout(() => {
        if (signal) signal.removeEventListener('abort', stop);
        resolve();
      }, ms);
      if (signal) {
        if (signal.aborted) stop();
        else signal.addEventListener('abort', stop, { once: true });
      }
    });
  }

  function getJson(url, timeoutMs = 10000, externalSignal = null) {
    const lrclib = url.startsWith(LRCLIB);
    const attempt = async () => {
      if (lrclib) await lrclibTurn(externalSignal);
      return requestJson(url, timeoutMs, externalSignal);
    };
    return attempt().catch(async error => {
      if (error.retryAfter == null) throw error;
      // Limite atingido: espera o tempo pedido pelo servidor e tenta mais uma vez.
      if (lrclib) lrclibTokens = 0;
      await pause(error.retryAfter * 1000 + 250, externalSignal);
      return attempt();
    });
  }

  async function requestJson(url, timeoutMs, externalSignal) {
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
        const seconds = retry == null ? 1 : Number(retry);
        throw Object.assign(new Error(retry
          ? `limite da API atingido; tente novamente em ${retry}s`
          : 'limite da API atingido; tente novamente em instantes'),
        Number.isFinite(seconds) && seconds >= 0 && seconds <= 5 ? { retryAfter: seconds } : {});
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
      // O Letras.mus.br responde em JSONP: Callback({...}).
      const body = raw.trim().replace(/^[\w$.]+\s*\(([\s\S]*)\)\s*;?$/, '$1');
      try {
        return JSON.parse(body);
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

  // onFirst recebe o resultado da consulta direta, para o Letras não repetir o que já veio com letra.
  async function searchLrcCompatible(baseUrl, source, query, signal, onFirst) {
    const q = String(query || '').trim();
    if (!q) { if (onFirst) onFirst([]); return []; }

    async function lookup(term, field = 'q') {
      const data = await getJson(baseUrl + 'search?' + new URLSearchParams({[field]:term}), 14000, signal);
      if (data != null && !Array.isArray(data)) throw new Error('formato inesperado da fonte');
      return rankResults(mapLrcItems(data, source), q);
    }
    let direct = [];
    try { direct = await lookup(q); }
    finally { if (onFirst) onFirst(direct); }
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
    // O LRCLIB aceita ~1 consulta por segundo: só um par de variações, e só para textos curtos
    // como títulos. Versos longos ficam com o Letras.mus.br.
    if (words.length <= 4 && !signal.aborted) {
      const pair = await Promise.allSettled(variants.slice(0, 2).map(term => lookup(term)));
      for (const response of pair) if (response.status === 'fulfilled') batches.push(response.value);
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

  // ---------- Letras.mus.br: busca por trecho da letra ----------
  function letrasExcerpt(doc, highlighting) {
    const found = highlighting && highlighting[doc.id];
    const fragment = found && Array.isArray(found.letra) ? found.letra[0] : '';
    return String(fragment || '')
      .replace(/<\/?b>/gi, '')
      .replace(/\r/g, '')
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .join('\n');
  }

  async function letrasLookup(term, signal) {
    const data = await getJson(LETRAS + '?' + new URLSearchParams({ q: term, wt: 'json' }), 9000, signal);
    const docs = data && data.response && data.response.docs;
    if (!Array.isArray(docs)) throw new Error('formato inesperado da fonte');
    const out = [];
    for (const doc of docs) {
      // t = 2 é música; os outros tipos são artistas, álbuns e listas.
      if (!doc || String(doc.t) !== '2') continue;
      const title = String(doc.txt || '').trim();
      const artist = String(doc.art || '').trim();
      if (!title || !artist) continue;
      out.push({
        source: 'letras',
        id: doc.imu ?? doc.id ?? null,
        title,
        artist,
        album: '',
        excerpt: letrasExcerpt(doc, data.highlighting),
        lyrics: null,
        _score: 0,
        _pop: Number(doc.h) || 0,
      });
    }
    return out;
  }

  async function searchLetras(query, signal, onCandidates, lrclibDirect) {
    const q = String(query || '').replace(/["“”]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!q) return [];
    // Entre aspas o índice procura o verso exato; sem aspas também encontra pelo título.
    const terms = normalizeText(q).includes(' ') ? ['"' + q + '"', q] : [q];
    const settled = await Promise.allSettled(terms.map(term => letrasLookup(term, signal)));
    const lists = settled.filter(r => r.status === 'fulfilled').map(r => r.value);
    if (!lists.length) throw settled[0].reason;
    const items = mergeResults(lists);
    // Só busca a letra das músicas que correspondem de fato ao que foi digitado.
    const relevant = new Set(rankResults(items, q).map(identity));
    const candidates = items.filter(item => relevant.has(identity(item))).slice(0, 4);
    if (onCandidates) onCandidates(candidates);
    // Não repete no LRCLIB as gravações que a consulta direta dele já trouxe com letra.
    const known = new Set();
    if (lrclibDirect) {
      let timer;
      const direct = await Promise.race([lrclibDirect, new Promise(resolve => { timer = setTimeout(resolve, 5000, []); })]);
      clearTimeout(timer);
      for (const row of direct || []) if (row.lyrics) known.add(identity(row));
    }
    const missing = candidates.filter(item => !known.has(identity(item))).slice(0, 3);
    await Promise.all(missing.map(async item => {
      try {
        const match = await fetchLrcByTrack(LRCLIB, 'lrclib',
          cleanTrackTitle(item.title) || item.title, cleanArtistName(item.artist) || item.artist, signal);
        if (match && match.lyrics) { item.lyrics = match.lyrics; item._score = match._score; }
      } catch (error) {
        if (signal.aborted) throw error;
      }
    }));
    return candidates;
  }

  function mergeResults(lists) {
    const byKey = new Map();
    for (const list of lists) {
      for (const item of list || []) {
        const key = identity(item);
        if (!key) continue;
        const previous = byKey.get(key);
        if (!previous) { byKey.set(key, item); continue; }
        const better = (item._score || 0) > (previous._score || 0) || (!previous.lyrics && item.lyrics) ? item : previous;
        const other = better === item ? previous : item;
        // A mesma gravação vinda de outra fonte mantém o trecho e a popularidade informados pelo Letras.
        byKey.set(key, (other.excerpt && !better.excerpt) || (other._pop && !better._pop)
          ? { ...better, excerpt: better.excerpt || other.excerpt, _pop: better._pop || other._pop }
          : better);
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
    // Trecho da letra: a frase digitada precisa começar no início de uma palavra.
    const hasPhrase = text => queryText.length >= 5 && !!text && (' ' + text).includes(' ' + queryText);
    // Verso longo: maior sequência de palavras seguidas do texto digitado presente na letra.
    // O trecho do Letras pode terminar antes do fim do que foi digitado.
    const queryWords = queryText.split(' ');
    const longestRun = text => {
      if (!text || queryWords.length < 4) return 0;
      const padded = ' ' + text + ' ';
      for (let size = queryWords.length; size >= 3; size--) {
        for (let start = 0; start + size <= queryWords.length; start++) {
          if (padded.includes(' ' + queryWords.slice(start, start + size).join(' ') + ' ')) return size;
        }
      }
      return 0;
    };
    const ranked = [];
    for (const item of items) {
      const title = normalizeText(item.title), artist = normalizeText(item.artist);
      const tw = title.split(' '), aw = artist.split(' ');
      const titleHits = tokens.filter(t => tokenHits(tw,t)).length;
      const artistHits = tokens.filter(t => tokenHits(aw,t)).length;
      const covered = tokens.filter(t => tokenHits(tw,t) || tokenHits(aw,t)).length;
      const lyricText = item.lyrics ? normalizeText(item.lyrics) : '';
      const excerptText = item.excerpt ? normalizeText(item.excerpt) : '';
      const excerptWords = excerptText.split(' ');
      let score = 0;
      if (title === queryText) score = 150;
      else if (titleHits === tokens.length) score = title.includes(queryText) ? 135 : 125;
      else if (covered === tokens.length) score = artistHits === tokens.length ? 96 : 110;
      else if (hasPhrase(lyricText) || hasPhrase(excerptText)) score = 90;
      else if (Math.max(longestRun(lyricText), longestRun(excerptText)) >= queryWords.length * 0.75) score = 85;
      // Verso lembrado com pequenas diferenças: todas as palavras no trecho que o Letras encontrou.
      else if (tokens.length >= 2 && excerptText && tokens.every(t => tokenHits(excerptWords, t))) score = 80;
      else if (tokens.length >= 3 && covered >= Math.ceil(tokens.length * 0.75) && titleHits >= 2) score = 60;
      if (score) ranked.push({...item, _match:score});
    }
    return ranked.sort((a,b) => b._match - a._match || Number(!!b.lyrics) - Number(!!a.lyrics)
      || (b._pop || 0) - (a._pop || 0)
      || a.title.localeCompare(b.title,'pt-BR') || a.artist.localeCompare(b.artist,'pt-BR'));
  }

  // Linha da letra que contém o trecho pesquisado, exibida no cartão do resultado.
  function matchedLine(item, query) {
    const text = item.lyrics || item.excerpt || '';
    const target = normalizeText(query);
    const tokens = queryTokens(query);
    if (!text || !target) return '';
    let best = '', bestHits = 0;
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      const norm = normalizeText(line);
      if (!norm) continue;
      if ((' ' + norm).includes(' ' + target) ||
          (norm.includes(' ') && (' ' + target + ' ').includes(' ' + norm + ' '))) return line;
      const words = norm.split(' ');
      const hits = tokens.filter(t => words.some(w => w === t || (t.length >= 3 && w.startsWith(t)))).length;
      if (hits > bestHits) { best = line; bestHits = hits; }
    }
    return bestHits && bestHits >= Math.min(2, tokens.length) ? best : '';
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
    const requestSignal = requests.signal;
    try {
      const exact = [fetchLrcByTrack(LRCLIB, 'lrclib', title, artist, requestSignal).then(item => item?.lyrics)];
      if (result.source === 'lrclib' && result.id != null) {
        exact.push(getJson(LRCLIB + 'get/' + encodeURIComponent(result.id), 10000, requestSignal)
          .then(record => pickBestMatch(mapLrcItems([record], 'lrclib'), title, artist)?.lyrics));
      }
      if (result.artist) {
        const path = [result.artist, result.title].map(v => encodeURIComponent(v.replace(/\//g,' '))).join('/');
        // O endpoint de letras do Lyrics.ovh costuma responder 404 após ~5 s; não pode atrasar o erro.
        exact.push(getJson(LYRICS_OVH + 'v1/' + path, 6000, requestSignal)
          .then(record => cleanLyrics(record?.lyrics || '')));
      }
      let lyrics;
      try { lyrics = await firstText(exact); }
      catch {
        if (signal.aborted) throw new Error('Busca cancelada.');
        // Título separado do artista recupera grafias alternativas de duplas e grupos.
        lyrics = await firstText([searchLrcCompatible(LRCLIB, 'lrclib', title, requestSignal)
          .then(items => pickBestMatch(items, title, artist)?.lyrics)]);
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
      const color = item.source === 'lrclib' ? '#244061' : '#2b3a55';
      // Resultado encontrado pela letra: mostra o verso correspondente.
      const verse = item._match <= 90 ? matchedLine(item, lastQuery) : '';
      const status = verse ? '“' + verse + '”'
        : item.lyrics ? item.lyrics.split('\n').find(line => line.trim()) : 'Selecionar para carregar a letra';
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
    lastQuery = query;
    const seq = ++searchSeq;
    ++openSeq; selectedKey = null; missingItem = null; results = [];
    H.$('#iPreview').hidden = true;
    if (/^net:/.test(H.rail.meta().id || '')) H.rail.clear();
    const list = H.$('#iList'), lead = H.$('#iLead');
    if (!query) { list.replaceChildren(); lead.textContent = 'Digite o título, o artista ou um trecho da letra.'; return; }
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
    let lrclibFirst;
    const lrclibDirect = new Promise(resolve => { lrclibFirst = resolve; });
    const sources = [
      ['LRCLIB', () => searchLrcCompatible(LRCLIB,'lrclib',query,ctl.signal,lrclibFirst)],
      // Os candidatos do Letras aparecem logo; a letra completa chega em seguida pelo LRCLIB.
      ['Letras.mus.br', () => searchLetras(query, ctl.signal, candidates => { found.push(candidates); refresh(); }, lrclibDirect)],
      ['Lyrics.ovh', () => searchLyricsOvh(query,ctl.signal)]
    ];
    const found = [saved]; let pending = sources.length;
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
        list.textContent = pending ? '' : failures.length === sources.length ?
          'As fontes estão indisponíveis. Confira a conexão e tente novamente.' : 'Nenhuma correspondência. Tente outra palavra do título, o nome do artista ou outro trecho da letra.';
      }
      if (!pending && results.length && !failures.length) remember(searchCache,key,{items:results,label,time:Date.now()});
    };
    refresh();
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
