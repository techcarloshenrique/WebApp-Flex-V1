(function (window) {
  'use strict';

  const ICONES_PADRAO = {
    novo:          '<path d="M12 5v14M5 12h14"/>',
    editar:        '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>',
    excluir:       '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    atualizar:     '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    imprimir:      '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    duplicar:      '<rect x="9" y="9" width="13" height="13"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    salvar_layout: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    resetar_layout:'<polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>'
  };

  const ContextMenuBridge = {
    handlers: {},

    registrarHandler(chaveAcao, fn) {
      if (chaveAcao && typeof fn === 'function') {
        this.handlers[chaveAcao] = fn;
      }
    },

    lerConfigXML(tEl) {
      const ctxEl = tEl?.querySelector(':scope > ContextMenu');
      if (!ctxEl) return null;

      const itens = Array.from(ctxEl.children).map((child) => {
        if (child.tagName === 'Separador') return '|';
        if (child.tagName !== 'Acao') return null;

        const id = child.getAttribute('id');
        return {
          id,
          label: child.getAttribute('label') || id,
          variante: child.getAttribute('variante') || '',
          atalho: child.getAttribute('atalho') || '',
          icone: child.getAttribute('icone') || ICONES_PADRAO[id] || '',
          perfis: child.getAttribute('perfis')
            ? child.getAttribute('perfis').split(',').map((p) => p.trim())
            : null,
          exigeRegistro: child.getAttribute('exigeRegistro') === 'true'
        };
      }).filter(Boolean);

      return {
        alvo: (ctxEl.getAttribute('alvo') || 'linha').toLowerCase(),
        tituloCampo: ctxEl.getAttribute('tituloCampo') || '',
        tituloFixo: ctxEl.getAttribute('titulo') || '',
        itens
      };
    },

    vincularGlobal(catalogoDoc) {
      if (!window.ContextMenuManager) return;

      const globalEl = catalogoDoc?.querySelector('Catalogo > ContextMenuGlobal');
      const cfg = globalEl ? this.lerConfigXML({ querySelector: () => globalEl }) : {
        tituloFixo: 'Nexus ERP',
        itens: [
          { id: 'atualizar_tudo', label: 'Recarregar Tela Atual', icone: ICONES_PADRAO.atualizar },
          { id: 'alternar_sidebar', label: 'Alternar Barra Lateral', icone: '<rect x="3" y="3" width="18" height="18"/><line x1="9" y1="3" x2="9" y2="21"/>' },
          '|',
          { id: 'salvar_layout', label: 'Salvar Posições das Telas', icone: ICONES_PADRAO.salvar_layout },
          { id: 'resetar_layout', label: 'Restaurar Posições Padrão', icone: ICONES_PADRAO.resetar_layout }
        ]
      };

      window.ContextMenuManager.registrar({
        id: 'ctx-global-workspace',
        target: document.body,
        titulo: cfg.tituloFixo || 'Nexus ERP',
        obterContexto: (_alvo, e) => {
          if (e.target.closest('input, textarea, select')) return false;
          if (e.target.closest('[data-has-ctx-menu="true"]')) return false;
          return { alvo: e.target, global: true };
        },
        itens: (ctx) => cfg.itens.map((item) => {
          if (item === '|') return '|';
          return {
            ...item,
            onClick: () => this._executarAcaoGlobal(item.id, ctx)
          };
        })
      });
    },

    async _executarAcaoGlobal(actionId, ctx) {
      if (typeof this.handlers[actionId] === 'function') {
        return await this.handlers[actionId](ctx);
      }
      if (actionId === 'atualizar_tudo') {
        return await window.ScreenBuilderEngine?.navegarParaRotaAtual();
      }
      if (actionId === 'alternar_sidebar') {
        document.getElementById('btn-collapse-sidebar')?.click();
      }
      if (actionId === 'salvar_layout') {
        const jsonSalvo = window.ScreenBuilderEngine?.salvarLayoutAtual();
        console.info('[Nexus ERP] Layout das telas salvo:', jsonSalvo);
      }
      if (actionId === 'resetar_layout') {
        await window.ScreenBuilderEngine?.resetarLayout();
      }
    },

    vincularNaTela(instancia, containerPainel) {
      if (!window.ContextMenuManager || !instancia?.schema?.contextMenu || !containerPainel) return;

      const { schema, state } = instancia;
      const cfg = schema.contextMenu;
      const ehLinha = cfg.alvo === 'linha';

      containerPainel.dataset.hasCtxMenu = 'true';

      window.ContextMenuManager.registrar({
        id: `ctx-screen-${schema.id}`,
        target: containerPainel,
        seletorItem: null,
        titulo: (ctx) => {
          if (cfg.tituloCampo && ctx?.registro?.[cfg.tituloCampo]) {
            return String(ctx.registro[cfg.tituloCampo]);
          }
          return cfg.tituloFixo || schema.titulo;
        },
        obterContexto: (_alvo, e) => {
          if (e.target.closest('input, textarea, select')) return false;
          if (window.ScreenInlineCrud?.estaEditando(schema.id)) return false;

          const tr = e.target.closest('tbody tr[data-idx]');
          const registro = tr ? (state.registros[Number(tr.dataset.idx)] || null) : null;

          if (ehLinha && !registro) {
            e.preventDefault();
            return false;
          }

          return { registro, tr, instancia, schema };
        },
        onBeforeOpen: async ({ registro, tr }) => {
          if (!tr || !registro) return;
          const jaSel = state.registroAtivo?.[schema.chavePrimaria] === registro[schema.chavePrimaria];
          if (!jaSel) {
            state.registroAtivo = registro;
            containerPainel.querySelectorAll('tbody tr').forEach((r) => r.classList.remove('is-selected'));
            tr.classList.add('is-selected');
            instancia._notificarRender(containerPainel);
            await instancia.notificarFilhas(registro[schema.chavePrimaria], !schema.mestreId, false);
          }
        },
        itens: (ctx) => cfg.itens.map((item) => {
          if (item === '|') return '|';
          const semRegistro = !ctx.registro;
          return {
            ...item,
            desabilitado: (item.exigeRegistro || ehLinha) && semRegistro,
            onClick: () => this._executarAcao(item.id, ctx)
          };
        })
      });
    },

    async _executarAcao(actionId, ctx) {
      const { registro, instancia, schema } = ctx;
      const chaveEspecifica = `${schema.id}:${actionId}`;

      if (typeof this.handlers[chaveEspecifica] === 'function') {
        return await this.handlers[chaveEspecifica](ctx);
      }
      if (typeof this.handlers[actionId] === 'function') {
        return await this.handlers[actionId](ctx);
      }
      if (actionId === 'novo') return instancia.novoRegistro();
      if (actionId === 'editar') return instancia.editarRegistro?.();
      if (actionId === 'atualizar') return await instancia.carregarDados(instancia.state.chavePai, false, true);
      if (actionId === 'excluir' && typeof window.ScreenBuilderEngine?.opcoesGlobais?.onExcluir === 'function') {
        return await window.ScreenBuilderEngine.opcoesGlobais.onExcluir(schema, registro);
      }
    }
  };

  window.ContextMenuBridge = ContextMenuBridge;
})(window);
