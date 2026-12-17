(function (window) {
  'use strict';

  const KEY_COLLAPSED = 'nexus_erp_sidebar_collapsed';
  const KEY_MENU_LAYOUT = 'nexus_menu_layout_v1';
  const btnCollapse = document.getElementById('btn-collapse-sidebar');

  const svgWrap = (paths) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

  const mapaIcones = {
    users: svgWrap('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
    'id-card': svgWrap('<rect width="18" height="14" x="3" y="5" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M15 10h3M15 14h3M6 16c.6-1.5 1.8-2 3-2s2.4.5 3 2"/>'),
    'calendar-check': svgWrap('<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M9 16l2 2 4-4"/>'),
    'alert-triangle': svgWrap('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>'),
    'message-square': svgWrap('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
    building: svgWrap('<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01"/>'),
    shield: svgWrap('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
    settings: svgWrap('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
    activity: svgWrap('<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>'),
    default: svgWrap('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>')
  };

  let _ultimoMenuCarregado = null;

  function obterLayoutMenuPreferido(layoutFallback = 'sidebar') {
    const salvo = localStorage.getItem(KEY_MENU_LAYOUT);
    if (salvo === 'topbar' || salvo === 'sidebar') return salvo;
    return (layoutFallback === 'topbar' || layoutFallback === 'horizontal') ? 'topbar' : 'sidebar';
  }

  function atualizarBotaoLayoutFooter(layout) {
    const btn = document.getElementById('nexus-btn-toggle-menu-layout');
    if (btn) {
      btn.textContent = layout === 'topbar' ? 'Menu: Topo' : 'Menu: Lateral';
      btn.title = 'Alternar orientação do menu (Lateral / Topo)';
    }
  }

  function instalarBotaoLayoutNoFooter() {
    const footerRight = document.querySelector('.nexus-footer-right');
    if (!footerRight || document.getElementById('nexus-btn-toggle-menu-layout')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'nexus-btn-toggle-menu-layout';
    btn.className = 'nexus-footer-theme-btn';
    btn.addEventListener('click', () => {
      window.NexusMenuLayout?.alternar();
    });

    const sep = document.createElement('span');
    sep.className = 'nexus-footer-sep';
    sep.textContent = '|';

    footerRight.insertBefore(sep, footerRight.firstChild);
    footerRight.insertBefore(btn, footerRight.firstChild);
    atualizarBotaoLayoutFooter(obterLayoutMenuPreferido('sidebar'));
  }

  async function carregarESincronizarConfiguracoes() {
    if (!window.SupabaseDataService || !window.DataCatalog?.sincronizarDominios) return;
    try {
      const meta = window.DataCatalog.obterEntidade?.('configuracoes_sistema') || {};
      const schemaTemp = {
        id: 'configuracoes_sistema',
        entidadeId: 'configuracoes_sistema',
        tabela: meta.tabelaSupabase || 'configuracoes_sistema',
        chavePrimaria: meta.chavePrimaria || 'id',
        campoBuscaPrincipal: meta.campoBuscaPrincipal || 'ordem',
        selectJoin: '*',
        campos: []
      };
      const dados = await SupabaseDataService.buscar(schemaTemp, null);
      window.DataCatalog.sincronizarDominios(dados);
    } catch (err) {
      console.warn('[AppBootstrap] Falha ao sincronizar domínios dinâmicos:', err);
    }
  }

  function obterIconeSVG(icone) {
    if (!icone) return mapaIcones.default;
    if (icone.startsWith('<svg')) return icone;
    return mapaIcones[icone] || mapaIcones.default;
  }

  function aplicarEstadoRecolhido(recolhido) {
    document.body.classList.toggle('sidebar-collapsed', recolhido);
    localStorage.setItem(KEY_COLLAPSED, recolhido ? '1' : '0');
  }

  if (btnCollapse) {
    btnCollapse.addEventListener('click', () => {
      aplicarEstadoRecolhido(!document.body.classList.contains('sidebar-collapsed'));
    });
  }

  function renderizarItensMenu(lista, layout = 'sidebar') {
    return (lista || []).map((entry) => {
      if (entry.tipo === 'separador') {
        return layout === 'topbar'
          ? '<div class="nexus-nav-sep nexus-nav-sep--horizontal" role="separator"></div>'
          : '<div class="nexus-nav-sep"></div>';
      }

      const icone = obterIconeSVG(entry.icone);
      const subitens = Array.isArray(entry.subitens) ? entry.subitens : [];
      const ehGrupo = entry.nivel_arvore === 'grupo' || subitens.length > 0;
      const temFilhos = subitens.length > 0;
      const hrefAttr = (ehGrupo || !entry.rota) ? 'href="javascript:void(0)"' : `href="${entry.rota}"`;

      return `
        <div class="nexus-nav-item-wrap ${temFilhos ? 'has-children' : ''} ${ehGrupo ? 'is-group' : ''}">
          <a ${hrefAttr} class="nexus-nav-link" data-rota="${entry.rota || ''}" title="${entry.titulo || ''}">
            <span class="nexus-nav-link__left">
              <span class="nexus-nav-icon">${icone}</span>
              <span class="nexus-nav-text">${entry.titulo || ''}</span>
            </span>
            ${entry.badge ? `<span class="nexus-nav-badge">${entry.badge}</span>` : ''}
            ${temFilhos ? '<span class="nexus-nav-arrow">▸</span>' : ''}
          </a>
          ${temFilhos ? `<div class="nexus-submenu">${renderizarItensMenu(subitens, layout)}</div>` : ''}
        </div>
      `;
    }).join('');
  }
  function desenharMenuNaInterface(menu) {
    if (!menu || !Array.isArray(menu.modulos)) return;

    const layout = obterLayoutMenuPreferido(menu.layout);
    menu.layout = layout;
    _ultimoMenuCarregado = menu;

    if (window.ScreenBuilderEngine?.menuConfig) {
      window.ScreenBuilderEngine.menuConfig.layout = layout;
    }

    document.body.classList.remove('layout-sidebar', 'layout-topbar');
    document.body.classList.add(`layout-${layout}`);
    if (layout === 'topbar') document.body.classList.remove('sidebar-collapsed');

    atualizarBotaoLayoutFooter(layout);

    const navTop = document.getElementById('menu-dinamico');
    const navBottom = document.getElementById('menu-dinamico-bottom');

    const renderModulos = (lista, classeExtra = '') => lista.map((mod) => `
      <div class="nexus-mod-group ${classeExtra}">
        ${mod.titulo && layout === 'sidebar' ? `<div class="nexus-mod-title">${mod.titulo}</div>` : ''}
        <div class="nexus-mod-items">${renderizarItensMenu(mod.itens, layout)}</div>
      </div>
    `).join('');

    const modulosTop = menu.modulos.filter((m) => m.posicao !== 'bottom');
    const modulosBottom = menu.modulos.filter((m) => m.posicao === 'bottom');

    if (navTop) {
      if (layout === 'topbar' && modulosBottom.length > 0) {
        const htmlTop = renderModulos(modulosTop);
        const htmlBottom = renderModulos(modulosBottom, 'nexus-mod-group--bottom');
        navTop.innerHTML = `${htmlTop}${htmlBottom}`;
      } else {
        navTop.innerHTML = renderModulos(modulosTop);
      }


      const existingSearch = document.getElementById('nexus-sidebar-search-wrap');
      if (layout === 'topbar' && existingSearch) {
        existingSearch.remove();
      } else if (layout === 'sidebar' && !existingSearch) {
        const searchWrap = document.createElement('div');
        searchWrap.id = 'nexus-sidebar-search-wrap';
        searchWrap.className = 'nexus-sidebar-search';
        searchWrap.innerHTML = `
          <div class="nexus-sidebar-search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>
            </svg>
            <input type="text" class="nexus-sidebar-search-input" placeholder="Pesquisar menu..." aria-label="Pesquisar menu">
          </div>
        `;
        navTop.parentNode.insertBefore(searchWrap, navTop);

        const searchInput = searchWrap.querySelector('input');
        searchInput.addEventListener('click', () => {
          if (document.body.classList.contains('sidebar-collapsed')) {
            aplicarEstadoRecolhido(false);
            searchInput.focus();
          }
        });

        searchInput.addEventListener('input', () => {
          const termo = searchInput.value.trim().toLowerCase();
          navTop.querySelectorAll('.nexus-nav-item-wrap').forEach((wrap) => {
            const texto = wrap.textContent.toLowerCase();
            const bate = !termo || texto.includes(termo);
            wrap.style.display = bate ? '' : 'none';
            if (termo && bate && wrap.classList.contains('has-children')) {
              wrap.classList.add('is-open');
            }
          });
        });
      }
    }

    if (navBottom) {
      navBottom.innerHTML = layout === 'sidebar' ? renderModulos(modulosBottom) : '';
    }

    document.querySelectorAll('.has-children > .nexus-nav-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        if (layout === 'sidebar') {
          e.preventDefault();
          link.parentElement.classList.toggle('is-open');
        }
      });
    });

    const hashAtual = window.location.hash || `#${menu.telaPadrao || ''}`;
    document.querySelectorAll('.nexus-nav-link').forEach((link) => {
      const ativo = link.getAttribute('data-rota') === hashAtual;
      link.classList.toggle('is-active', ativo);
      if (ativo) link.closest('.has-children')?.classList.add('is-open');
    });
  }

  window.NexusMenuLayout = {
    atual() {
      return document.body.classList.contains('layout-topbar') ? 'topbar' : 'sidebar';
    },
    aplicar(modo) {
      const final = (modo === 'topbar' || modo === 'horizontal') ? 'topbar' : 'sidebar';
      localStorage.setItem(KEY_MENU_LAYOUT, final);
      const alvoMenu = _ultimoMenuCarregado || window.ScreenBuilderEngine?.menuConfig;
      if (alvoMenu) {
        alvoMenu.layout = final;
        desenharMenuNaInterface(alvoMenu);
      } else {
        document.body.classList.remove('layout-sidebar', 'layout-topbar');
        document.body.classList.add(`layout-${final}`);
        atualizarBotaoLayoutFooter(final);
      }
      return final;
    },
    alternar() {
      return this.aplicar(this.atual() === 'topbar' ? 'sidebar' : 'topbar');
    }
  };
  document.addEventListener('DOMContentLoaded', async () => {
    instalarBotaoLayoutNoFooter();
    aplicarEstadoRecolhido(localStorage.getItem(KEY_COLLAPSED) === '1');

    if (window.NexusBoot) NexusBoot.avancar(0, 'Carregando definições de interface...');

    if (window.ToolbarBridge) {
      await ToolbarBridge.carregarXML('Toolbar.xml');
    }

    if (window.NexusBoot) NexusBoot.avancar(1, 'Construindo estrutura de módulos...');

    let primeiraCargaConcluida = false;

    const atualizarSidebarReativamente = (novoMenu) => {
      if (!novoMenu || !Array.isArray(novoMenu.modulos)) return;

      const gruposAbertos = new Set(
        Array.from(document.querySelectorAll('.nexus-nav-item-wrap.is-open > .nexus-nav-link'))
          .map((a) => a.getAttribute('title') || a.textContent.trim())
          .filter(Boolean)
      );

      novoMenu.layout = obterLayoutMenuPreferido(novoMenu.layout);
      window.ScreenBuilderEngine?.registrarMenu?.(novoMenu);
      desenharMenuNaInterface(novoMenu);

      if (gruposAbertos.size > 0) {
        document.querySelectorAll('.nexus-nav-item-wrap.has-children').forEach((wrap) => {
          const link = wrap.querySelector(':scope > .nexus-nav-link');
          const chave = link?.getAttribute('title') || link?.textContent.trim();
          if (chave && gruposAbertos.has(chave)) {
            wrap.classList.add('is-open');
          }
        });
      }
    };

    const menuInicial = window.MenuService
      ? await window.MenuService.carregarMenu({
          menuUrl: 'Menu.xml',
          onAtualizado: atualizarSidebarReativamente
        })
      : null;

    document.addEventListener('nexus:menu-updated', (e) => {
      atualizarSidebarReativamente(e.detail?.menu || e.detail);
    });

    await ScreenBuilderEngine.iniciarAplicacao({
      menuUrl: 'Menu.xml',
      menuDados: menuInicial,
      catalogoUrl: 'Catalogo.xml',
      container: '#app-screen-container',

      onMenuCarregado: async (menu) => {
        await carregarESincronizarConfiguracoes();
        desenharMenuNaInterface(menu);
      },

      onAntesDeMontar: (itemMenu) => {
        document.getElementById('tela-titulo').textContent = itemMenu.titulo;
        document.getElementById('tela-subtitulo').textContent = itemMenu.subtitulo;
        document.title = `${itemMenu.titulo} — Nexus ERP`;

        document.querySelectorAll('.nexus-nav-link').forEach((link) => {
          const ativo = link.getAttribute('data-rota') === itemMenu.rota;
          link.classList.toggle('is-active', ativo);
          if (ativo) link.closest('.has-children')?.classList.add('is-open');
        });
      },

      onTelaRenderizada: (instancia, slotToolbar) => {
        if (window.ToolbarBridge) {
          ToolbarBridge.montarNaTela(instancia, slotToolbar);
        }
        if (window.NexusPaneLoading && slotToolbar) {
          const idTela = instancia?.schema?.id || instancia?.id;
          NexusPaneLoading.registrar(idTela, slotToolbar);
        }
        if (instancia?.schema?.modo === 'arvore' && window.TreeMenuRenderer) {
          window.TreeMenuRenderer.renderizar(instancia);
        }
        if (!primeiraCargaConcluida && window.NexusBoot) {
          primeiraCargaConcluida = true;
          NexusBoot.concluir();
        }
      },

      buscarLookup: async (entMeta, termo) => {
        const schemaTemp = {
          id: entMeta.id,
          entidadeId: entMeta.id,
          tabela: entMeta.tabelaSupabase || entMeta.id,
          chavePrimaria: entMeta.chavePrimaria || 'id',
          campoBuscaPrincipal: entMeta.campoBuscaPrincipal || 'nome',
          selectJoin: entMeta.selectJoin || '*',
          campos: []
        };
        const todos = await SupabaseDataService.buscar(schemaTemp, null);
        if (!termo) return todos;
        const termoLower = termo.toLowerCase();
        const campoBusca = entMeta.campoBuscaPrincipal || 'nome';
        return (todos || []).filter((r) =>
          String(r[campoBusca] ?? '').toLowerCase().includes(termoLower) ||
          String(r.matricula ?? '').toLowerCase().includes(termoLower)
        );
      },

      dadosIniciais: async (schema, chavePai, opcoes = {}) => {
        if (!primeiraCargaConcluida && window.NexusBoot) {
          NexusBoot.avancar(2, `Sincronizando ${schema.titulo || schema.entidade} com Supabase...`);
        }
        if (window.NexusPaneLoading) {
          NexusPaneLoading.mostrar(schema.id, `Sincronizando ${schema.titulo || schema.entidade}...`);
        }
        try {
          return await SupabaseDataService.buscar(schema, chavePai, opcoes);
        } finally {
          if (window.NexusPaneLoading) NexusPaneLoading.ocultar(schema.id);
        }
      },

      onSalvar: async (schema, payload, chavePai) => {
        try {
          if ((schema.entidadeId || schema.id) === 'sistema_menus' && window.MenuService?.revalidarAgora) {
            const novoMenu = await window.MenuService.revalidarAgora(true);
            if (novoMenu) atualizarSidebarReativamente(novoMenu);
          }

          const instAtual = ScreenBuilderEngine.instancias[schema.id];
          const pk = schema.chavePrimaria || 'id';
          const idPayload = payload?.[pk];
          const regAtivo = idPayload
            ? (instAtual?.state?.registrosOriginais?.find((r) => String(r[pk]) === String(idPayload)) || instAtual?.state?.registroAtivo)
            : null;

          const res = await SupabaseDataService.salvar(schema, payload, chavePai, regAtivo);
          window.FeedbackManager?.sucesso('Registro Salvo', `Os dados em ${schema.titulo} foram gravados com sucesso.`);

          if ((schema.entidadeId || schema.id) === 'sistema_menus' && window.MenuService?.revalidarAgora) {
            await window.MenuService.revalidarAgora(true);
          }

          const alvos = window.DataCatalog?.obterAlvosRefresh?.(schema.entidadeId || schema.id) || [];
          alvos.forEach((recurso) => {
            document.dispatchEvent(new CustomEvent('nexus:grid-refresh', {
              detail: { recurso, origem: schema.id, manterSelecao: true }
            }));
          });

          return res;
        } catch (err) {
          window.FeedbackManager?.erro(`Falha ao Salvar em ${schema.titulo}`, err, {
            tela: schema.titulo,
            tabela: schema.tabela,
            payload
          });
          throw err;
        }
      },

      onExcluir: async (schema, registro) => {
        if (!registro) return false;
        if (!window.FeedbackManager || typeof window.FeedbackManager.confirmar !== 'function') {
          console.error('[AppBootstrap] FeedbackManager.js não foi carregado antes do AppBootstrap.js.');
          return false;
        }

        const ok = await window.FeedbackManager.confirmar({
          titulo: `Excluir em ${schema.titulo}`,
          mensagem: 'Tem certeza que deseja excluir este registro? Esta ação não poderá desfeita.',
          textoConfirmar: 'Sim, Excluir'
        });

        if (!ok) return false;

        const entOrigem = schema.entidadeId || schema.id;
        document.dispatchEvent(new CustomEvent('nexus:grid-row-updating', {
          detail: { origem: entOrigem }
        }));

        try {
          await SupabaseDataService.excluir(schema, registro);
          window.FeedbackManager.sucesso('Registro Excluído', 'O item foi removido com sucesso.');

          if (entOrigem === 'sistema_menus' && window.MenuService?.revalidarAgora) {
            const novoMenu = await window.MenuService.revalidarAgora(true);
            if (novoMenu) atualizarSidebarReativamente(novoMenu);
          }

          const instAtual = ScreenBuilderEngine.instancias[schema.id];
          await instAtual?.carregarDados(instAtual.state.chavePai, false, true);

          const alvos = window.DataCatalog?.obterAlvosRefresh?.(schema.entidadeId || schema.id) || [];
          alvos.forEach((recurso) => {
            document.dispatchEvent(new CustomEvent('nexus:grid-refresh', {
              detail: { recurso, origem: schema.id, manterSelecao: true }
            }));
          });

          return true;
        } catch (err) {
          window.FeedbackManager?.erro(`Falha ao Excluir em ${schema.titulo}`, err, {
            tela: schema.titulo,
            tabela: schema.tabela,
            payload: registro
          });
          return false;
        }
      }
    });

    if (!primeiraCargaConcluida && window.NexusBoot) {
      primeiraCargaConcluida = true;
      NexusBoot.concluir();
    }
  });
})(window);
