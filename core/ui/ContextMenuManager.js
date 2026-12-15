/**
 * Nexus ERP - ContextMenuManager v1.1
 * Gerenciador modular de menus de contexto (botão direito) no padrão visual reto (border-radius: 0).
 * Integra: Tema ERP (--erp-*), posicionamento inteligente nas bordas da viewport e controle de permissões.
 */
window.ContextMenuManager = window.ContextMenuManager || (() => {
  const registros = [];
  let menuEl = null;
  let estilosInjetados = false;
  let eventosGlobaisRegistrados = false;

  function injetarEstilos() {
    if (estilosInjetados || document.getElementById('nexus-context-menu-styles')) return;
    estilosInjetados = true;

    const style = document.createElement('style');
    style.id = 'nexus-context-menu-styles';
    style.textContent = `
      @keyframes nexusCtxFadeIn {
        from { opacity: 0; transform: translateY(-4px); }
        to   { opacity: 1; transform: translateY(0); }
      }

      .nexus-ctx-menu {
        position: fixed;
        z-index: 9999;
        min-width: 215px;
        max-width: 290px;
        padding: 4px;
        border-radius: 0;
        background: var(--erp-surface, #ffffff);
        color: var(--erp-text, #0f172a);
        border: 1px solid var(--erp-border, #e2e8f0);
        box-shadow: 0 10px 26px -4px rgba(15, 23, 42, 0.20), 0 4px 10px -2px rgba(15, 23, 42, 0.08);
        font-family: inherit;
        user-select: none;
        animation: nexusCtxFadeIn 0.12s cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }

      .nexus-ctx-header {
        padding: 6px 10px 7px;
        margin-bottom: 4px;
        border-bottom: 1px solid var(--erp-border, #e2e8f0);
        font-size: 0.72rem;
        font-weight: 700;
        letter-spacing: 0.02em;
        color: var(--erp-text-muted, #64748b);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .nexus-ctx-item {
        width: 100%;
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 7px 10px;
        border: none;
        border-radius: 0;
        background: transparent;
        color: var(--erp-text, #0f172a);
        font-size: 0.83rem;
        font-weight: 500;
        font-family: inherit;
        text-align: left;
        cursor: pointer;
        transition: background-color 0.12s ease, color 0.12s ease;
      }

      .nexus-ctx-item:hover:not(:disabled) {
        background: var(--erp-primary-soft, #eff6ff);
        color: var(--erp-primary, #2563eb);
      }

      .nexus-ctx-item:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .nexus-ctx-item--danger {
        color: #dc2626;
      }

      .nexus-ctx-item--danger:hover:not(:disabled) {
        background: #fef2f2;
        color: #dc2626;
      }

      .nexus-ctx-item--success {
        color: #16a34a;
      }

      .nexus-ctx-item--success:hover:not(:disabled) {
        background: #f0fdf4;
        color: #16a34a;
      }

      .nexus-ctx-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 15px;
        height: 15px;
        flex-shrink: 0;
        opacity: 0.88;
      }

      .nexus-ctx-label {
        flex: 1;
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .nexus-ctx-shortcut {
        font-size: 0.68rem;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        color: var(--erp-text-muted, #64748b);
        background: var(--erp-hover, #f8fafc);
        border: 1px solid var(--erp-border, #e2e8f0);
        border-radius: 0;
        padding: 1px 5px;
      }

      .nexus-ctx-divider {
        height: 1px;
        margin: 4px 6px;
        background: var(--erp-border, #e2e8f0);
      }
    `;
    document.head.appendChild(style);
  }

  function fechar() {
    if (menuEl) {
      menuEl.remove();
      menuEl = null;
    }
  }

  function normalizarPerfil(valor) {
    return String(valor || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function temPermissao(perfisPermitidos) {
    if (!perfisPermitidos || !perfisPermitidos.length) return true;
    const perfilUser = normalizarPerfil(window.USUARIO_ATUAL?.nivelAcesso || window.USUARIO_ATUAL?.perfil || '');
    if (!perfilUser) return false;

    return perfisPermitidos.some((p) => {
      const pNorm = normalizarPerfil(p);
      return perfilUser === pNorm || perfilUser.includes(pNorm);
    });
  }
  function registrarEventosGlobais() {
    if (eventosGlobaisRegistrados) return;
    eventosGlobaisRegistrados = true;

    document.addEventListener('pointerdown', (e) => {
      if (menuEl && !menuEl.contains(e.target)) fechar();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') fechar();
    });

    window.addEventListener('scroll', fechar, true);
    window.addEventListener('resize', fechar);

    document.addEventListener('contextmenu', (e) => {
      for (let i = registros.length - 1; i >= 0; i--) {
        const reg = registros[i];
        const container = typeof reg.target === 'string' ? document.querySelector(reg.target) : reg.target;
        if (!container || !document.body.contains(container) || !container.contains(e.target)) continue;

        const alvoItem = reg.seletorItem ? e.target.closest(reg.seletorItem) : container;
        if (reg.seletorItem && !alvoItem) continue;

        const contexto = typeof reg.obterContexto === 'function'
          ? reg.obterContexto(alvoItem, e)
          : alvoItem;

        if (contexto === false || contexto === null) continue;

        const itens = typeof reg.itens === 'function' ? reg.itens(contexto, alvoItem) : reg.itens;
        if (!Array.isArray(itens) || !itens.length) continue;

        e.preventDefault();
        e.stopPropagation();

        if (typeof reg.onBeforeOpen === 'function') {
          reg.onBeforeOpen(contexto, alvoItem);
        }

        const titulo = typeof reg.titulo === 'function' ? reg.titulo(contexto, alvoItem) : reg.titulo;
        exibirMenu(e.clientX, e.clientY, itens, contexto, titulo);
        return;
      }

      fechar();
    }, true);

  }

  function exibirMenu(x, y, itens, contexto, titulo = '') {
    injetarEstilos();
    fechar();

    const itensAutorizados = itens.filter((item) => {
      if (!item) return false;
      if (item === '|' || item.tipo === 'separador') return true;
      if (item.visivel === false) return false;
      if (!temPermissao(item.perfis)) return false;
      return true;
    });

    const possuiAcaoVisivel = itensAutorizados.some((item) => item !== '|' && item.tipo !== 'separador');
    if (!possuiAcaoVisivel) return;

    const menu = document.createElement('div');
    menu.className = 'nexus-ctx-menu';
    menu.setAttribute('role', 'menu');

    if (titulo) {
      const header = document.createElement('div');
      header.className = 'nexus-ctx-header';
      header.textContent = titulo;
      menu.appendChild(header);
    }

    itensAutorizados.forEach((item, idx) => {
      if (item === '|' || item.tipo === 'separador') {
        const anterior = itensAutorizados[idx - 1];
        const proximo = itensAutorizados[idx + 1];
        if (!anterior || !proximo || anterior === '|' || anterior?.tipo === 'separador') return;

        const sep = document.createElement('div');
        sep.className = 'nexus-ctx-divider';
        menu.appendChild(sep);
        return;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nexus-ctx-item ${item.variante ? `nexus-ctx-item--${item.variante}` : ''}`;
      btn.setAttribute('role', 'menuitem');
      if (item.desabilitado) btn.disabled = true;

      const iconeHtml = item.icone
        ? `<span class="nexus-ctx-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${item.icone}</svg></span>`
        : '';

      const atalhoHtml = item.atalho
        ? `<span class="nexus-ctx-shortcut">${item.atalho}</span>`
        : '';

      btn.innerHTML = `${iconeHtml}<span class="nexus-ctx-label">${item.label}</span>${atalhoHtml}`;

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        fechar();
        if (typeof item.onClick === 'function') {
          item.onClick(contexto);
        }
      });

      menu.appendChild(btn);
    });

    document.body.appendChild(menu);
    menuEl = menu;

    const rect = menu.getBoundingClientRect();
    const posX = (x + rect.width > window.innerWidth - 8) ? Math.max(8, x - rect.width) : x;
    const posY = (y + rect.height > window.innerHeight - 8) ? Math.max(8, y - rect.height) : y;

    menu.style.left = `${posX}px`;
    menu.style.top = `${posY}px`;
  }

  function registrar(opcoes = {}) {
    injetarEstilos();
    registrarEventosGlobais();

    const id = opcoes.id || `ctx-${Math.random().toString(36).slice(2, 9)}`;
    const existenteIdx = registros.findIndex((r) => r.id === id);
    if (existenteIdx !== -1) {
      registros.splice(existenteIdx, 1);
    }

    const registro = {
      id,
      target: opcoes.target,
      seletorItem: opcoes.seletorItem || null,
      titulo: opcoes.titulo || '',
      obterContexto: opcoes.obterContexto || null,
      onBeforeOpen: opcoes.onBeforeOpen || null,
      itens: opcoes.itens || []
    };

    registros.push(registro);
    return {
      id,
      remover: () => {
        const idx = registros.findIndex((r) => r.id === id);
        if (idx !== -1) registros.splice(idx, 1);
      }
    };
  }

  return {
    registrar,
    fechar
  };
})();
