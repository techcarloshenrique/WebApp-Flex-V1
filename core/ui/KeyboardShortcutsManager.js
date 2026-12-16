window.KeyboardShortcutsManager = window.KeyboardShortcutsManager || (() => {
  let inicializado = false;
  let ajudaAberta = false;
  let contextoToolbar = null;
  let exibirSomenteBotaoAtalhos = false;
  let telaFocadaId = null;

  const DICAS_PADRAO = [
    { teclas: ['Alt', 'N'], label: 'Novo' },
    { teclas: ['F2'], label: 'Editar' },
    { teclas: ['Alt', 'F'], label: 'Filtrar' },
    { teclas: ['Ctrl', 'K'], label: 'Busca rápida' },
  ];

  function registrarContextoToolbar(handlers) {
    contextoToolbar = handlers || null;
  }

  function limparContextoToolbar() {
    contextoToolbar = null;
  }

  function isElementoEditavel(el) {
    if (!el) return false;
    const tag = el.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      el.isContentEditable
    );
  }

  /**
   * Identifica a instância do ScreenBuilderEngine atualmente focada pelo usuário
   */
  function obterInstanciaAtiva() {
    const engine = window.ScreenBuilderEngine;
    if (!engine?.instancias) return null;

    // 1. Se houver alguma tela em edição inline no momento, prioriza ela
    if (window.ScreenInlineCrud?.sessoesAtivas?.size > 0) {
      const idEditando = Array.from(window.ScreenInlineCrud.sessoesAtivas.keys()).at(-1);
      if (engine.instancias[idEditando]) return engine.instancias[idEditando];
    }

    // 2. Painel focado rastreado (verifica se está visível no DOM)
    if (telaFocadaId && engine.instancias[telaFocadaId]) {
      const elFocado = document.querySelector(`.nexus-master-pane[data-screen-id="${telaFocadaId}"]`);
      if (elFocado && elFocado.offsetParent !== null) {
        return engine.instancias[telaFocadaId];
      }
    }

    // 3. Painel onde está o document.activeElement
    const painelFoco = document.activeElement?.closest?.('[data-screen-id]');
    if (painelFoco && painelFoco.offsetParent !== null && engine.instancias[painelFoco.dataset.screenId]) {
      return engine.instancias[painelFoco.dataset.screenId];
    }

    // 4. Fallback: primeiro painel visível na tela
    const primeiroPainelVisivel = Array.from(document.querySelectorAll('.nexus-master-pane[data-screen-id]')).find(
      (el) => el.offsetParent !== null
    );

    return primeiroPainelVisivel ? engine.instancias[primeiroPainelVisivel.dataset.screenId] : null;
  }


  function marcarPainelFocado(screenId) {
    if (!screenId) return;
    telaFocadaId = screenId;

    document.querySelectorAll('.is-focused-pane').forEach((el) => {
      el.classList.remove('is-focused-pane');
    });

    const painelAtual = document.querySelector(`.nexus-master-pane[data-screen-id="${screenId}"]`);
    if (!painelAtual) return;

    painelAtual.classList.add('is-focused-pane');

    // Se o painel estiver dentro de um container de abas (.nexus-nested-tabs), marca o wrapper também
    const tabsWrapper = painelAtual.closest('.nexus-nested-tabs');
    if (tabsWrapper) {
      tabsWrapper.classList.add('is-focused-pane');
    }
  }


  function obterModalTopo() {
    const candidatos = Array.from(
      document.querySelectorAll('.erp-modal.show, .erp-modal-modern.show, #erp-command-palette.show')
    ).filter((el) => {
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    });

    if (candidatos.length === 0) return null;

    candidatos.sort((a, b) => {
      const zA = Number(window.getComputedStyle(a).zIndex) || 0;
      const zB = Number(window.getComputedStyle(b).zIndex) || 0;
      return zA - zB;
    });

    return candidatos.at(-1);
  }

  function fecharModalTopo() {
    if (ajudaAberta) {
      fecharAjuda();
      return true;
    }

    if (window.FormModalEngine?.estaAberto?.()) {
      window.FormModalEngine.fechar();
      return true;
    }

    const modalTopo = obterModalTopo();
    if (modalTopo) {
      if (modalTopo.id === 'erp-command-palette') {
        const inst = window.CommandPalette || window.CommandPalett;
        if (inst && typeof inst.fechar === 'function') {
          inst.fechar();
          return true;
        }
      }

      if (modalTopo.id && typeof ModalManager !== 'undefined' && typeof ModalManager.fechar === 'function') {
        ModalManager.fechar(modalTopo.id);
        return true;
      }

      const btnClose = modalTopo.querySelector('.erp-modal-close, [data-modal-close]');
      if (btnClose) {
        btnClose.click();
        return true;
      }

      modalTopo.classList.remove('show');
      modalTopo.style.display = 'none';
      return true;
    }

    // Se houver edição inline ativa, cancela
    const inst = obterInstanciaAtiva();
    if (inst && window.ScreenInlineCrud?.estaEditando?.(inst.schema.id)) {
      inst.cancelarEdicao?.();
      return true;
    }

    // Se houver drawer aberto, fecha
    const drawerAberto = document.querySelector('.nexus-nested-drawer.drawer-open');
    if (drawerAberto) {
      drawerAberto.classList.remove('drawer-open');
      return true;
    }

    return false;
  }

  function acionarNovoRegistro() {
    if (obterModalTopo() || window.FormModalEngine?.estaAberto?.()) return false;

    const inst = obterInstanciaAtiva();
    if (inst && typeof inst.novoRegistro === 'function') {
      if (window.ScreenInlineCrud?.estaEditando?.(inst.schema.id)) return false;
      inst.novoRegistro();
      return true;
    }

    if (contextoToolbar && typeof contextoToolbar.novo === 'function') {
      if (contextoToolbar.novo()) return true;
    }

    return false;
  }

  function acionarEditarRegistro() {
    if (obterModalTopo() || window.FormModalEngine?.estaAberto?.()) return false;
    if (isElementoEditavel(document.activeElement)) return false;

    const inst = obterInstanciaAtiva();
    if (inst && typeof inst.editarRegistro === 'function') {
      if (window.ScreenInlineCrud?.estaEditando?.(inst.schema.id)) return false;
      inst.editarRegistro();
      return true;
    }
    return false;
  }

  function acionarRecarregarGrade() {
    if (obterModalTopo() || window.FormModalEngine?.estaAberto?.()) return false;

    const inst = obterInstanciaAtiva();
    if (!inst) return false;
    if (window.ScreenInlineCrud?.estaEditando?.(inst.schema.id)) return false;

    if (typeof inst.recarregarPreservandoSelecao === 'function') {
      inst.recarregarPreservandoSelecao();
      return true;
    }
    if (typeof inst.carregarDados === 'function') {
      inst.carregarDados(inst.state.chavePai, !inst.schema.mestreId, true);
      return true;
    }
    return false;
  }
  function acionarSalvarFormulario() {
    const modalTopo = obterModalTopo();
    if (modalTopo && modalTopo.id === 'erp-command-palette') return false;

    const inst = obterInstanciaAtiva();
    if (!modalTopo && inst && typeof inst.salvarFormulario === 'function') {
      const emEdicaoInline = window.ScreenInlineCrud?.estaEditando?.(inst.schema.id);
      const ehFormulario = inst.schema.modo === 'formulario' || inst.schema.modo === 'template';
      if (emEdicaoInline || ehFormulario) {
        inst.salvarFormulario();
        return true;
      }
    }

    if (!modalTopo && contextoToolbar && typeof contextoToolbar.salvar === 'function') {
      if (contextoToolbar.salvar()) return true;
    }

    const escopo = modalTopo || document.getElementById('app-screen-container') || document.getElementById('app-content');
    if (!escopo) return false;

    const form = escopo.querySelector('form');
    if (!form) {
      const btnAvulso = escopo.querySelector('[data-shortcut="salvar"], .btn-salvar-modal');
      if (btnAvulso && !btnAvulso.disabled) {
        btnAvulso.click();
        return true;
      }
      return false;
    }

    const btnSubmit = form.querySelector('button[type="submit"], .btn-salvar-modal, [data-shortcut="salvar"]');
    if (btnSubmit && btnSubmit.disabled) return true;

    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(btnSubmit || undefined);
    } else if (btnSubmit) {
      btnSubmit.click();
    } else {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }

    return true;
  }

  function focarBuscaTelaAtual() {
    if (obterModalTopo() || window.FormModalEngine?.estaAberto?.()) return false;

    const inst = obterInstanciaAtiva();
    if (inst) {
      const fb = window.FilterBarManager?.obter?.(`fb-${inst.schema.id}`);
      if (fb) {
        fb.abrir?.();
        const primeiroInput = fb.el?.querySelector('input:not([type="hidden"]), select');
        if (primeiroInput) {
          primeiroInput.focus();
          primeiroInput.select?.();
          return true;
        }
      }
    }

    if (contextoToolbar && typeof contextoToolbar.buscar === 'function') {
      if (contextoToolbar.buscar()) return true;
    }

    const container = document.getElementById('app-screen-container') || document.getElementById('app-content');
    const inputBusca = container?.querySelector('.nexus-filterbar input, .nexus-tb__input, [data-shortcut="buscar"], input[type="search"]');
    if (inputBusca) {
      inputBusca.focus();
      inputBusca.select?.();
      return true;
    }
    return false;
  }

  function renderizarDicas(target = '#atalhos-pagina', opcoes = null) {
    const container = typeof target === 'string' ? document.querySelector(target) : target;
    if (!container) return null;

    const listaAtalhos = Array.isArray(opcoes) ? opcoes : opcoes?.atalhos;
    const compactoAttr = container.dataset.shortcutsCompact === 'true';
    const modoCompacto = typeof opcoes?.compacto === 'boolean'
      ? opcoes.compacto
      : (compactoAttr || exibirSomenteBotaoAtalhos);

    if (modoCompacto) {
        const naTopbar = Boolean(container.closest('.nexus-topbar-right'));
        const classeBtn = naTopbar
            ? 'nexus-topbar-scheme-btn nexus-shortcuts-trigger'
            : 'nexus-tb__btn nexus-tb__btn--ghost nexus-shortcuts-trigger';

        container.innerHTML = `
            <button
            type="button"
            class="${classeBtn}"
            title="Ver atalhos de teclado (Shift + ?)"
            data-shortcuts-help
            >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" ry="2"></rect>
                <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"></path>
            </svg>
            <span>Atalhos</span>
            </button>
        `;
        }
     else {
      const todosItens = Array.isArray(listaAtalhos) && listaAtalhos.length ? listaAtalhos : DICAS_PADRAO;
      const itensVisiveis = todosItens.slice(0, 3);

      const itensHtml = itensVisiveis.map((item) => {
        const teclasHtml = item.teclas.map((t) => `<kbd class="nexus-kbd">${t}</kbd>`).join(' + ');
        return `<span class="nexus-shortcuts-hint__item">${teclasHtml} <span>${item.label}</span></span>`;
      }).join('');

      container.innerHTML = `
        <div class="nexus-shortcuts-hint" aria-label="Atalhos de teclado disponíveis">
          ${itensHtml}
          <button type="button" class="nexus-shortcuts-hint__more" title="Ver todos os atalhos" data-shortcuts-help>
            <kbd class="nexus-kbd"> > </kbd>
          </button>
        </div>
      `;
    }

    container.dataset.rendered = 'true';
    container.querySelector('[data-shortcuts-help]')?.addEventListener('click', abrirAjuda);
    return container;
  }

  function definirModoCompacto(ativo) {
    exibirSomenteBotaoAtalhos = Boolean(ativo);
    const el = document.getElementById('atalhos-pagina');
    if (el) {
      delete el.dataset.rendered;
      renderizarDicas(el);
    }
  }

  function verificarContainerAtalhos() {
    const el = document.getElementById('atalhos-pagina');
    if (el && !el.dataset.rendered) renderizarDicas(el);

    if (telaFocadaId) {
      const painel = document.querySelector(`.nexus-master-pane[data-screen-id="${telaFocadaId}"]`);
      if (painel && !painel.classList.contains('is-focused-pane')) {
        marcarPainelFocado(telaFocadaId);
      }
    }
  }

  function abrirAjuda() {
    if (ajudaAberta) return;
    ajudaAberta = true;

    let modalAjuda = document.getElementById('erp-shortcuts-help-modal');
    if (!modalAjuda) {
      const atalhosLista = [
        ['Busca Rápida (Alunos & Páginas)', 'Ctrl + K'],
        ['Novo Registro no Painel Focado', 'Alt + N / Insert'],
        ['Editar Registro Selecionado', 'F2'],
        ['Salvar Edição / Formulário', 'Ctrl + S'],
        ['Abrir Filtros da Grade Ativa', 'Alt + F'],
        ['Atualizar Dados da Grade', 'F5'],
        ['Cancelar Edição / Fechar Modal ou Drawer', 'Esc']
      ];

      modalAjuda = document.createElement('div');
      modalAjuda.id = 'erp-shortcuts-help-modal';
      modalAjuda.className = 'erp-modal erp-modal-modern';
      modalAjuda.style.cssText = 'position:fixed; inset:0; z-index:99997; display:flex; align-items:center; justify-content:center;';
      modalAjuda.innerHTML = `
        <div class="erp-card erp-modal-dialog" style="max-width: 520px;">
          <div class="erp-modal-header">
            <div>
              <h3>Atalhos de Teclado do Nexus ERP</h3>
              <span class="erp-modal-subtitle">Navegue e execute ações sem tirar as mãos do teclado</span>
            </div>
            <button type="button" id="btn-fechar-ajuda-atalhos" class="erp-modal-close" aria-label="Fechar">✕</button>
          </div>
          <div class="erp-modal-body" style="padding-top: 12px;">
            <div style="display:flex; flex-direction:column; gap:8px; font-size:0.9rem;">
              ${atalhosLista.map(([desc, keys]) => `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; border-radius:8px; background:var(--erp-control-bg);">
                  <span>${desc}</span>
                  <kbd style="padding:3px 8px; border-radius:6px; border:1px solid var(--erp-border); background:var(--erp-surface); font-weight:600;">${keys}</kbd>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="erp-modal-footer">
            <button type="button" id="btn-ok-ajuda-atalhos" class="erp-btn">Entendi</button>
          </div>
        </div>
      `;
      document.body.appendChild(modalAjuda);

      modalAjuda.addEventListener('mousedown', (e) => { if (e.target === modalAjuda) fecharAjuda(); });
      modalAjuda.querySelector('#btn-fechar-ajuda-atalhos')?.addEventListener('click', fecharAjuda);
      modalAjuda.querySelector('#btn-ok-ajuda-atalhos')?.addEventListener('click', fecharAjuda);
    }

    modalAjuda.style.display = 'flex';
    requestAnimationFrame(() => modalAjuda.classList.add('show'));
  }

  function fecharAjuda() {
    const modalAjuda = document.getElementById('erp-shortcuts-help-modal');
    if (!modalAjuda) return;
    ajudaAberta = false;
    modalAjuda.classList.remove('show');
    setTimeout(() => { modalAjuda.style.display = 'none'; }, 220);
  }

  function handleKeyDown(e) {
    const tecla = String(e.key || '').toLowerCase();
    const ctrlOuCmd = e.ctrlKey || e.metaKey;

    if ((e.altKey && !ctrlOuCmd && !e.shiftKey && (tecla === 'n' || e.code === 'KeyN')) || (!isElementoEditavel(document.activeElement) && !ctrlOuCmd && !e.altKey && tecla === 'insert')) {
      e.preventDefault();
      e.stopPropagation();
      acionarNovoRegistro();
      return;
    }


    if (ctrlOuCmd && !e.altKey && !e.shiftKey && tecla === 's') {
      if (acionarSalvarFormulario()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (tecla === 'escape') {
      const modalTopo = obterModalTopo();
      if (modalTopo && modalTopo.id === 'erp-command-palette' && document.activeElement?.id === 'erp-cmd-input') return;
      if (fecharModalTopo()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if ((e.altKey && !ctrlOuCmd && !e.shiftKey && tecla === 'n') || (!isElementoEditavel(document.activeElement) && !ctrlOuCmd && !e.altKey && tecla === 'insert')) {
      if (acionarNovoRegistro()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (!ctrlOuCmd && !e.altKey && !e.shiftKey && tecla === 'f2') {
      if (acionarEditarRegistro()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (!ctrlOuCmd && !e.altKey && !e.shiftKey && tecla === 'f5') {
      if (acionarRecarregarGrade()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if (e.altKey && !ctrlOuCmd && !e.shiftKey && tecla === 'f') {
      if (focarBuscaTelaAtual()) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }

    if ((e.altKey && tecla === '/') || (!isElementoEditavel(document.activeElement) && e.shiftKey && e.key === '?')) {
      e.preventDefault();
      if (ajudaAberta) fecharAjuda();
      else abrirAjuda();
    }
  }

  function init() {
    if (inicializado) return;
    inicializado = true;

    document.addEventListener('pointerdown', (e) => {
      const painel = e.target.closest?.('[data-screen-id]');
      if (painel) marcarPainelFocado(painel.dataset.screenId);
    }, true);

    document.addEventListener('focusin', (e) => {
      const painel = e.target.closest?.('[data-screen-id]');
      if (painel) marcarPainelFocado(painel.dataset.screenId);
    }, true);

    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('hashchange', () => {
      telaFocadaId = null;
      limparContextoToolbar();
      setTimeout(() => {
        verificarContainerAtalhos();
        const primeiroPainel = document.querySelector('.nexus-master-pane[data-screen-id]');
        if (primeiroPainel) marcarPainelFocado(primeiroPainel.dataset.screenId);
      }, 120);
    });

    const sincronizarFocoDoEvento = (e) => {
      // 1. Se clicou diretamente em um botão de aba, foca o painel alvo daquela aba
      const btnAba = e.target.closest?.('.nexus-tab-btn[data-target]');
      if (btnAba && btnAba.dataset.target) {
        marcarPainelFocado(btnAba.dataset.target);
        return;
      }

      // 2. Se clicou/focou dentro de qualquer painel [data-screen-id]
      const painel = e.target.closest?.('[data-screen-id]');
      if (painel) {
        marcarPainelFocado(painel.dataset.screenId);
      }
    };

    document.addEventListener('pointerdown', sincronizarFocoDoEvento, true);
    document.addEventListener('focusin', sincronizarFocoDoEvento, true);



    const observer = new MutationObserver(verificarContainerAtalhos);
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
    verificarContainerAtalhos();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    init,
    registrarContextoToolbar,
    limparContextoToolbar,
    acionarNovoRegistro,
    acionarEditarRegistro,
    acionarSalvarFormulario,
    acionarRecarregarGrade,
    fecharModalTopo,
    abrirAjuda,
    fecharAjuda,
    renderizarDicas,
    definirModoCompacto,
    marcarPainelFocado
  };
})();
