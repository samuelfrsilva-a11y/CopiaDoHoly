// Roteiros são cópias dos slides. Depois de preparados, independem da fonte.
(() => {
  'use strict';
  const H = window.H;
  const groups = [
    ['culto', 'Roteiro do culto', 'Culto', '#365783'],
    ['criancas', 'Departamento de Crianças', 'Crianças', '#9a641c'],
    ['jovens', 'Departamento de Jovens', 'Jovens', '#674ca0'],
    ['adolescentes', 'Departamento de Adolescentes', 'Adolescentes', '#3678a0'],
    ['oracao', 'Círculo de Oração', 'Círculo de oração', '#994f74'],
    ['louvor', 'Departamento do Louvor', 'Louvor', '#37735d'],
  ];
  const types = {
    bible: ['Versículo', 'book'],
    harpa: ['Harpa Cristã', 'music'],
    internet: ['Louvor da internet', 'globe'],
    song: ['Louvor salvo', 'music'],
  };
  const key = 'kasper.repertoires.v2';
  const channel =
    typeof BroadcastChannel === 'function' ? new BroadcastChannel('kasper.repertoires.v2') : null;
  const uid = () =>
    globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  const string = H.catalog.text;
  const invalid = H.catalog.invalid;
  const blank = () => Object.fromEntries(groups.map(([id]) => [id, []]));

  function item(raw) {
    if (!raw || !Object.hasOwn(types, raw.type)) invalid('Tipo de conteúdo inválido.');
    if (!Array.isArray(raw.slides) || !raw.slides.length) invalid('Faltam slides no roteiro.');
    const slides = raw.slides.map((s) => {
      if (!Array.isArray(s?.blocks) || !s.blocks.length) invalid('Slide sem blocos.');
      return {
        label: string(s.label, 'nome do slide'),
        ...(s.rail != null ? { rail: String(s.rail) } : {}),
        ...(Number(s.dur) > 0 ? { dur: Math.min(600, Number(s.dur)) } : {}),
        blocks: s.blocks.map((b) => ({
          text: string(b?.text, 'texto do slide'),
          ref: String(b.ref || ''),
        })),
      };
    });
    return {
      id: String(raw.id || uid()),
      type: raw.type,
      title: string(raw.title, 'título'),
      sub: String(raw.sub || ''),
      sourceId: String(raw.sourceId || ''),
      slides,
    };
  }

  function normalize(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) invalid('Lista de roteiros inválida.');
    if (!Object.keys(data).every((k) => groups.some(([id]) => id === k)))
      invalid('Grupo de roteiro desconhecido.');
    const result = blank();
    for (const [id] of groups) {
      if (data[id] === undefined) continue;
      if (!Array.isArray(data[id])) invalid('Conteúdo de grupo inválido.');
      result[id] = data[id].map(item);
    }
    return result;
  }
  function legacy() {
    const raw = localStorage.getItem('ad-kasper:departamentos:v1');
    return raw === null ? blank() : normalize(JSON.parse(raw));
  }
  function read() {
    return H.idb.get(key).then((data) => data ?? H.idb.update(key, (current) => current ?? legacy()));
  }
  async function update(change) {
    const data = await H.idb.update(key, (current) => change(current ?? legacy()));
    channel?.postMessage('changed');
    return data;
  }
  function merge(original, incoming) {
    for (const [group] of groups) {
      for (const value of incoming[group]) {
        if (
          original[group].some(
            (x) =>
              x.id === value.id ||
              (value.sourceId && value.sourceId === x.sourceId && value.type === x.type),
          )
        )
          continue;
        original[group].push(value);
      }
    }
    return original;
  }
  function importFile(raw) {
    if (raw?.format !== 'ad-kasper/roteiros' || raw.version !== 1 || !Array.isArray(raw.groups?.culto))
      invalid('Arquivo ou versão de roteiro incompatível.');
    const checked = normalize(raw.groups);
    return update((current) => merge(current, checked));
  }
  function typeOf(options) {
    const prefix = String(options.id).split(':')[0];
    return { bible: 'bible', net: 'internet', harpa: 'harpa', song: 'song' }[prefix];
  }
  H.repertoire = {
    groups,
    types,
    read,
    update,
    item,
    importFile,
    typeOf,
    exportFile: async () => ({ format: 'ad-kasper/roteiros', version: 1, groups: await read() }),
    onExternalChange(fn) {
      if (channel) channel.onmessage = fn;
    },
  };
})();
