(function (window) {
  'use strict';

  const STORAGE_COLS_PREFIX = 'erp_cols_';
  const ACOES_CONTEXTUAIS_LINHA = ['duplicar', 'editar', 'salvar', 'cancelar', 'excluir'];

  const ToolbarBridge = {
    padroes: {},
    telas: {},
    acoesCustomizadas: {},
    toolbarsPorTela: {},
    _gruposArvoreAbertos: new Set(),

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

    _sincronizarVisibilidadeAcoes(tb, instancia, emEdicao) {
      if (!tb || typeof tb.setEstadoBotao !== 'function' || !instancia) return;
      const { schema, state } = instancia;
      const ehGradeOuArvore = schema.modo === 'lista' || schema.modo === 'arvore';

      const podeIncluir = instancia.podeExecutarAcao ? instancia.podeExecutarAcao('incluir') : true;
      const podeEditar = instancia.podeExecutarAcao ? instancia.podeExecutarAcao('editar') : true;
      const podeExcluir = instancia.podeExecutarAcao ? instancia.podeExecutarAcao('excluir') : true;
      const temRegistro = Boolean(state?.registroAtivo?.[schema.chavePrimaria]);

      if (ehGradeOuArvore) {
        const mostrarNavegacao = temRegistro && !emEdicao;
        const mostrarEdicao = emEdicao;

        tb.setEstadoBotao('novo', { visivel: true, desabilitado: emEdicao || !podeIncluir });
        tb.setEstadoBotao('duplicar', { visivel: mostrarNavegacao && podeIncluir, desabilitado: !mostrarNavegacao || !podeIncluir });
        tb.setEstadoBotao('editar', { visivel: mostrarNavegacao && podeEditar, desabilitado: !mostrarNavegacao || !podeEditar });
        tb.setEstadoBotao('excluir', { visivel: mostrarNavegacao && podeExcluir, desabilitado: !mostrarNavegacao || !podeExcluir });
        tb.setEstadoBotao('salvar', { visivel: mostrarEdicao, desabilitado: !mostrarEdicao });
        tb.setEstadoBotao('cancelar', { visivel: mostrarEdicao, desabilitado: !mostrarEdicao });
      } else {
        tb.setEstadoBotao('novo', { visivel: true, desabilitado: emEdicao || !podeIncluir });
        tb.setEstadoBotao('duplicar', { visivel: true, desabilitado: emEdicao || !podeIncluir || !temRegistro });
        tb.setEstadoBotao('editar', { visivel: true, desabilitado: emEdicao || !podeEditar || !temRegistro });
        tb.setEstadoBotao('excluir', { visivel: true, desabilitado: emEdicao || !podeExcluir || !temRegistro });
        tb.setEstadoBotao('salvar', { visivel: true, desabilitado: !emEdicao });
        tb.setEstadoBotao('cancelar', { visivel: true, desabilitado: !emEdicao });
      }
    },

    alternarEstadoEdicao(schemaId, emEdicao) {
      const tb = this.toolbarsPorTela[schemaId];
      const instancia = window.ScreenBuilderEngine?.instancias?.[schemaId];
      if (!tb || !instancia) return;
      this._sincronizarVisibilidadeAcoes(tb, instancia, Boolean(emEdicao));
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
      if (!schema || (schema.modo !== 'lista' && schema.modo !== 'arvore')) return;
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
      const ehModoArvore = schema.modo === 'arvore';
      const modoBase = ehModoArvore ? 'lista' : schema.modo;
      const cfg = this.telas[schema.id] || this.padroes[schema.modo] || this.padroes[modoBase] || { itens: [] };
      const bloqueado = Boolean(schema.mestreId && !state.chavePai);
      const temRegistro = Boolean(state.registroAtivo?.[schema.chavePrimaria]);
      const temPendenciaArvore = Boolean(ehModoArvore && window.TreeMenuRenderer?.temAlteracoesPendentes?.(schema.id));
      const emEdicaoInline = Boolean(window.ScreenInlineCrud?.estaEditando(schema.id) || temPendenciaArvore);

      const itensBrutos = Array.isArray(cfg.itens) ? [...cfg.itens] : [];

      let itemAtualizar = itensBrutos.find((i) => i && typeof i === 'object' && i.id === 'atualizar');
      if (!itemAtualizar) {
        itemAtualizar = { id: 'atualizar', label: 'Atualizar', variante: 'ghost', somenteIcone: true };
      }

      const itensSemAtualizar = [];
      itensBrutos.forEach((it) => {
        if (it && typeof it === 'object' && it.id === 'atualizar') return;
        if (it === '|' && (itensSemAtualizar.length === 0 || itensSemAtualizar[itensSemAtualizar.length - 1] === '|')) return;
        itensSemAtualizar.push(it);
      });

      // Insere um separador ('|') logo após "Atualizar" (entre "Atualizar" e "Novo")
      const itensBase = itensSemAtualizar.length > 0
        ? [itemAtualizar, '|', ...itensSemAtualizar]
        : [itemAtualizar];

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

        if (schema.modo === 'lista' || ehModoArvore) {
          if (item.id === 'salvar' || item.id === 'cancelar') desabilitado = !emEdicaoInline;
          if (emEdicaoInline && ['novo', 'duplicar', 'editar', 'excluir'].includes(item.id)) desabilitado = true;
          if (item.id === 'colunas' || item.id === 'filtrar') desabilitado = false;
        }
        if (item.id === 'colunas' && (schema.modo === 'lista' || ehModoArvore)) {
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
      if (ehModoArvore && tb) {
        const actionsEl = tb.el?.querySelector('.nexus-tb__actions');
        if (actionsEl) {
          try { localStorage.removeItem(`nexus_tb_tree_open_${schema.id}`); } catch (_) {}
          let grupoAberto = this._gruposArvoreAbertos.has(schema.id);
          const ehClassico = document.documentElement.dataset.uiTheme === 'classico';

          const semRegistros = !Array.isArray(state.registros) || state.registros.length === 0;
          const regAtivo = state.registroAtivo;
          const idAtivo = regAtivo?.[schema.chavePrimaria];
          const infoNo = idAtivo && window.TreeMenuRenderer?.obterInfoNo
            ? window.TreeMenuRenderer.obterInfoNo(instancia, idAtivo)
            : null;

          const ehGrupoAtivo = Boolean(infoNo?._ehGrupo);
          const podeSubir = Boolean(infoNo?._irmaoAnterior);
          const podeDescer = Boolean(infoNo?._irmaoProximo);
          const podeMoverEsquerda = Boolean(infoNo && infoNo.grupo_superior);
          const irmaoAcima = infoNo?._irmaoAnterior;
          const podeMoverDireita = Boolean(
            infoNo &&
            irmaoAcima &&
            (String(irmaoAcima.nivel_arvore || '').toLowerCase() === 'grupo' || irmaoAcima._ehGrupo)
          );

          const grupoWrap = document.createElement('div');
          grupoWrap.className = 'nexus-tb__tree-group';
          grupoWrap.style.cssText = 'display:inline-flex;align-items:center;gap:4px;flex-shrink:0;';

          const subBotoesWrap = document.createElement('div');
          subBotoesWrap.className = 'nexus-tb__tree-items';
          subBotoesWrap.style.cssText = `display:${grupoAberto ? 'inline-flex' : 'none'};align-items:center;gap:2px;padding:0 4px;border-radius:6px;background:rgba(148,163,184,0.10);`;

          const rxAttr = ehClassico ? '' : ' rx="1"';
          const strokeTree = ehClassico ? '2' : '2.2';
          const svgArvorePaths = `
            <rect x="2" y="3" width="4" height="4"${rxAttr} fill="currentColor" stroke="none"/>
            <line x1="9" y1="5" x2="22" y2="5" stroke-width="${strokeTree}"/>
            <path d="M4 7v12h3" fill="none" stroke-width="2"/>
            <line x1="4" y1="12" x2="7" y2="12" stroke-width="2"/>
            <rect x="7" y="10" width="4" height="4"${rxAttr} fill="currentColor" stroke="none"/>
            <line x1="14" y1="12" x2="22" y2="12" stroke-width="${strokeTree}"/>
            <rect x="7" y="17" width="4" height="4"${rxAttr} fill="currentColor" stroke="none"/>
            <line x1="14" y1="19" x2="22" y2="19" stroke-width="${strokeTree}"/>
          `;

          const btnToggleArvore = document.createElement('button');
          btnToggleArvore.type = 'button';
          btnToggleArvore.className = `nexus-tb__btn nexus-tb__btn--${grupoAberto ? 'primary' : 'ghost'}`;
          btnToggleArvore.dataset.action = 'arvore';
          btnToggleArvore.setAttribute('aria-pressed', grupoAberto ? 'true' : 'false');
          btnToggleArvore.title = grupoAberto ? 'Recolher ferramentas da árvore' : 'Expandir ferramentas da árvore';
          btnToggleArvore.setAttribute('aria-label', btnToggleArvore.title);
          btnToggleArvore.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svgArvorePaths}</svg>`;

          btnToggleArvore.addEventListener('click', (e) => {
            e.stopPropagation();
            grupoAberto = !grupoAberto;
            if (grupoAberto) this._gruposArvoreAbertos.add(schema.id);
            else this._gruposArvoreAbertos.delete(schema.id);

            subBotoesWrap.style.display = grupoAberto ? 'inline-flex' : 'none';
            btnToggleArvore.className = `nexus-tb__btn nexus-tb__btn--${grupoAberto ? 'primary' : 'ghost'}`;
            btnToggleArvore.setAttribute('aria-pressed', grupoAberto ? 'true' : 'false');
            btnToggleArvore.title = grupoAberto ? 'Recolher ferramentas da árvore' : 'Expandir ferramentas da árvore';
            btnToggleArvore.setAttribute('aria-label', btnToggleArvore.title);
            tb.el?.querySelector('.nexus-tb__scroller')?.dispatchEvent(new Event('scroll'));
          });

          const obterSvgToggleExpandir = (expandido) => {
            if (expandido) {
              return ehClassico
                ? '<rect x="3" y="3" width="18" height="18"/><line x1="7" y1="12" x2="17" y2="12"/>'
                : '<rect x="3" y="3" width="18" height="18" rx="3"/><line x1="8" y1="12" x2="16" y2="12"/>';
            }
            return ehClassico
              ? '<rect x="3" y="3" width="18" height="18"/><line x1="12" y1="7" x2="12" y2="17"/><line x1="7" y1="12" x2="17" y2="12"/>'
              : '<rect x="3" y="3" width="18" height="18" rx="3"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/>';
          };

          const todoExpandidoInicial = Boolean(window.TreeMenuRenderer?.estaTodoExpandido?.(instancia));

          const acoesArvore = [
            {
              id: 'adicionar_subitem',
              label: 'Adicionar Subitem',
              icone: ehClassico
                ? '<path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7V4z"/>'
                : '<path d="M9 18l6-6-6-6"/><path d="M12 5v14M5 12h14"/>',
              desabilitado: bloqueado || !ehGrupoAtivo,
              onClick: () => window.TreeMenuRenderer?.adicionarSubitemAtivo?.(instancia)
            },
            {
              id: 'alternar_expandir_recolher',
              label: todoExpandidoInicial ? 'Recolher Tudo (-)' : 'Expandir Tudo (+)',
              icone: obterSvgToggleExpandir(todoExpandidoInicial),
              toggleAtivo: todoExpandidoInicial,
              desabilitado: bloqueado || semRegistros,
              onClick: (_e, btnEl) => {
                const novoEstado = Boolean(window.TreeMenuRenderer?.alternarExpandirRecolher?.(instancia));
                const novoLabel = novoEstado ? 'Recolher Tudo (-)' : 'Expandir Tudo (+)';
                btnEl.title = novoLabel;
                btnEl.setAttribute('aria-label', novoLabel);
                btnEl.setAttribute('aria-pressed', novoEstado ? 'true' : 'false');
                const svg = btnEl.querySelector('svg');
                if (svg) svg.innerHTML = obterSvgToggleExpandir(novoEstado);
              }
            },
            {
              id: 'mover_esquerda',
              label: 'Mover para Esquerda (Promover)',
              icone: ehClassico
                ? '<polygon points="16 5 6 12 16 19"/>'
                : '<polyline points="15 18 9 12 15 6"/>',
              desabilitado: bloqueado || !podeMoverEsquerda,
              onClick: () => window.TreeMenuRenderer?.moverEsquerda?.(instancia, idAtivo)
            },
            {
              id: 'mover_direita',
              label: 'Mover para Direita (Recuar)',
              icone: ehClassico
                ? '<polygon points="8 5 18 12 8 19"/>'
                : '<polyline points="9 18 15 12 9 6"/>',
              desabilitado: bloqueado || !podeMoverDireita,
              onClick: () => window.TreeMenuRenderer?.moverDireita?.(instancia, idAtivo)
            },
            {
              id: 'mover_cima',
              label: 'Mover Acima',
              icone: ehClassico
                ? '<polygon points="12 6 5 16 19 16"/>'
                : '<polyline points="18 15 12 9 6 15"/>',
              desabilitado: bloqueado || !podeSubir,
              onClick: () => window.TreeMenuRenderer?.moverNo?.(instancia, idAtivo, 'up')
            },
            {
              id: 'mover_baixo',
              label: 'Mover Abaixo',
              icone: ehClassico
                ? '<polygon points="12 18 5 8 19 8"/>'
                : '<polyline points="6 9 12 15 18 9"/>',
              desabilitado: bloqueado || !podeDescer,
              onClick: () => window.TreeMenuRenderer?.moverNo?.(instancia, idAtivo, 'down')
            }
          ];
          acoesArvore.forEach((def) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'nexus-tb__btn nexus-tb__btn--ghost';
            b.dataset.action = def.id;
            b.title = def.label;
            b.setAttribute('aria-label', def.label);
            if (typeof def.toggleAtivo === 'boolean') {
              b.setAttribute('aria-pressed', def.toggleAtivo ? 'true' : 'false');
            }
            b.disabled = Boolean(def.desabilitado);
            b.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${def.icone}</svg>`;
            b.addEventListener('click', (e) => {
              e.stopPropagation();
              if (!b.disabled) def.onClick(e, b);
            });
            subBotoesWrap.appendChild(b);
          });

          const divisor = document.createElement('span');
          divisor.className = 'nexus-tb__divider';

          grupoWrap.appendChild(btnToggleArvore);
          grupoWrap.appendChild(subBotoesWrap);
          grupoWrap.appendChild(divisor);

          actionsEl.insertBefore(grupoWrap, actionsEl.firstChild);
          const btnAtualizar = actionsEl.querySelector('[data-action="atualizar"]');
          if (btnAtualizar) {
            const wrapperAtualizar = btnAtualizar.closest('.nexus-tb__dropdown') || btnAtualizar;
            grupoWrap.insertAdjacentElement('afterend', wrapperAtualizar);
          }

          tb.el?.querySelector('.nexus-tb__scroller')?.dispatchEvent(new Event('scroll'));
        }
      }

      // Garante ocultação/exibição imediata dos botões contextuais (duplicar, editar, salvar, cancelar, excluir)
      this._sincronizarVisibilidadeAcoes(tb, instancia, emEdicaoInline);

      this.aplicarVisibilidadeColunas(schema);
      this._vincularPerdaDeFocoLinha(instancia);

      slotToolbar.closest('.nexus-master-pane')?.addEventListener('pointerdown', () => tb?.ativarAtalhos());
      return tb;
    },

    _filtrarTabelaLocal(instancia, termo) {
      const pane = document.querySelector(`[data-screen-id="${instancia.schema.id}"]`);
      const seletorItens = instancia.schema.modo === 'arvore' ? '.nexus-tree-row[data-node-id]' : 'tbody tr[data-idx]';
      const linhas = pane?.querySelectorAll(seletorItens);
      if (!linhas) return;

      const q = termo.toLowerCase();
      let visiveis = 0;

      linhas.forEach((el) => {
        const match = el.textContent.toLowerCase().includes(q);
        el.style.display = match ? '' : 'none';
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
      const modoSuportado = (m) => m === 'lista' || m === 'arvore';
      if (!modoSuportado(instancia?.schema?.modo) || this._focoLinhaVinculado) return;
      this._focoLinhaVinculado = true;

      document.addEventListener('pointerdown', (e) => {
        if (
          e.target.closest('.nexus-table tbody tr[data-idx]') ||
          e.target.closest('.nexus-tree-row[data-node-id]') ||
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
          if (!modoSuportado(inst.schema?.modo)) return;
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
          if (!modoSuportado(inst.schema?.modo)) return;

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
