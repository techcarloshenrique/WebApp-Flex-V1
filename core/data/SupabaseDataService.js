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

  function higienizarPayload(schema, payload, chavePai) {
    const dados = { ...payload };
    const entidadeId = schema.entidadeId || schema.id;
    const colsCatalog = window.DataCatalog?.obterColunas?.(entidadeId) || [];

    const camposValidos = colsCatalog.length > 0
      ? new Set(colsCatalog.filter((c) => !c.relacao && typeof c.calcular !== 'function').map((c) => c.id))
      : new Set(schema.campos.filter((c) => !c.relacao && !c.virtual).map((c) => c.nome));

    Object.keys(dados).forEach((k) => {
      if (!camposValidos.has(k) && k !== schema.chaveEstrangeira) {
        delete dados[k];
      } else if (dados[k] === '') {
        dados[k] = null;
      } else if (dados[k] === 'Sim') {
        dados[k] = true;
      } else if (dados[k] === 'Não') {
        dados[k] = false;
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

  async function salvarEnderecoRelacional(sb, schema, payload, chavePai, registroAtivo) {
    const CAMPOS_ENDERECO = ['logradouro', 'numero', 'bairro', 'cidade', 'uf', 'cep', 'zona'];
    const dadosEndereco = {};
    CAMPOS_ENDERECO.forEach((campo) => {
      if (payload[campo] !== undefined) {
        dadosEndereco[campo] = payload[campo] === '' ? null : payload[campo];
      }
    });

    const enderecoIdExistente = registroAtivo?.endereco_id || registroAtivo?.enderecos?.id || null;
    const opEndereco = enderecoIdExistente
      ? sb.from('enderecos').update(dadosEndereco).eq('id', enderecoIdExistente).select()
      : sb.from('enderecos').insert([dadosEndereco]).select();

    const { data: endData, error: endErr } = await opEndereco;
    if (endErr) throw endErr;

    const enderecoId = endData?.[0]?.id || enderecoIdExistente;
    const dadosVinculo = higienizarPayload(schema, payload, chavePai);
    dadosVinculo.endereco_id = enderecoId;

    const vinculoId = registroAtivo?.[schema.chavePrimaria] || payload?.[schema.chavePrimaria];
    const opVinculo = vinculoId
      ? sb.from('alunos_enderecos').update(dadosVinculo).eq('id', vinculoId).select()
      : sb.from('alunos_enderecos').insert([dadosVinculo]).select();

    const { data: vincData, error: vincErr } = await opVinculo;
    if (vincErr) throw vincErr;

    return vincData?.[0] || null;
  }

  const SupabaseDataService = {
    async buscar(schema, chavePai, opcoes = null) {
      const sb = obterCliente();
      const usaPaginacao = opcoes && typeof opcoes.offset === 'number' && typeof opcoes.limit === 'number';

      let selectStr = schema.selectJoin || '*';
      const filtrosAtivos = opcoes?.filtros ? Object.entries(opcoes.filtros).filter(([, val]) =>
        val !== '' && val !== null && val !== undefined && val !== false
      ) : [];

      const entMeta = window.DataCatalog?.obterEntidade?.(schema.entidadeId || schema.id);
      const colsCatalog = entMeta?.colunas || {};

      // Se houver filtro em tabela relacionada (ex: relacao="enturmacao"), força "!inner" no selectJoin
      if (filtrosAtivos.length > 0 && selectStr !== '*') {
        const relacoesFiltradas = new Set();
        filtrosAtivos.forEach(([campoId]) => {
          const metaCol = colsCatalog[campoId] || {};
          if (metaCol.relacao) {
            const raizRel = metaCol.relacao.split('.')[0];
            relacoesFiltradas.add(raizRel);
          }
        });
        relacoesFiltradas.forEach((rel) => {
          const regex = new RegExp(`\\b${rel}\\s*\\(`, 'g');
          selectStr = selectStr.replace(regex, `${rel}!inner(`);
        });
      }

      let query = sb.from(schema.tabela).select(
        selectStr,
        usaPaginacao ? { count: 'exact' } : undefined
      );

      if (schema.mestreId && chavePai) {
        const colunaFiltro = schema.chaveEstrangeira || schema.chavePrimaria;
        query = query.eq(colunaFiltro, chavePai);
      }

      // Aplica filtros no servidor (Supabase)
      if (filtrosAtivos.length > 0) {
        filtrosAtivos.forEach(([campoId, val]) => {
          const metaCol = colsCatalog[campoId] || {};
          if (typeof metaCol.calcular === 'function') return;

          const colunaDb = metaCol.relacao
            ? `${metaCol.relacao}.${metaCol.campoDestino || campoId}`
            : campoId;

          if (typeof val === 'boolean') {
            query = query.eq(colunaDb, val);
          } else if (metaCol.tipo === 'lookup' || metaCol.lookupEntidade || metaCol.tipo === 'date') {
            query = query.eq(colunaDb, val);
          } else if (Array.isArray(metaCol.opcoes) && metaCol.opcoes.length > 0) {
            // Ignora diferença entre 'Manhã' e 'MANHÃ'
            query = query.ilike(colunaDb, String(val).trim());
          } else {
            query = query.ilike(colunaDb, `%${String(val).trim()}%`);
          }

        });
      }

      query = query.order(schema.chavePrimaria, { ascending: true });

      if (usaPaginacao) {
        query = query.range(opcoes.offset, opcoes.offset + opcoes.limit - 1);
      }

      if (opcoes?.signal) {
        query = query.abortSignal(opcoes.signal);
      }

      const { data, count, error } = await query;

      if (error) {
        if (opcoes?.signal?.aborted || error.name === 'AbortError' || String(error.message).includes('AbortError')) {
          const abortErr = new Error('AbortError');
          abortErr.name = 'AbortError';
          throw abortErr;
        }
        atualizarStatusFooter(`Erro ao ler ${schema.tabela}`, true);
        throw error;
      }

      atualizarStatusFooter(`Supabase sincronizado • ${new Date().toLocaleTimeString('pt-BR')}`);

      if (usaPaginacao) {
        return {
          registros: data || [],
          total: typeof count === 'number' ? count : (data?.length || 0)
        };
      }

      return data || [];
    },




    async salvar(schema, payload, chavePai, registroAtivo) {
      const sb = obterCliente();
      atualizarStatusFooter('Salvando registro...');

      try {
        if (schema.tabela === 'alunos_enderecos') {
          const salvo = await salvarEnderecoRelacional(sb, schema, payload, chavePai, registroAtivo);
          atualizarStatusFooter(`Endereço salvo • ${new Date().toLocaleTimeString('pt-BR')}`);
          return salvo;
        }

        const idAtual = registroAtivo?.[schema.chavePrimaria] || payload?.[schema.chavePrimaria];
        const dadosLimpos = higienizarPayload(schema, payload, chavePai);

        const operacao = idAtual
          ? sb.from(schema.tabela).update(dadosLimpos).eq(schema.chavePrimaria, idAtual).select()
          : sb.from(schema.tabela).insert([dadosLimpos]).select();

        const { data, error } = await operacao;
        if (error) throw error;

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
        atualizarStatusFooter(`Erro ao excluir: ${error.message}`, true);
        throw error;
      }

      if (schema.tabela === 'alunos_enderecos' && registro.endereco_id) {
        await sb.from('enderecos').delete().eq('id', registro.endereco_id);
      }

      atualizarStatusFooter(`Registro removido • ${new Date().toLocaleTimeString('pt-BR')}`);
      return true;
    }
  };

  window.SupabaseDataService = SupabaseDataService;
})(window);
