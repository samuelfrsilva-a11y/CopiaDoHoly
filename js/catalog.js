// Validadores compartilhados pelos importadores e pelo armazenamento legado.
(() => {
  const H = window.H;
  function invalid(message) {
    const error = new Error(message);
    error.name = 'ValidationError';
    throw error;
  }
  function text(value, field) {
    if (typeof value !== 'string' || !value.trim()) invalid('Campo inválido: ' + field);
    return value.trim();
  }
  function song(value) {
    const lyrics = text(value?.lyrics, 'letra');
    if (!H.parseLyrics(lyrics).length) invalid('Informe ao menos uma estrofe.');
    return {
      title: text(value.title, 'título'), lyrics,
      ...(value.source === 'internet' ? {source:'internet'} : {}),
      // Duração de cada slide (s), quando a letra veio com os tempos da gravação.
      ...(Array.isArray(value.durs) && value.durs.length && value.durs.every(d => Number(d) > 0 && Number(d) <= 600)
        ? {durs: value.durs.map(Number)} : {}),
      author: typeof value.author === 'string' ? value.author.trim() : '',
      category: ['Louvor','Harpa','Hino','Outro'].includes(value.category) ? value.category : 'Louvor',
      key: typeof value.key === 'string' ? value.key.trim() : ''
    };
  }
  function hymns(data) {
    if (!Array.isArray(data) || !data.length) invalid('A Harpa precisa conter ao menos um hino.');
    const numbers = new Set();
    return data.map(h => {
      const number = Number(h?.numero);
      if (!Number.isSafeInteger(number) || number < 1 || numbers.has(number)) invalid('Número de hino inválido ou repetido.');
      numbers.add(number);
      if (!Array.isArray(h.estrofes)) invalid('Estrofes inválidas no hino ' + number);
      const stanzas = h.estrofes.map(s => text(s, 'estrofe'));
      const chorus = typeof h.coro === 'string' ? h.coro.trim() : '';
      if (!stanzas.length && !chorus) invalid('Falta a letra do hino ' + number);
      return { numero: number, titulo: text(h.titulo, 'título'), estrofes: stanzas, coro: chorus };
    }).sort((a,b) => a.numero - b.numero);
  }
  function bible(data) {
    if (!Array.isArray(data) || data.length !== 66 ||
        !data.every(book => Array.isArray(book?.chapters) && book.chapters.length &&
          book.chapters.every(ch => Array.isArray(ch) && ch.length && ch.every(v => typeof v === 'string')))) {
      invalid('A edição recebida está incompleta.');
    }
    return data;
  }
  H.catalog = { invalid, text, song, hymns, bible };
})();
