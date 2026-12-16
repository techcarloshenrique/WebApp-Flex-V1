/**
 * Nexus ERP - DataCatalog v5.4 (Motor Declarativo XML Puro)
 * Alimentado 100% pelas definições de <Entidades> no Catalogo.xml.
 */
window.DataCatalog = window.DataCatalog || (() => {
  const ENTIDADES = {};

  function parseBool(val, fallback = false) {
    if (val === null || val === undefined || val === '') return fallback;
    return String(val).trim().toLowerCase() === 'true';
  }

  function parseLista(val) {
    if (!val) return [];
    return String(val).split(',').map((item) => item.trim()).filter(Boolean);
  }

  function parseFiltroRelacao(val) {
    if (!val) return null;
    const obj = {};
    String(val).split(',').forEach((par) => {
      const [k, v] = par.split(':').map((s) => s.trim());
      if (!k) return;
      if (v === 'true') obj[k] = true;
      else if (v === 'false') obj[k] = false;
      else obj[k] = v;
    });
    return Object.keys(obj).length ? obj : null;
  }

  function criarResolvedorValorPadrao(exprRaw, tipoColuna) {
    if (exprRaw === null || exprRaw === undefined || exprRaw === '') return '';
    const expr = String(exprRaw).trim();

    if (expr === '$anoAtual') return () => new Date().getFullYear();
    if (expr === '$hoje') return () => new Date().toISOString().slice(0, 10);

    if (expr.startsWith('$instancia.')) {
      return () => {
        const [caminho, fallbackRaw] = expr.split('||').map((s) => s.trim());
        const [instId, campo] = caminho.replace('$instancia.', '').split('.');
        const ativo = window.ScreenBuilderEngine?.instancias?.[instId]?.state?.registroAtivo;
        const val = ativo?.[campo];
        if (val !== undefined && val !== null && val !== '') return val;
        return fallbackRaw ? fallbackRaw.replace(/^['"]|['"]$/g, '') : '';
      };
    }

    if (tipoColuna === 'boolean') return parseBool(expr);
    if (tipoColuna === 'number' && !Number.isNaN(Number(expr))) return Number(expr);
    return expr;
  }

  function criarAvaliadorExpressao(expressaoRaw) {
    const expr = String(expressaoRaw || '').trim();
    if (!expr) return () => true;

    const exprAjustada = expr.replace(/temFilhos\((['"][^'"]+['"])\)/g, 'temFilhos($1, $registro)');
    const helpers = {
      lower: (v) => String(v ?? '').toLowerCase(),
      upper: (v) => String(v ?? '').toUpperCase(),
      extrair: (reg, tab, col) => extrairValorRegistro(reg, tab, col),
      temFilhos: (rel, row) => Array.isArray(row?.[rel]) && row[rel].length > 0,
      existe: (lista, campo, esperado) => {
        if (!Array.isArray(lista)) return false;
        return lista.some((item) => String(item?.[campo] ?? '').toLowerCase() === String(esperado ?? '').toLowerCase());
      }
    };

    const fn = new Function(
      '$registro', '$pai', '$anoAtual', '$hoje', 'lower', 'upper', 'extrair', 'temFilhos', 'existe',
      `try { return (${exprAjustada}); } catch (e) { console.warn('[DataCatalog XML Expr]', e); return false; }`
    );

    return (row = {}, parentRow = null) => fn(
      row || {}, parentRow || null, new Date().getFullYear(), new Date().toISOString().slice(0, 10),
      helpers.lower, helpers.upper, helpers.extrair, helpers.temFilhos, helpers.existe
    );
  }

  function carregarDoXML(docXML) {
    if (!docXML) return;
    Object.keys(ENTIDADES).forEach((k) => delete ENTIDADES[k]);

    docXML.querySelectorAll('Catalogo > Entidades > Entidade').forEach((entEl) => {
      const id = entEl.getAttribute('id');
      if (!id) return;

      const selectJoinEl = entEl.querySelector(':scope > SelectJoin');
      const sincroniaEl = entEl.querySelector(':scope > Sincronia');
      const salvarRelacionalEls = Array.from(entEl.querySelectorAll(':scope > SalvarRelacional'));

      const ent = {
        id,
        label: entEl.getAttribute('label') || id,
        tabelaSupabase: entEl.getAttribute('tabela') || id,
        recursoApi: entEl.getAttribute('recursoApi') || entEl.getAttribute('tabela') || id,
        chavePrimaria: entEl.getAttribute('chavePrimaria') || 'id',
        chaveEstrangeira: entEl.getAttribute('chaveEstrangeira') || '',
        relacaoAluno: entEl.getAttribute('relacaoAluno') || '',
        campoBuscaPrincipal: entEl.getAttribute('campoBuscaPrincipal') || '',
        somenteLeitura: parseBool(entEl.getAttribute('somenteLeitura'), false),
        selectJoin: selectJoinEl ? selectJoinEl.textContent.trim() : (entEl.getAttribute('selectJoin') || '*'),
        aoSalvar: parseLista(entEl.getAttribute('aoSalvar')),
        salvamentosRelacionais: [],
        colunas: {},
        limite: entEl.getAttribute('limite') ? Number(entEl.getAttribute('limite')) : undefined,
        filtroContexto: entEl.getAttribute('filtroContexto') || '',

      };

      if (sincroniaEl) {
        ent.sincronia = {
          tabelaDestino: sincroniaEl.getAttribute('tabelaDestino'),
          chaveDestino: sincroniaEl.getAttribute('chaveDestino') || 'id',
          campoOrigemChave: sincroniaEl.getAttribute('campoOrigemChave'),
          condicao: { campo: sincroniaEl.getAttribute('condicaoCampo'), valor: sincroniaEl.getAttribute('condicaoValor') },
          camposMapeados: parseLista(sincroniaEl.getAttribute('camposMapeados'))
        };
      }

      salvarRelacionalEls.forEach((relEl) => {
        const tabelaAlvo = relEl.getAttribute('tabelaAlvo') || relEl.getAttribute('relacao');
        const relacao = relEl.getAttribute('relacao') || tabelaAlvo;
        if (!tabelaAlvo || !relacao) return;

        ent.salvamentosRelacionais.push({
          relacao,
          tabelaAlvo,
          chavePrimariaAlvo: relEl.getAttribute('chavePrimariaAlvo') || 'id',
          chaveEstrangeiraVinculo: relEl.getAttribute('chaveEstrangeiraVinculo') || `${relacao.replace(/s$/, '')}_id`,
          campos: parseLista(relEl.getAttribute('campos')),
          campoUnicoPorPai: relEl.getAttribute('campoUnicoPorPai') || '',
          excluirOrfao: parseBool(relEl.getAttribute('excluirOrfao'), false)
        });
      });

      entEl.querySelectorAll(':scope > Permissoes > Regra').forEach((regraEl) => {
        const acoes = parseLista(regraEl.getAttribute('acao'));
        const avaliador = criarAvaliadorExpressao(regraEl.getAttribute('condicao'));
        acoes.forEach((acao) => {
          if (acao === 'incluir') ent.podeIncluir = (parentRow) => Boolean(avaliador(null, parentRow));
          if (acao === 'editar') ent.podeEditar = (row, parentRow) => Boolean(avaliador(row, parentRow));
          if (acao === 'excluir') ent.podeExcluir = (row, parentRow) => Boolean(avaliador(row, parentRow));
        });
      });
      entEl.querySelectorAll(':scope > Colunas > Coluna').forEach((colEl) => {
        const colId = colEl.getAttribute('id');
        if (!colId) return;
        const tipo = colEl.getAttribute('tipo') || 'string';
        const calcEl = colEl.querySelector(':scope > Calcular');
        const mascCondEl = colEl.querySelector(':scope > MascaraCondicional');

        const colMeta = {
          label: colEl.getAttribute('label') || colId,
          tipo,
          skeleton: colEl.getAttribute('skeleton') || '',
          fixa: parseBool(colEl.getAttribute('fixa'), false),
          visivel: parseBool(colEl.getAttribute('visivel'), true),
          somenteLeitura: parseBool(colEl.getAttribute('somenteLeitura'), false),
          reportKey: parseBool(colEl.getAttribute('reportKey'), false),
          filtravel: parseBool(colEl.getAttribute('filtravel'), false),
          filtroTipo: colEl.getAttribute('filtroTipo') || '',
          mascara: colEl.getAttribute('mascara') || '',
          validacao: colEl.getAttribute('validacao') || '',
          dominioGrupo: colEl.getAttribute('dominioGrupo') || '',
          relacao: colEl.getAttribute('relacao') || '',
          relacaoEditavel: parseBool(colEl.getAttribute('relacaoEditavel'), false),
          relacaoFiltro: parseFiltroRelacao(colEl.getAttribute('relacaoFiltro')),
          campoDestino: colEl.getAttribute('campoDestino') || '',
          configKey: colEl.getAttribute('configKey') || '',
          largura: colEl.getAttribute('largura') || '',
          opcoes: parseLista(colEl.getAttribute('opcoes')),
          valorPadrao: criarResolvedorValorPadrao(colEl.getAttribute('valorPadrao'), tipo),
          lookupEntidade: colEl.getAttribute('lookupEntidade') || '',
          lookupCampoExibicao: colEl.getAttribute('lookupCampoExibicao') || 'nome',
          lookupColunas: parseLista(colEl.getAttribute('lookupColunas')),
          lookupMultiplo: parseBool(colEl.getAttribute('lookupMultiplo'), false),
          lookupMaxVisivel: Number(colEl.getAttribute('lookupMaxVisivel')) || 0,
        };

        if (calcEl && calcEl.textContent.trim()) {
          const avaliadorCalc = criarAvaliadorExpressao(calcEl.textContent.trim());
          colMeta.calcular = (row) => avaliadorCalc(row, null);
        }

        if (mascCondEl) {
          const mapa = {};
          mascCondEl.querySelectorAll(':scope > Caso').forEach((casoEl) => {
            mapa[casoEl.getAttribute('valor')] = casoEl.getAttribute('mascara') || '';
          });
          colMeta.mascaraCondicional = { campo: mascCondEl.getAttribute('campo'), mapa };
        }

        ent.colunas[colId] = colMeta;
      });

      ENTIDADES[id] = ent;
    });
  }

  function obterEntidade(entidadeId) {
    return ENTIDADES[entidadeId] || null;
  }

  function listarEntidades({ apenasParaRelatorios = false } = {}) {
    return Object.values(ENTIDADES).filter((ent) => {
      if (!apenasParaRelatorios) return true;
      return Object.values(ent.colunas || {}).some((col) => col.reportKey);
    });
  }

  function obterColunas(entidadeId, { apenasParaRelatorios = false } = {}) {
    const ent = ENTIDADES[entidadeId];
    if (!ent) return [];
    return Object.entries(ent.colunas || {})
      .filter(([, meta]) => !apenasParaRelatorios || meta.reportKey)
      .map(([id, meta]) => ({ id, ...meta }));
  }

  function obterConfigMap(entidadeId) {
    const mapa = {};
    obterColunas(entidadeId).forEach((col) => {
      if (col.configKey) mapa[col.id] = col.configKey;
    });
    return mapa;
  }

  function formatarValorPadrao(valor, tipo) {
    if (valor === null || valor === undefined || String(valor).trim() === '') return '-';
    if (tipo === 'date') {
      const iso = String(valor).slice(0, 10);
      return iso.includes('-') ? iso.split('-').reverse().join('/') : iso;
    }
    if (tipo === 'datetime') {
      const dt = new Date(valor);
      return Number.isNaN(dt.getTime()) ? String(valor) : dt.toLocaleString('pt-BR');
    }
    if (tipo === 'badge') {
      const ativo = ['ativo', 'sim', 'login_sucesso', 'urbana', 'whatsapp'].includes(String(valor).toLowerCase());
      return `<span class="erp-badge ${ativo ? 'ativo' : ''}">${String(valor)}</span>`;
    }
    return String(valor);
  }

  function gerarColunasCrud(entidadeId, customRenders = {}) {
    return obterColunas(entidadeId)
      .filter((col) => col.skeleton)
      .map((col) => ({
        id: col.id,
        label: col.label,
        skeleton: col.skeleton,
        visivel: col.visivel !== false,
        fixa: Boolean(col.fixa),
        render: customRenders[col.id] || ((row) => formatarValorPadrao(row[col.id], col.tipo))
      }));
  }

  function extrairValorRegistro(registro, origemTabela, origemColuna) {
    if (!registro || !origemColuna) return '';
    const ent = ENTIDADES[origemTabela];
    const colMeta = ent?.colunas?.[origemColuna];
    const chaveFinal = colMeta?.campoDestino || origemColuna;

    if (typeof colMeta?.calcular === 'function') {
      return colMeta.calcular(registro);
    }

    if (colMeta?.relacao) {
      const partes = colMeta.relacao.split('.');
      let alvo = registro[partes[0]];
      if (Array.isArray(alvo)) {
        if (colMeta.relacaoFiltro) {
          const [[k, v]] = Object.entries(colMeta.relacaoFiltro);
          alvo = alvo.find((item) => String(item[k]).toLowerCase() === String(v).toLowerCase()) || alvo[0];
        } else {
          alvo = alvo[0];
        }
      }
      if (alvo && partes[1]) {
        alvo = Array.isArray(alvo[partes[1]]) ? alvo[partes[1]][0] : alvo[partes[1]];
      }
      return alvo?.[chaveFinal] ?? registro[origemColuna] ?? '';
    }

    if (ent?.relacaoAluno && registro[ent.relacaoAluno]) {
      const rel = Array.isArray(registro[ent.relacaoAluno]) ? registro[ent.relacaoAluno][0] : registro[ent.relacaoAluno];
      return rel?.[chaveFinal] ?? '';
    }
    return registro[origemColuna] ?? '';
  }

  function verificarPermissao(entidadeId, acao, row = null, parentRow = null) {
    const ent = ENTIDADES[entidadeId];
    if (!ent) return true;
    if (ent.somenteLeitura) return false;

    const regra = { incluir: ent.podeIncluir, editar: ent.podeEditar, excluir: ent.podeExcluir }[acao];
    if (typeof regra === 'function') return acao === 'incluir' ? Boolean(regra(parentRow)) : Boolean(regra(row, parentRow));
    if (typeof regra === 'boolean') return regra;
    return true;
  }

  function obterAlvosRefresh(entidadeId) {
    return Array.isArray(ENTIDADES[entidadeId]?.aoSalvar) ? ENTIDADES[entidadeId].aoSalvar : [];
  }

  function sincronizarDominios(registros = []) {
    if (!Array.isArray(registros)) return;
    const ativos = registros
      .filter((r) => r.ativo !== false && String(r.tipo_registro).toUpperCase() === 'DOMINIO')
      .sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));

    const porGrupo = {};
    ativos.forEach((r) => {
      const grp = String(r.grupo || '').toUpperCase();
      if (!porGrupo[grp]) porGrupo[grp] = [];
      porGrupo[grp].push(r.valor);
    });

    Object.entries(ENTIDADES).forEach(([entId, ent]) => {
      const fbInst = window.FilterBarManager?.obter(`fb-${entId}`);
      Object.entries(ent.colunas || {}).forEach(([colId, col]) => {
        if (col.dominioGrupo && porGrupo[col.dominioGrupo]?.length) {
          col.opcoes = porGrupo[col.dominioGrupo];
          fbInst?.atualizarOpcoes(colId, col.opcoes);
        }
      });
    });

    if (typeof window.ScreenBuilderEngine?._indexarCatalogo === 'function' && window.ScreenBuilderEngine.catalogoDoc) {
      window.ScreenBuilderEngine._indexarCatalogo();
    }
  }

  return {
    ENTIDADES, carregarDoXML, obterEntidade, listarEntidades, obterColunas, obterConfigMap,
    gerarColunasCrud, extrairValorRegistro, verificarPermissao, obterAlvosRefresh, sincronizarDominios
  };
})();
