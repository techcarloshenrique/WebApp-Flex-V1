/* ==========================================================================
   NEXUS ERP - ADAPTADOR DE LOCALSTORAGE PARA MOTOR DECLARATIVO (v5.4)
   Intercepta tanto SupabaseDataService quanto ScreenBuilderEngine.opcoesGlobais
   ========================================================================== */
(function (global) {
  'use strict';

  const ENTIDADE_TARGET = 'sistema_storage';
  const TABELA_TARGET = 'local_storage';

  function ehAlvoStorage(alvo) {
    if (!alvo) return false;
    if (typeof alvo === 'string') {
      return alvo === ENTIDADE_TARGET || alvo === TABELA_TARGET;
    }
    if (typeof alvo === 'object') {
      return (
        alvo.entidadeId === ENTIDADE_TARGET ||
        alvo.id === ENTIDADE_TARGET ||
        alvo.tabela === TABELA_TARGET ||
        alvo.tabelaSupabase === TABELA_TARGET ||
        alvo.origem === 'localStorage'
      );
    }
    return false;
  }

  function classificarChave(chave) {
    if (!chave) return 'Outro';
    if (chave.startsWith('nexus_grid_cols_')) return 'Layout de Grade';
    if (chave.startsWith('nexus_menu_')) return 'Cache de Menu';
    if (chave.includes('theme') || chave.includes('color_scheme')) return 'Tema e Aparência';
    if (chave.startsWith('nexus_')) return 'Sistema Nexus';
    if (chave.startsWith('sb-')) return 'Autenticação Supabase';
    return 'Aplicação / Terceiros';
  }

  function formatarBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function analisarValor(raw) {
    if (raw === null || raw === undefined) {
      return { tipo: 'Vazio', formatado: '', resumo: '(vazio)' };
    }
    const trimmed = String(raw).trim();
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        const parsed = JSON.parse(trimmed);
        const isArr = Array.isArray(parsed);
        const pretty = JSON.stringify(parsed, null, 2);
        const resumo = isArr
          ? `Array (${parsed.length} itens): ${trimmed.slice(0, 90)}`
          : `Objeto (${Object.keys(parsed).length} chaves): ${trimmed.slice(0, 90)}`;
        return { tipo: isArr ? 'JSON Array' : 'JSON Object', formatado: pretty, resumo };
      } catch (_) {}
    }
    if (trimmed === 'true' || trimmed === 'false') {
      return { tipo: 'Boolean', formatado: trimmed, resumo: trimmed };
    }
    if (!isNaN(Number(trimmed)) && trimmed !== '') {
      return { tipo: 'Number', formatado: trimmed, resumo: trimmed };
    }
    return {
      tipo: 'String',
      formatado: String(raw),
      resumo: String(raw).slice(0, 110) + (String(raw).length > 110 ? '...' : '')
    };
  }

  function listarRegistrosStorage(opcoes = {}) {
    const lista = [];
    for (let i = 0; i < localStorage.length; i++) {
      const chave = localStorage.key(i);
      const raw = localStorage.getItem(chave) || '';
      const bytes = new Blob([chave + raw]).size;
      const info = analisarValor(raw);

      lista.push({
        id: chave,
        chave: chave,
        categoria: classificarChave(chave),
        tipo_dado: info.tipo,
        tamanho_bytes: bytes,
        tamanho_formatado: formatarBytes(bytes),
        resumo_valor: info.resumo,
        valor_bruto: raw,
        valor_formatado: info.formatado
      });
    }

    let dados = lista.sort((a, b) => a.chave.localeCompare(b.chave));

    const termo = (opcoes.busca || opcoes.termo || '').toLowerCase().trim();
    if (termo) {
      dados = dados.filter(r =>
        r.chave.toLowerCase().includes(termo) ||
        r.categoria.toLowerCase().includes(termo) ||
        r.valor_bruto.toLowerCase().includes(termo)
      );
    }

    if (opcoes.filtros && typeof opcoes.filtros === 'object') {
      const CAMPOS_VALIDOS = new Set(['chave', 'categoria', 'tipo_dado', 'resumo_valor', 'valor_bruto']);
      Object.entries(opcoes.filtros).forEach(([k, v]) => {
        if (CAMPOS_VALIDOS.has(k) && v !== '' && v !== null && v !== undefined) {
          const fv = String(v).toLowerCase();
          dados = dados.filter(r => String(r[k] ?? '').toLowerCase().includes(fv));
        }
      });
    }

    const totalBytes = dados.reduce((acc, it) => acc + it.tamanho_bytes, 0);
    const resumo = {
      total_chaves: dados.length,
      tamanho_total: formatarBytes(totalBytes),
      dump_json: JSON.stringify(
        dados.reduce((acc, it) => {
          try { acc[it.chave] = JSON.parse(it.valor_bruto); }
          catch (_) { acc[it.chave] = it.valor_bruto; }
          return acc;
        }, {}),
        null,
        2
      )
    };

    const resultado = dados.map(d => ({ ...d, ...resumo }));
    resultado._totalRegistros = resultado.length;
    resultado._paginaAtual = 1;
    resultado._limitePagina = 500;
    return resultado;
  }

  function envolverMetodo(obj, nomeMetodo, wrapperFactory) {
    if (!obj || typeof obj[nomeMetodo] !== 'function') return;
    const fnAtual = obj[nomeMetodo];
    if (fnAtual._nexusStorageWrapped) return;
    const fnNova = wrapperFactory(fnAtual.bind(obj));
    fnNova._nexusStorageWrapped = true;
    obj[nomeMetodo] = fnNova;
  }

  function instalarInterceptores() {
    // 1. Intercepta todos os possíveis métodos de consulta/gravação/exclusão do SupabaseDataService
    const ds = global.SupabaseDataService || global.DataService;
    if (ds) {
      ['buscar', 'listar', 'consultar', 'fetchRecords', 'obterDados'].forEach((metodo) => {
        envolverMetodo(ds, metodo, (orig) => async function (alvo, ...args) {
          if (ehAlvoStorage(alvo)) {
            const opcoes = args.find(a => a && typeof a === 'object' && !Array.isArray(a)) || {};
            const lista = listarRegistrosStorage(opcoes);
            // Retorna array puro ou objeto { data, count } conforme a assinatura do serviço
            return Array.isArray(lista) && metodo === 'listar'
              ? lista
              : { data: lista, count: lista.length, error: null };
          }
          return orig(alvo, ...args);
        });
      });

      ['buscarPorId', 'obterPorId'].forEach((metodo) => {
        envolverMetodo(ds, metodo, (orig) => async function (alvo, id, ...args) {
          if (ehAlvoStorage(alvo)) {
            const lista = listarRegistrosStorage();
            return lista.find(r => r.chave === String(id)) || null;
          }
          return orig(alvo, id, ...args);
        });
      });

      ['excluir', 'deletar', 'remover', 'delete'].forEach((metodo) => {
        envolverMetodo(ds, metodo, (orig) => async function (alvo, idOuReg, ...args) {
          if (ehAlvoStorage(alvo)) {
            const chave = typeof idOuReg === 'object' ? (idOuReg?.chave || idOuReg?.id) : idOuReg;
            if (chave) localStorage.removeItem(String(chave));
            return { error: null };
          }
          return orig(alvo, idOuReg, ...args);
        });
      });

      ['salvar', 'inserir', 'atualizar', 'upsert', 'save'].forEach((metodo) => {
        envolverMetodo(ds, metodo, (orig) => async function (alvo, payload, ...args) {
          if (ehAlvoStorage(alvo)) {
            if (payload && payload.chave) {
              localStorage.setItem(String(payload.chave), payload.valor_formatado ?? payload.valor_bruto ?? '');
            }
            return { data: payload, error: null };
          }
          return orig(alvo, payload, ...args);
        });
      });
    }

    // 2. Intercepta diretamente os hooks do ScreenBuilderEngine.opcoesGlobais (dadosIniciais, onSalvar, onExcluir)
    const engine = global.ScreenBuilderEngine;
    if (engine && engine.opcoesGlobais) {
      envolverMetodo(engine.opcoesGlobais, 'dadosIniciais', (orig) => async function (schema, chavePai, opcoes = {}) {
        if (ehAlvoStorage(schema)) {
          return listarRegistrosStorage(opcoes);
        }
        return orig(schema, chavePai, opcoes);
      });

      envolverMetodo(engine.opcoesGlobais, 'onExcluir', (orig) => async function (schema, registro, ...args) {
        if (ehAlvoStorage(schema)) {
          const chave = typeof registro === 'object' ? (registro?.chave || registro?.id) : registro;
          if (chave) localStorage.removeItem(String(chave));
          document.dispatchEvent(new CustomEvent('nexus:grid-refresh', { detail: { recurso: ENTIDADE_TARGET } }));
          return { error: null };
        }
        return orig(schema, registro, ...args);
      });

      envolverMetodo(engine.opcoesGlobais, 'onSalvar', (orig) => async function (schema, payload, ...args) {
        if (ehAlvoStorage(schema)) {
          if (payload && payload.chave) {
            localStorage.setItem(String(payload.chave), payload.valor_formatado ?? payload.valor_bruto ?? '');
          }
          document.dispatchEvent(new CustomEvent('nexus:grid-refresh', { detail: { recurso: ENTIDADE_TARGET, manterSelecao: true } }));
          return { data: payload, error: null };
        }
        return orig(schema, payload, ...args);
      });
    }
  }

  global.NexusStorageManager = {
    listar: listarRegistrosStorage,
    removerChave: function (chave) {
      if (!chave || chave === '—') return;
      localStorage.removeItem(String(chave));
      document.dispatchEvent(new CustomEvent('nexus:grid-refresh', { detail: { recurso: ENTIDADE_TARGET } }));
    },
    limparCachesNexus: function () {
      const remover = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('nexus_menu_') || k.startsWith('nexus_grid_cols_') || k.includes('cache'))) {
          remover.push(k);
        }
      }
      remover.forEach(k => localStorage.removeItem(k));
      document.dispatchEvent(new CustomEvent('nexus:grid-refresh', { detail: { recurso: ENTIDADE_TARGET } }));
    },
    limparTudoMenosSessao: function () {
      const remover = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && !k.startsWith('sb-')) {
          remover.push(k);
        }
      }
      remover.forEach(k => localStorage.removeItem(k));
      document.dispatchEvent(new CustomEvent('nexus:grid-refresh', { detail: { recurso: ENTIDADE_TARGET } }));
    }
  };

  // Instala imediatamente e re-verifica após o bootstrap da aplicação
  instalarInterceptores();
  document.addEventListener('DOMContentLoaded', instalarInterceptores);
  window.addEventListener('load', instalarInterceptores);
  setTimeout(instalarInterceptores, 0);
  setTimeout(instalarInterceptores, 300);
})(window);
