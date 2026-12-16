(function (window) {
  'use strict';

  const STORAGE_COLS_PREFIX = 'erp_cols_';

  const ToolbarBridge = {
    padroes: {},
    telas: {},
    acoesCustomizadas: {},
    toolbarsPorTela: {},

    async carregarXML(url = 'Toolbar.xml') {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`[ToolbarBridge] Falha ao carregar ${url}`);
      const doc = new DOMParser().parseFromString(await resp.text(), 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('[ToolbarBridge] Erro de sintaxe no XML');

      const lerBloco = (el) => {
        const itens = [];
        Array.from(el.children).forEach((child) => {
          if (child.tagName === 'Separador') {
            itens.push('|');
          } else if (child.tagName === 'Acao') {
            const item = {
              id: child.getAttribute('id'),
              somenteIcone: child.getAttribute('somenteIcone') !== 'false'
            };
            if (child.getAttribute('label')) item.label = child.getAttribute('label');
            if (child.getAttribute('variante')) item.variante = child.getAttribute('variante');
            if (child.getAttribute('perfis')) item.perfis = child.getAttribute('perfis').split(',').map((s) => s.trim());
            item.exigeRegistro = child.getAttribute('exigeRegistro') === 'true';

            const opcoesXml = Array.from(child.querySelectorAll(':scope > Opcao')).map((op) => ({
              label: op.getAttribute('label') || op.textContent.trim(),
              sublabel: op.getAttribute('sublabel') || '',
              valor: op.getAttribute('valor') || op.getAttribute('id') || ''
            }));
            if (opcoesXml.length > 0) item.opcoes = opcoesXml;

            itens.push(item);
          }
        });

        return {
          busca: el.getAttribute('busca') === 'true',
          placeholder: el.getAttribute('placeholder') || 'Pesquisar... (Alt+F)',
          densidade: el.getAttribute('densidade') === 'true',
          itens
        };
      };

      this.padroes = {};
      this.telas = {};
      doc.querySelectorAll('Toolbars > Padrao').forEach((el) => {
        this.padroes[(el.getAttribute('modo') || '').toLowerCase()] = lerBloco(el);
      });
      doc.querySelectorAll('Toolbars > Tela').forEach((el) => {
        this.telas[el.getAttribute('id')] = lerBloco(el);
      });
    },

    registrarHandler(actionId, fn) {
      this.acoesCustomizadas[actionId] = fn;
    },

    alternarEstadoEdicao(schemaId, emEdicao) {
      const tb = this.toolbarsPorTela[schemaId];
      if (!tb || typeof tb.setEstadoBotao !== 'function') return;

      const instancia = window.ScreenBuilderEngine?.instancias?.[schemaId];
      const podeIncluir = instancia?.podeExecutarAcao ? instancia.podeExecutarAcao('incluir') : true;
      const podeEditar = instancia?.podeExecutarAcao ? instancia.podeExecutarAcao('editar') : true;
      const podeExcluir = instancia?.podeExecutarAcao ? instancia.podeExecutarAcao('excluir') : true;
      const temRegistro = Boolean(instancia?.state?.registroAtivo);

      tb.setEstadoBotao('novo', { desabilitado: emEdicao || !podeIncluir });
      tb.setEstadoBotao('duplicar', { desabilitado: emEdicao || !podeIncluir || !temRegistro });
      tb.setEstadoBotao('editar', { desabilitado: emEdicao || !podeEditar || !temRegistro });
      tb.setEstadoBotao('excluir', { desabilitado: emEdicao || !podeExcluir || !temRegistro });
      tb.setEstadoBotao('salvar', { desabilitado: !emEdicao });
      tb.setEstadoBotao('cancelar', { desabilitado: !emEdicao });
    },

    _resolverColunasTabela(schema) {
      if (Array.isArray(schema?.campos) && schema.campos.length > 0) {
        return schema.campos;
      }
      if (window.DataCatalog && schema?.entidadeId) {
        return window.DataCatalog.obterColunas(schema.entidadeId)
          .filter((col) => col.visivel !== false)
          .map((col) => ({ nome: col.id, titulo: col.label }));
      }
      return [];
    },

    _obterColunasOcultas(schemaId) {
      try {
        const salvo = JSON.parse(localStorage.getItem(`${STORAGE_COLS_PREFIX}${schemaId}`) || '[]');
        return Array.isArray(salvo) ? salvo : [];
      } catch {
        return [];
      }
    },

    _salvarColunasOcultas(schemaId, ocultas) {
      localStorage.setItem(`${STORAGE_COLS_PREFIX}${schemaId}`, JSON.stringify(ocultas));
    },

    aplicarVisibilidadeColunas(schema) {
      if (!schema || schema.modo !== 'lista') return;
      const pane = document.querySelector(`[data-screen-id="${schema.id}"]`);
      const table = pane?.querySelector('.nexus-table');
      if (!table) return;

      const colunas = this._resolverColunasTabela(schema);
      const ocultas = new Set(this._obterColunasOcultas(schema.id));
      const visiveisCount = Math.max(1, colunas.length - ocultas.size);

      table.querySelectorAll('thead th:not(.nexus-row-header)').forEach((th, idx) => {
        const campo = colunas[idx];
        th.style.display = (campo && ocultas.has(campo.nome)) ? 'none' : '';
      });

      table.querySelectorAll('tbody tr').forEach((tr) => {
        const tdEmpty = tr.querySelector('.nexus-td-empty');
        if (tdEmpty) {
          tdEmpty.colSpan = visiveisCount;
          return;
        }
        tr.querySelectorAll('td:not(.nexus-row-header)').forEach((td, idx) => {
          const campo = colunas[idx];
          td.style.display = (campo && ocultas.has(campo.nome)) ? 'none' : '';
        });
      });

      // Sincroniza ordem e visibilidade da FilterBar com as colunas visíveis da tabela
      const fbInst = window.FilterBarManager?.obter(`fb-${schema.id}`);
      if (fbInst && typeof fbInst.sincronizarOrdem === 'function') {
        const ordemVisiveis = colunas
          .filter((c) => !ocultas.has(c.nome))
          .map((c) => c.nome);
        fbInst.sincronizarOrdem(ordemVisiveis);
      }
    },
    _criarOpcoesColunas(schema) {
      const colunas = this._resolverColunasTabela(schema);
      const ocultas = new Set(this._obterColunasOcultas(schema.id));

      return colunas.map((campo) => ({
        label: campo.titulo || campo.nome,
        valor: campo.nome,
        checked: !ocultas.has(campo.nome),
        permanecerAberto: true,
        onClick: (nomeCol, _tbInst, itemBtn) => {
          const atuais = new Set(this._obterColunasOcultas(schema.id));
          if (atuais.has(nomeCol)) {
            atuais.delete(nomeCol);
            itemBtn?.classList.add('is-checked');
          } else {
            if (colunas.length - atuais.size <= 1) return;
            atuais.add(nomeCol);
            itemBtn?.classList.remove('is-checked');
          }
          this._salvarColunasOcultas(schema.id, Array.from(atuais));
          this.aplicarVisibilidadeColunas(schema);
        }
      }));
    },

    montarNaTela(instancia, slotToolbar) {
      if (!window.ToolbarManager || !slotToolbar || !instancia) return null;

      const { schema, state } = instancia;
      const cfg = this.telas[schema.id] || this.padroes[schema.modo] || { itens: [] };
      const bloqueado = Boolean(schema.mestreId && !state.chavePai);
      const temRegistro = Boolean(state.registroAtivo?.[schema.chavePrimaria]);
      const emEdicaoInline = Boolean(window.ScreenInlineCrud?.estaEditando(schema.id));

      const itensBase = [...cfg.itens];
      if (schema.filtros && !itensBase.some((i) => i && i.id === 'filtrar')) {
        itensBase.push('|', {
          id: 'filtrar',
          label: 'Filtros',
          variante: 'ghost',
          somenteIcone: true,
          icone: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>'
        });
      }

      const mapaPermissaoAcao = {
        novo: 'incluir',
        duplicar: 'incluir',
        editar: 'editar',
        excluir: 'excluir'
      };

      const acoesMapeadas = itensBase.map((item) => {
        if (item === '|') return '|';
        let desabilitado = (bloqueado && item.id !== 'atualizar') || (item.exigeRegistro && !temRegistro);

        const acaoPerm = mapaPermissaoAcao[item.id];
        if (!desabilitado && acaoPerm && typeof instancia.podeExecutarAcao === 'function') {
          if (!instancia.podeExecutarAcao(acaoPerm)) {
            desabilitado = true;
          }
        }

        if (schema.modo === 'lista') {
          if (item.id === 'salvar' || item.id === 'cancelar') desabilitado = !emEdicaoInline;
          if (emEdicaoInline && ['novo', 'duplicar', 'editar', 'excluir'].includes(item.id)) desabilitado = true;
          if (item.id === 'colunas' || item.id === 'filtrar') desabilitado = false;
        }

        if (item.id === 'colunas' && schema.modo === 'lista') {
          return {
            ...item,
            desabilitado,
            permanecerAberto: true,
            opcoes: this._criarOpcoesColunas(schema)
          };
        }

        return {
          ...item,
          desabilitado,
          onClick: async (arg1, tbInst) => {
            if (typeof this.acoesCustomizadas[item.id] === 'function') {
              return await this.acoesCustomizadas[item.id](instancia, tbInst, arg1);
            }
            if (item.id === 'novo') return instancia.novoRegistro();
            if (item.id === 'duplicar') return instancia.duplicarRegistro?.();
            if (item.id === 'editar') return instancia.editarRegistro?.();
            if (item.id === 'salvar') return await instancia.salvarFormulario();
            if (item.id === 'cancelar') return instancia.cancelarEdicao?.();
            if (item.id === 'filtrar') {
              return window.FilterBarManager?.obter(`fb-${schema.id}`)?.alternarVisibilidade();
            }
            if (item.id === 'atualizar') return await instancia.carregarDados(state.chavePai, false, true);
            if (item.id === 'excluir' && typeof window.ScreenBuilderEngine?.opcoesGlobais?.onExcluir === 'function') {
              if (typeof instancia.podeExecutarAcao === 'function' && !instancia.podeExecutarAcao('excluir')) {
                return null;
              }
              const res = await window.ScreenBuilderEngine.opcoesGlobais.onExcluir(schema, state.registroAtivo);
              const alvos = window.DataCatalog?.obterAlvosRefresh?.(schema.entidadeId || schema.id) || [];
              alvos.forEach((recurso) => {
                document.dispatchEvent(new CustomEvent('nexus:grid-refresh', { detail: { recurso, manterSelecao: true } }));
              });
              return res;
            }
          }
        };
      });

      const opcoesToolbar = {
        id: `tb-${schema.id}`,
        modo: 'bloco',
        contexto: schema.modo,
        ativarAtalhos: !schema.mestreId,
        seletorDensidade: cfg.densidade,
        acoes: acoesMapeadas
      };

      if (cfg.busca) {
        opcoesToolbar.busca = {
          placeholder: cfg.placeholder,
          debounce: 300,
          onSearch: (termo) => this._filtrarTabelaLocal(instancia, termo)
        };
      }

      const tb = window.ToolbarManager.criar(slotToolbar, opcoesToolbar);
      this.toolbarsPorTela[schema.id] = tb;

      const fbInst = window.FilterBarManager?.obter(`fb-${schema.id}`);
      if (fbInst) {
        fbInst.vincularToolbar(tb);
        if (fbInst.contarAtivos() > 0 && JSON.stringify(state.filtrosAtivos) !== JSON.stringify(fbInst.obterValores())) {
          fbInst.aplicar();
        }
      }

      this.aplicarVisibilidadeColunas(schema);
      this._vincularPerdaDeFocoLinha(instancia);

      slotToolbar.closest('.nexus-master-pane')?.addEventListener('pointerdown', () => tb?.ativarAtalhos());
      return tb;
    },

    _filtrarTabelaLocal(instancia, termo) {
      const pane = document.querySelector(`[data-screen-id="${instancia.schema.id}"]`);
      const linhas = pane?.querySelectorAll('tbody tr[data-idx]');
      if (!linhas) return;

      const q = termo.toLowerCase();
      let visiveis = 0;

      linhas.forEach((tr) => {
        const match = tr.textContent.toLowerCase().includes(q);
        tr.style.display = match ? '' : 'none';
        if (match) visiveis++;
      });

      const tabBtn = pane.querySelector('.nexus-self-tab-bar .nexus-tab-btn.is-active')
        || document.querySelector(`.nexus-tab-btn[data-target="${instancia.schema.id}"]`);
      const badge = tabBtn?.querySelector('.nexus-tab-count');

      if (badge) {
        badge.textContent = q ? `${visiveis}/${linhas.length}` : String(linhas.length);
      }
    },

    _vincularPerdaDeFocoLinha(instancia) {
      if (instancia?.schema?.modo !== 'lista' || this._focoLinhaVinculado) return;
      this._focoLinhaVinculado = true;

      document.addEventListener('pointerdown', (e) => {
        if (
          e.target.closest('.nexus-table tbody tr[data-idx]') ||
          e.target.closest('.nexus-toolbar') ||
          e.target.closest('.nexus-tb__menu') ||
          e.target.closest('.nexus-filterbar') ||
          e.target.closest('.nexus-nested-drawer') ||
          e.target.closest('.nexus-form-modal-overlay')
        ) {
          return;
        }

        if (window.FormModalEngine?.estaAberto?.()) return;

        Object.values(window.ScreenBuilderEngine?.instancias || {}).forEach((inst) => {
          if (inst.schema?.modo !== 'lista') return;
          if (window.ScreenInlineCrud?.estaEditando(inst.schema.id)) return;
          if (inst.state?.registroAtivo) {
            inst.deselecionarRegistro?.();
          }
        });
      });

      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (window.FormModalEngine?.estaAberto?.()) return;

        Object.values(window.ScreenBuilderEngine?.instancias || {}).forEach((inst) => {
          if (inst.schema?.modo !== 'lista') return;

          if (window.ScreenInlineCrud?.estaEditando(inst.schema.id)) {
            e.preventDefault();
            inst.cancelarEdicao?.();
            return;
          }

          if (inst.state?.registroAtivo) {
            inst.deselecionarRegistro?.();
          }
        });
      }, true);
    }
  };

  window.ToolbarBridge = ToolbarBridge;
})(window);
