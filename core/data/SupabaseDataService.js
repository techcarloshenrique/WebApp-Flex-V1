(function (window) {
  'use strict';

  const SUPABASE_URL = 'https://cfhoznleluktrxgkoulu.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable_TDc6-dNaIaz5uvSyYTFkdA_366Xu0YS';

  let client = null;

  function obterCliente() {
    if (!client) {
      if (!window.supabase) {
        throw new Error('[SupabaseDataService] SDK @supabase/supabase-js não carregado no HTML.');
      }
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: {
          headers: {
            apikey: SUPABASE_ANON_KEY
          }
        }
      });
    }
    return client;
  }

  function atualizarStatusFooter(texto, erro = false) {
    const el = document.getElementById('nexus-footer-info');
    const dot = document.querySelector('.nexus-status-dot');
    if (el) el.textContent = texto;
    if (dot) dot.style.background = erro ? '#ef4444' : '#10b981';
  }

  function higienizarPayload(schema, payload, chavePai, chavesExtrasPermitidas = []) {
    const dados = { ...payload };
    const entidadeId = schema.entidadeId || schema.id;
    const colsCatalog = window.DataCatalog?.obterColunas?.(entidadeId) || [];

    const ehColunaVirtual = (c) => {
      if (c.virtual || typeof c.calcular === 'function') return true;
      if (c.somenteLeitura && c.relacao) return true;
      if (c.relacao && c.tipo !== 'lookup' && !String(c.id || c.nome || '').endsWith('_id')) {
        return true;
      }
      return false;
    };

    const camposValidos = colsCatalog.length > 0
      ? new Set(colsCatalog.filter((c) => !ehColunaVirtual(c)).map((c) => c.id))
      : new Set(schema.campos.filter((c) => !ehColunaVirtual(c)).map((c) => c.nome));

    chavesExtrasPermitidas.forEach((k) => { if (k) camposValidos.add(k); });

    const metaColsMap = new Map(
      (colsCatalog.length > 0 ? colsCatalog : schema.campos).map((c) => [c.id || c.nome, c])
    );

    Object.keys(dados).forEach((k) => {
      if (!camposValidos.has(k) && k !== schema.chaveEstrangeira) {
        delete dados[k];
        return;
      }

      const metaCol = metaColsMap.get(k);
      if (dados[k] === '' || dados[k] === undefined) {
        dados[k] = null;
      } else if (dados[k] === 'Sim') {
        dados[k] = true;
      } else if (dados[k] === 'Não') {
        dados[k] = false;
      } else if (dados[k] !== null && (metaCol?.tipo === 'json' || metaCol?.lookupMultiplo)) {
        let valJson = dados[k];
        if (typeof valJson === 'string') {
          try { valJson = JSON.parse(valJson); } catch (_) {}
        }
        dados[k] = Array.isArray(valJson) ? valJson : (valJson && typeof valJson === 'object' ? valJson : []);
      } else if (dados[k] !== null && (metaCol?.tipo === 'number' || metaCol?.tipo === 'lookup')) {
        const bruto = typeof dados[k] === 'object' ? (dados[k]?.id ?? null) : dados[k];
        const num = Number(bruto);
        dados[k] = (bruto !== null && bruto !== '' && Number.isFinite(num)) ? num : null;
      }
    });

    if (schema.mestreId && schema.chaveEstrangeira && chavePai) {
      dados[schema.chaveEstrangeira] = chavePai;
    }

    delete dados[schema.chavePrimaria];
    return dados;
  }


  async function executarSincroniaDeclarativa(sb, schema, registroSalvo) {
    const entidadeId = schema.entidadeId || schema.tabela;
    const entMeta = window.DataCatalog?.obterEntidade(entidadeId);
    const regra = entMeta?.sincronia;
    if (!regra || !registroSalvo) return;

    const valorCondicao = String(registroSalvo[regra.condicao.campo] ?? '').toLowerCase();
    if (valorCondicao !== String(regra.condicao.valor).toLowerCase()) return;

    const idDestino = registroSalvo[regra.campoOrigemChave];
    if (!idDestino) return;

    const dadosAtualizar = {};
    regra.camposMapeados.forEach((campo) => {
      if (registroSalvo[campo] !== undefined) {
        dadosAtualizar[campo] = registroSalvo[campo];
      }
    });

    if (Object.keys(dadosAtualizar).length === 0) return;

    const { error } = await sb
      .from(regra.tabelaDestino)
      .update(dadosAtualizar)
      .eq(regra.chaveDestino, idDestino);

    if (error) {
      console.error(`[SupabaseDataService] Erro na sincronia ${entidadeId} -> ${regra.tabelaDestino}:`, error);
      return;
    }

    const instDestino = window.ScreenBuilderEngine?.instancias?.[regra.tabelaDestino];
    if (instDestino?.recarregarPreservandoSelecao) {
      await instDestino.recarregarPreservandoSelecao();
    }
  }

  async function salvarComRelacoesDeclarativas(sb, schema, regrasRelacionais, payload, chavePai, registroAtivo) {
    const entidadeId = schema.entidadeId || schema.id;
    const colsCatalog = window.DataCatalog?.obterColunas?.(entidadeId) || [];
    const fksVinculadas = {};

    for (const regra of regrasRelacionais) {
      const camposAlvo = regra.campos.length > 0
        ? regra.campos
        : colsCatalog
            .filter((c) => c.relacao === regra.relacao && c.relacaoEditavel)
            .map((c) => c.campoDestino || c.id);

      const dadosAlvo = {};
      camposAlvo.forEach((campo) => {
        if (payload[campo] !== undefined) {
          let val = payload[campo];
          if (val === '') val = null;
          else if (val === 'Sim') val = true;
          else if (val === 'Não') val = false;
          dadosAlvo[campo] = val;
        }
      });

      const fkCol = regra.chaveEstrangeiraVinculo;
      const pkAlvo = regra.chavePrimariaAlvo || 'id';
      const idAlvoExistente = registroAtivo?.[fkCol]
        || registroAtivo?.[regra.relacao]?.[pkAlvo]
        || payload?.[fkCol]
        || payload?.[regra.relacao]?.[pkAlvo]
        || null;

      if (Object.keys(dadosAlvo).length > 0 || idAlvoExistente) {
        const opAlvo = idAlvoExistente
          ? sb.from(regra.tabelaAlvo).update(dadosAlvo).eq(pkAlvo, idAlvoExistente).select()
          : sb.from(regra.tabelaAlvo).insert([dadosAlvo]).select();

        const { data: alvoData, error: alvoErr } = await opAlvo;
        if (alvoErr) throw alvoErr;

        fksVinculadas[fkCol] = alvoData?.[0]?.[pkAlvo] || idAlvoExistente;
      }
    }

    const chavesExtras = Object.keys(fksVinculadas);
    const dadosVinculo = {
      ...higienizarPayload(schema, payload, chavePai, chavesExtras),
      ...fksVinculadas
    };

    const vinculoId = registroAtivo?.[schema.chavePrimaria] || payload?.[schema.chavePrimaria];

    for (const regra of regrasRelacionais) {
      const campoUnico = regra.campoUnicoPorPai;
      const valorPai = dadosVinculo[schema.chaveEstrangeira] || chavePai;
      if (campoUnico && dadosVinculo[campoUnico] === true && schema.chaveEstrangeira && valorPai) {
        let qDesmarcar = sb
          .from(schema.tabela)
          .update({ [campoUnico]: false })
          .eq(schema.chaveEstrangeira, valorPai);
        if (vinculoId) qDesmarcar = qDesmarcar.neq(schema.chavePrimaria, vinculoId);
        await qDesmarcar;
      }
    }

    const opVinculo = vinculoId
      ? sb.from(schema.tabela).update(dadosVinculo).eq(schema.chavePrimaria, vinculoId).select()
      : sb.from(schema.tabela).insert([dadosVinculo]).select();

    const { data: vincData, error: vincErr } = await opVinculo;
    if (vincErr) throw vincErr;

    const registroSalvo = vincData?.[0] || null;
    await executarSincroniaDeclarativa(sb, schema, registroSalvo);
    return registroSalvo;
  }

  function resolverFiltroContexto(schema, filtrosAtivos = {}, chavePai = null) {
    const entId = schema.entidadeId || schema.id;
    const entMeta = window.DataCatalog?.obterEntidade?.(entId);
    const bruto = schema.filtroContexto || entMeta?.filtroContexto || '';
    if (!bruto) return { bloqueado: false, filtros: {}, campoFaltante: '' };

    const regras = String(bruto).split(',').map((s) => s.trim()).filter(Boolean);
    const filtrosResolvidos = {};

    for (const regra of regras) {
      const [campo, expr] = regra.split(':').map((s) => s.trim());
      if (!campo) continue;

      let valor = filtrosAtivos?.[campo];
      if ((valor === undefined || valor === null || valor === '') && schema.chaveEstrangeira === campo && chavePai) {
        valor = chavePai;
      }

      if ((valor === undefined || valor === null || valor === '') && expr) {
        if (expr === '$anoAtual') {
          valor = new Date().getFullYear();
        } else if (expr === '$hoje') {
          valor = new Date().toISOString().slice(0, 10);
        } else if (expr.startsWith('$instancia.')) {
          const [instId, prop] = expr.replace('$instancia.', '').split('.');
          valor = window.ScreenBuilderEngine?.instancias?.[instId]?.state?.registroAtivo?.[prop];
        } else {
          valor = expr.replace(/^['"]|['"]$/g, '');
        }
      }

      if (valor === undefined || valor === null || String(valor).trim() === '') {
        return { bloqueado: true, filtros: {}, campoFaltante: campo };
      }

      filtrosResolvidos[campo] = valor;
    }

    return { bloqueado: false, filtros: filtrosResolvidos, campoFaltante: '' };
  }

  function aplicarFiltrosServidor(query, schema, filtros = {}) {
    if (!filtros || typeof filtros !== 'object') return query;
    const entId = schema.entidadeId || schema.id;
    const colsCatalog = window.DataCatalog?.obterEntidade?.(entId)?.colunas || {};

    Object.entries(filtros).forEach(([campoId, valor]) => {
      if (valor === undefined || valor === null || valor === '') return;
      if (typeof valor === 'boolean' && valor === false) return;

      const metaCol = colsCatalog[campoId] || {};
      if (metaCol.relacao || typeof metaCol.calcular === 'function' || metaCol.virtual) return;

      if (typeof valor === 'boolean') {
        query = query.eq(campoId, valor);
      } else if (metaCol.tipo === 'number' || metaCol.tipo === 'date' || Array.isArray(metaCol.opcoes) && metaCol.opcoes.length > 0) {
        query = query.eq(campoId, valor);
      } else {
        const termo = String(valor).trim();
        if (termo) query = query.ilike(campoId, `%${termo}%`);
      }
    });

    return query;
  }


  const SupabaseDataService = {
    async buscar(schema, chavePai, opcoes = {}) {
      const sb = obterCliente();
      const contexto = resolverFiltroContexto(schema, opcoes.filtros || {}, chavePai);

      if (contexto.bloqueado) {
        atualizarStatusFooter(`Aguardando filtro obrigatório (${contexto.campoFaltante}) em ${schema.titulo}`);
        return [];
      }

      const limiteAttr = opcoes.limite ?? schema.limite;
      const semLimite = String(limiteAttr) === '0' || schema.modo === 'arvore';
      const limite = semLimite ? 0 : (limiteAttr !== undefined && limiteAttr !== '' ? Number(limiteAttr) : 500);
      const pagina = Math.max(1, Number(opcoes.pagina) || 1);

      const montarQueryBase = () => {
        let q = sb.from(schema.tabela).select(schema.selectJoin || '*', { count: 'exact' });
        if (schema.mestreId && chavePai) {
          const colunaFiltro = schema.chaveEstrangeira || schema.chavePrimaria;
          q = q.eq(colunaFiltro, chavePai);
        }
        Object.entries(contexto.filtros).forEach(([col, val]) => {
          q = q.eq(col, val);
        });
        if (opcoes.filtrarNoServidor) {
          q = aplicarFiltrosServidor(q, schema, opcoes.filtros);
        }
        return q.order(schema.chavePrimaria, { ascending: true });
      };

      if (limite === 0) {
        const tamanhoLote = 1000;
        let inicio = 0;
        let todosRegistros = [];
        let totalBanco = null;

        while (true) {
          const { data, count, error } = await montarQueryBase().range(inicio, inicio + tamanhoLote - 1);
          if (error) {
            atualizarStatusFooter(`Erro ao ler ${schema.tabela}`, true);
            throw error;
          }
          if (typeof count === 'number') totalBanco = count;
          const lote = data || [];
          todosRegistros = todosRegistros.concat(lote);

          if (lote.length < tamanhoLote || (totalBanco !== null && todosRegistros.length >= totalBanco)) {
            break;
          }
          inicio += tamanhoLote;
        }

        todosRegistros._totalRegistros = totalBanco ?? todosRegistros.length;
        todosRegistros._paginaAtual = 1;
        todosRegistros._limitePagina = 0;

        atualizarStatusFooter(`Supabase sincronizado (${todosRegistros.length} registros) • ${new Date().toLocaleTimeString('pt-BR')}`);
        return todosRegistros;
      }

      const { data, count, error } = await montarQueryBase().range((pagina - 1) * limite, pagina * limite - 1);

      if (error) {
        atualizarStatusFooter(`Erro ao ler ${schema.tabela}`, true);
        throw error;
      }

      const lista = data || [];
      lista._totalRegistros = typeof count === 'number' ? count : lista.length;
      lista._paginaAtual = pagina;
      lista._limitePagina = limite;

      const infoPag = (lista._totalRegistros > lista.length)
        ? ` (${lista.length} de ${lista._totalRegistros})`
        : '';
      atualizarStatusFooter(`Supabase sincronizado${infoPag} • ${new Date().toLocaleTimeString('pt-BR')}`);
      return lista;
    },


    async buscarPorId(schema, id) {
      if (id === null || id === undefined || id === '') return null;
      const sb = obterCliente();
      const { data, error } = await sb
        .from(schema.tabela)
        .select(schema.selectJoin || '*')
        .eq(schema.chavePrimaria, id)
        .maybeSingle();

      if (error) {
        console.warn(`[SupabaseDataService] Falha ao buscar registro único em ${schema.tabela}:`, error);
        return null;
      }

      atualizarStatusFooter(`Linha sincronizada • ${new Date().toLocaleTimeString('pt-BR')}`);
      return data || null;
    },

    async salvar(schema, payload, chavePai, registroAtivo) {
      const sb = obterCliente();
      atualizarStatusFooter('Salvando registro...');

      try {
        const entidadeId = schema.entidadeId || schema.id;
        const regrasRelacionais = window.DataCatalog?.obterEntidade(entidadeId)?.salvamentosRelacionais || [];

        if (regrasRelacionais.length > 0) {
          const salvo = await salvarComRelacoesDeclarativas(sb, schema, regrasRelacionais, payload, chavePai, registroAtivo);
          atualizarStatusFooter(`Registro relacional salvo • ${new Date().toLocaleTimeString('pt-BR')}`);
          return salvo;
        }

        const idAtual = registroAtivo?.[schema.chavePrimaria] || payload?.[schema.chavePrimaria];
        const dadosLimpos = higienizarPayload(schema, payload, chavePai);

        const operacao = idAtual
          ? sb.from(schema.tabela).update(dadosLimpos).eq(schema.chavePrimaria, idAtual).select()
          : sb.from(schema.tabela).insert([dadosLimpos]).select();

        const { data, error } = await operacao;
        if (error) {
          error._nexusContext = {
            tela: schema.titulo || schema.id,
            tabela: schema.tabela,
            operacao: idAtual ? `UPDATE (${schema.chavePrimaria} = ${idAtual})` : 'INSERT',
            payload: dadosLimpos
          };
          throw error;
        }


        const registroSalvo = data?.[0] || null;
        await executarSincroniaDeclarativa(sb, schema, registroSalvo);

        atualizarStatusFooter(`Salvo com sucesso • ${new Date().toLocaleTimeString('pt-BR')}`);
        return registroSalvo;
      } catch (error) {
        atualizarStatusFooter(`Erro ao salvar: ${error.message}`, true);
        throw error;
      }
    },

    async excluir(schema, registro) {
      const id = registro?.[schema.chavePrimaria];
      if (!id) return false;

      const sb = obterCliente();
      atualizarStatusFooter('Excluindo registro...');

      const { error } = await sb.from(schema.tabela).delete().eq(schema.chavePrimaria, id);
      if (error) {
        error._nexusContext = {
          tela: schema.titulo || schema.id,
          tabela: schema.tabela,
          operacao: `DELETE (${schema.chavePrimaria} = ${id})`,
          payload: registro
        };
        atualizarStatusFooter(`Erro ao excluir: ${error.message}`, true);
        throw error;
      }


      const entidadeId = schema.entidadeId || schema.id;
      const regrasRelacionais = window.DataCatalog?.obterEntidade(entidadeId)?.salvamentosRelacionais || [];

      for (const regra of regrasRelacionais) {
        if (!regra.excluirOrfao) continue;
        const fkCol = regra.chaveEstrangeiraVinculo;
        const pkAlvo = regra.chavePrimariaAlvo || 'id';
        const fkVal = registro?.[fkCol] || registro?.[regra.relacao]?.[pkAlvo];
        if (!fkVal) continue;

        const { count } = await sb
          .from(schema.tabela)
          .select(schema.chavePrimaria, { count: 'exact', head: true })
          .eq(fkCol, fkVal);

        if (!count || count === 0) {
          await sb.from(regra.tabelaAlvo).delete().eq(pkAlvo, fkVal);
        }
      }

      atualizarStatusFooter(`Registro removido • ${new Date().toLocaleTimeString('pt-BR')}`);
      return true;
    }
  };

  window.SupabaseDataService = SupabaseDataService;
})(window);
