window.CommandPalette = window.CommandPalett = (() => {
  let modalEl = null;
  let inputEl = null;
  let listaEl = null;
  let alunosCache = [];
  let resultadosAtuais = [];
  let indiceSelecionado = 0;
  let carregando = false;
  let listenerRegistrado = false;
  let fecharTimer = null;
  let ultimoToggleAt = 0;

  let alunoSubmenuAtivo = null;
  let termoAntesSubmenu = '';

  const STORAGE_RECENTES = 'erp_cmd_recentes';
  const STORAGE_FAVORITOS = 'erp_cmd_favoritos';
  const MAX_RECENTES = 5;
  const MAX_FAVORITOS = 3;

  function notificar(tipo, titulo, msg = '') {
    if (window.FeedbackManager?.[tipo]) {
      window.FeedbackManager[tipo](titulo, msg);
    } else if (window.Toast?.[tipo]) {
      window.Toast[tipo](titulo, msg);
    }
  }

  function obterComandosSistema() {
    const layoutAtual = document.body.classList.contains('layout-topbar') ? 'Topo' : 'Lateral';
    const esquemaAtual = document.documentElement.getAttribute('data-color-scheme') === 'dark' ? 'Escuro' : 'Claro';

    return [
      {
        id: 'alternar-menu-layout',
        titulo: 'Alternar Menu (Lateral / Topo)',
        desc: `Orientação atual: ${layoutAtual} — alternar entre barra lateral e barra superior`,
        icone: '🧭',
        keywords: 'menu lateral topo topbar sidebar layout orientacao barra',
        executar: () => {
          let novo = 'topbar';
          if (window.NexusMenuLayout?.alternar) {
            novo = window.NexusMenuLayout.alternar();
          } else {
            const virouTopbar = document.body.classList.toggle('layout-topbar');
            document.body.classList.toggle('layout-sidebar', !virouTopbar);
            novo = virouTopbar ? 'topbar' : 'sidebar';
          }
          notificar('info', 'Layout do Menu Alterado', `Exibindo menu no modo ${novo === 'topbar' ? 'Topo (Horizontal)' : 'Lateral (Sidebar)'}.`);
        }
      },
      {
        id: 'alternar-tema-cores',
        titulo: 'Alternar Tema Claro / Escuro (Light / Dark)',
        desc: `Esquema atual: ${esquemaAtual} — alternar aparência global`,
        icone: '🌓',
        keywords: 'tema claro escuro dark light aparencia cor',
        executar: () => {
          const btnTema = document.querySelector('.nexus-topbar-scheme-btn');
          if (btnTema) {
            btnTema.click();
          } else {
            const atual = document.documentElement.getAttribute('data-color-scheme') === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-color-scheme', atual);
            localStorage.setItem('nexus_color_scheme', atual);
          }
        }
      }
    ];
  }

  function _obterMapaRotas() {
    const mapa = {};
    const menuCfg = window.ScreenBuilderEngine?.menuConfig;

    if (menuCfg?.itensMap) {
      Object.values(menuCfg.itensMap).forEach((item) => {
        if (!item?.id || mapa[item.id]) return;
        mapa[item.id] = {
          rota: item.id,
          titulo: item.titulo || item.id,
          desc: item.subtitulo || `Abrir módulo ${item.titulo || item.id}`,
          icone: '📄',
          keywords: `${item.id} ${item.titulo || ''} ${item.subtitulo || ''}`
        };
      });
      return mapa;
    }

    if (window.APP_MANIFEST) {
      Object.entries(window.APP_MANIFEST).forEach(([k, v]) => {
        if (v && typeof v === 'object' && v.pagina) mapa[k] = v;
      });
      return mapa;
    }
    return window.PAGINAS_ERP || {};
  }

  function obterPaginasSistema() {
    return Object.entries(_obterMapaRotas())
      .filter(([, cfg]) => cfg && !cfg.ocultarNaBusca)
      .map(([rota, cfg]) => ({
        rota,
        titulo: cfg.nomeCurto || cfg.titulo || rota,
        desc: cfg.desc || cfg.titulo || '',
        icone: cfg.icone || '📄',
        keywords: cfg.keywords || ''
      }));
  }

  function obterSubAcoesAluno() {
    const acoesPadrao = [
      {
        id: 'abrir-cadastro',
        rota: 'alunos',
        ordem: 1,
        icone: '👤',
        titulo: 'Abrir Cadastro e Detalhes do Aluno',
        desc: 'Selecionar estudante na grade principal e carregar vínculos',
        atalho: 'Abrir',
        executar: async (aluno) => await focarAlunoNaTela(aluno)
      },
      {
        id: 'abrir-enturmacao',
        rota: 'alunos',
        ordem: 2,
        icone: '🎓',
        titulo: 'Ver Enturmação / Matrículas',
        desc: 'Visualizar histórico de séries, turmas e turnos do estudante',
        atalho: 'Ir',
        executar: async (aluno) => await focarAlunoNaTela(aluno, 'enturmacao')
      },
      {
        id: 'abrir-enderecos',
        rota: 'alunos',
        ordem: 3,
        icone: '📍',
        titulo: 'Endereços e Contatos',
        desc: 'Consultar ou editar endereços e telefones vinculados',
        atalho: 'Ir',
        executar: async (aluno) => await focarAlunoNaTela(aluno, 'aluno-enderecos')
      },
      {
        id: 'abrir-ocorrencias',
        rota: 'alunos',
        ordem: 4,
        icone: '⚠️',
        titulo: 'Ocorrências Escolares',
        desc: 'Abrir aba de ocorrências disciplinares e pedagógicas',
        atalho: 'Aba',
        executar: async (aluno) => {
          await focarAlunoNaTela(aluno, 'aluno-ocorrencias');
          document.querySelector('.nexus-tab-btn[data-target="aluno-ocorrencias"]')?.click();
        }
      }
    ];
    const customizadas = Object.entries(_obterMapaRotas())
      .filter(([rota, cfg]) => cfg && cfg.acaoAluno && usuarioTemAcesso({ rota }))
      .map(([rota, cfg]) => ({
        id: rota,
        rota,
        ordem: cfg.acaoAluno.ordem ?? 50,
        icone: cfg.acaoAluno.icone || cfg.icone || '⚡',
        titulo: cfg.acaoAluno.titulo || cfg.nomeCurto || cfg.titulo,
        desc: cfg.acaoAluno.desc || cfg.desc || '',
        atalho: cfg.acaoAluno.atalho || 'Ir',
        hashDestino: cfg.acaoAluno.hashDestino || null,
        executar: cfg.acaoAluno.executar || null
      }));

    return [...acoesPadrao, ...customizadas].sort((a, b) => a.ordem - b.ordem);
  }

  function getChaveUnica(item) {
    if (item.tipo === 'comando') return `comando:${item.dados.id}`;
    if (item.tipo === 'pagina') return `pagina:${item.dados.rota}`;
    if (item.tipo === 'subacao') return `subacao:${item.dados.id}`;
    return `aluno:${item.dados.matricula || item.dados.id || item.dados.nome}`;
  }

  function lerStorage(chave) {
    try {
      const parsed = JSON.parse(localStorage.getItem(chave) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function salvarStorage(chave, lista) {
    try { localStorage.setItem(chave, JSON.stringify(lista)); } catch {}
  }

  function obterFavoritos() {
    const mapa = _obterMapaRotas();
    const cmds = new Set(obterComandosSistema().map((c) => c.id));
    return lerStorage(STORAGE_FAVORITOS).filter((item) => {
      if (item.tipo === 'comando') return cmds.has(item.dados?.id);
      if (item.tipo === 'pagina') return Boolean(mapa[item.dados?.rota]) && usuarioTemAcesso(item.dados);
      return true;
    });
  }

  function obterRecentes() {
    const mapa = _obterMapaRotas();
    const cmds = new Set(obterComandosSistema().map((c) => c.id));
    return lerStorage(STORAGE_RECENTES).filter((item) => {
      if (item.tipo === 'comando') return cmds.has(item.dados?.id);
      if (item.tipo === 'pagina') return Boolean(mapa[item.dados?.rota]) && usuarioTemAcesso(item.dados);
      return true;
    });
  }

  function isFavorito(item) {
    if (item.tipo === 'subacao') return false;
    const chave = getChaveUnica(item);
    return obterFavoritos().some((fav) => getChaveUnica(fav) === chave);
  }

  function alternarFavorito(idx, event) {
    if (event) { event.stopPropagation(); event.preventDefault(); }
    const item = resultadosAtuais.at(Number(idx));
    if (!item || item.tipo === 'subacao') return;

    const favoritos = lerStorage(STORAGE_FAVORITOS);
    const chave = getChaveUnica(item);
    const existeIdx = favoritos.findIndex((fav) => getChaveUnica(fav) === chave);

    if (existeIdx !== -1) {
      favoritos.splice(existeIdx, 1);
      salvarStorage(STORAGE_FAVORITOS, favoritos);
      notificar('info', 'Removido dos favoritos');
    } else {
      if (favoritos.length >= MAX_FAVORITOS) {
        notificar('aviso', `Limite de ${MAX_FAVORITOS} favoritos atingido`);
        return;
      }
      const dadosSalvar = item.tipo === 'comando'
        ? { id: item.dados.id, titulo: item.dados.titulo, desc: item.dados.desc, icone: item.dados.icone }
        : item.dados;
      favoritos.push({ tipo: item.tipo, dados: dadosSalvar });
      salvarStorage(STORAGE_FAVORITOS, favoritos);
      notificar('sucesso', 'Fixado nos favoritos!');
    }
    filtrar(inputEl?.value || '');
  }

  function registrarRecente(item) {
    if (item.tipo === 'subacao') return;
    const chave = getChaveUnica(item);
    let recentes = lerStorage(STORAGE_RECENTES).filter((rec) => getChaveUnica(rec) !== chave);
    const dadosSalvar = item.tipo === 'comando'
      ? { id: item.dados.id, titulo: item.dados.titulo, desc: item.dados.desc, icone: item.dados.icone }
      : item.dados;
    recentes.unshift({ tipo: item.tipo, dados: dadosSalvar });
    if (recentes.length > MAX_RECENTES) recentes = recentes.slice(0, MAX_RECENTES);
    salvarStorage(STORAGE_RECENTES, recentes);
  }

  function limparRecentes(event) {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    localStorage.removeItem(STORAGE_RECENTES);
    indiceSelecionado = 0;
    notificar('info', 'Histórico limpo', 'Os acessos recentes foram removidos.');
    filtrar(inputEl?.value || '');
  }

  function usuarioTemAcesso(pagina) {
    if (typeof usuarioTemAcessoRota === 'function') {
      return usuarioTemAcessoRota(pagina.rota);
    }
    return true;
  }

  function escapeHTML(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function initStyles() {
    const antigo = document.getElementById('erp-cmd-palette-styles');
    if (antigo) antigo.remove();

    const style = document.createElement('style');
    style.id = 'erp-cmd-palette-styles';
    style.textContent = `
      .erp-cmd-backdrop {
        position: fixed;
        inset: 0;
        z-index: 99998;
        background: rgba(11, 17, 32, 0.65);
        backdrop-filter: blur(4px);
        -webkit-backdrop-filter: blur(4px);
        display: none;
        align-items: flex-start;
        justify-content: center;
        padding: 8vh 16px 16px;
        opacity: 0;
        transition: opacity 0.18s ease;
      }

      .erp-cmd-backdrop.show {
        opacity: 1;
      }

      .erp-cmd-box {
        width: 100%;
        max-width: 600px;
        background: var(--erp-surface, #ffffff);
        color: var(--erp-text, #1e293b);
        border: 1px solid var(--erp-border, #cbd5e1);
        border-radius: 14px;
        box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.45);
        overflow: hidden;
        transform: translateY(-10px) scale(0.98);
        transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      }

      .erp-cmd-backdrop.show .erp-cmd-box {
        transform: translateY(0) scale(1);
      }

      .erp-cmd-header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px 18px;
        background: var(--erp-surface, #ffffff);
        border-bottom: 1px solid var(--erp-border, #cbd5e1);
      }

      .erp-cmd-input {
        flex: 1;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        color: var(--erp-text, #1e293b);
        font-size: 0.96rem;
        font-family: inherit;
      }

      .erp-cmd-input::placeholder {
        color: var(--erp-muted, #64748b);
      }

      .erp-cmd-kbd {
        font-size: 0.72rem;
        font-weight: 600;
        padding: 4px 8px;
        border-radius: 6px;
        background: var(--erp-control-bg, #f1f5f9);
        color: var(--erp-muted, #64748b);
        border: 1px solid var(--erp-border, #cbd5e1);
        user-select: none;
        flex-shrink: 0;
        transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
      }

      button.erp-cmd-kbd:hover:not(:disabled) {
        background: var(--erp-control-hover, var(--erp-control-bg, #e2e8f0));
        color: var(--erp-text, #1e293b);
        border-color: var(--erp-primary, #2563eb);
      }

      .erp-cmd-submenu-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 16px;
        background: rgba(59, 130, 246, 0.1);
        border-bottom: 1px solid var(--erp-border, #cbd5e1);
        font-size: 0.84rem;
      }

      .erp-cmd-results {
        max-height: 390px;
        overflow-y: auto;
        padding: 8px;
        background: var(--erp-surface, #ffffff);
      }

      .erp-cmd-results::-webkit-scrollbar {
        width: 6px;
      }

      .erp-cmd-results::-webkit-scrollbar-thumb {
        background: var(--erp-border, #cbd5e1);
        border-radius: 999px;
      }

      .erp-cmd-section-title {
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: var(--erp-muted, #64748b);
        padding: 8px 12px 4px;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .erp-cmd-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 9px 12px;
        border-radius: 9px;
        cursor: pointer;
        color: var(--erp-text, #1e293b);
        transition: background 0.12s ease;
      }

      .erp-cmd-item.active,
      .erp-cmd-item:hover {
        background: var(--erp-control-bg, #f1f5f9);
      }

      .erp-cmd-item.active {
        outline: 1px solid var(--erp-primary, #2563eb);
      }

      .erp-cmd-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .erp-cmd-pin-btn,
      .erp-cmd-sub-btn {
        background: transparent;
        border: 1px solid transparent;
        border-radius: 6px;
        padding: 3px 7px;
        font-size: 0.88rem;
        line-height: 1;
        cursor: pointer;
        color: var(--erp-muted, #64748b);
        transition: all 0.15s ease;
      }

      .erp-cmd-pin-btn:hover {
        background: rgba(245, 158, 11, 0.15);
        color: #f59e0b;
      }

      .erp-cmd-pin-btn.pinned {
        color: #f59e0b;
      }

      .erp-cmd-sub-btn:hover {
        background: rgba(59, 130, 246, 0.16);
        color: var(--erp-primary, #2563eb);
        border-color: rgba(59, 130, 246, 0.3);
      }

      .erp-cmd-avatar {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: rgba(59, 130, 246, 0.16);
        color: var(--erp-primary, #2563eb);
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        font-size: 0.85rem;
        flex-shrink: 0;
      }

      .erp-cmd-page-icon {
        width: 36px;
        height: 36px;
        border-radius: 9px;
        background: rgba(16, 185, 129, 0.15);
        color: #10b981;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 1.05rem;
        flex-shrink: 0;
      }

      .erp-cmd-cmd-icon {
        width: 36px;
        height: 36px;
        border-radius: 9px;
        background: rgba(59, 130, 246, 0.15);
        color: var(--erp-primary, #2563eb);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 1.05rem;
        flex-shrink: 0;
      }
      .erp-cmd-footer {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        padding: 9px 16px;
        font-size: 0.76rem;
        color: var(--erp-muted, #64748b);
        background: var(--erp-control-bg, #f1f5f9);
        border-top: 1px solid var(--erp-border, #cbd5e1);
      }

      .erp-cmd-loading-banner {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        margin: 4px 4px 8px;
        border-radius: 9px;
        background: rgba(59, 130, 246, 0.12);
        border: 1px solid rgba(59, 130, 246, 0.25);
        color: var(--erp-primary, #2563eb);
        font-size: 0.84rem;
        font-weight: 500;
      }

      .erp-cmd-spinner {
        width: 16px;
        height: 16px;
        border: 2.5px solid rgba(59, 130, 246, 0.25);
        border-top-color: var(--erp-primary, #2563eb);
        border-radius: 50%;
        animation: erpCmdSpin 0.75s linear infinite;
        flex-shrink: 0;
      }

      .erp-cmd-skel {
        border-radius: 6px;
        background: linear-gradient(90deg, var(--erp-control-bg, #f1f5f9) 25%, var(--erp-border, #cbd5e1) 50%, var(--erp-control-bg, #f1f5f9) 75%);
        background-size: 200% 100%;
        animation: erpCmdShimmer 1.3s infinite;
      }

      @keyframes erpCmdSpin {
        to { transform: rotate(360deg); }
      }

      @keyframes erpCmdShimmer {
        0% { background-position: 200% 0; }
        100% { background-position: -200% 0; }
      }
    `;
    document.head.appendChild(style);
  }

  function criarDOM() {
    if (modalEl) return;
    initStyles();

    modalEl = document.createElement('div');
    modalEl.id = 'erp-command-palette';
    modalEl.className = 'erp-cmd-backdrop';
    modalEl.innerHTML = `
      <div class="erp-cmd-box" role="dialog" aria-modal="true" aria-label="Busca Rápida e Navegação">
        <div class="erp-cmd-header">
          <span id="erp-cmd-search-icon" style="font-size: 1.15rem; color: var(--erp-muted);">🔍</span>
          <input
            type="text"
            id="erp-cmd-input"
            class="erp-cmd-input"
            placeholder="Buscar estudante, comando ou digite > para páginas..."
            autocomplete="off"
          />
          <button type="button" id="erp-cmd-refresh" class="erp-cmd-kbd" style="cursor:pointer;" title="Atualizar lista de alunos">↻ Sincronizar</button>
          <span class="erp-cmd-kbd">ESC</span>
        </div>

        <div id="erp-cmd-submenu-header" class="erp-cmd-submenu-bar" style="display:none;"></div>

        <div id="erp-cmd-results" class="erp-cmd-results"></div>

        <div class="erp-cmd-footer">
          <span id="erp-cmd-footer-hint">↑↓ Navegar • Enter Abrir • <strong>Tab/→</strong> Ações do Aluno • <strong>&gt;</strong> Páginas e Comandos</span>
          <span id="erp-cmd-count">0 estudantes em cache</span>
        </div>
      </div>
    `;

    document.body.appendChild(modalEl);

    inputEl = document.getElementById('erp-cmd-input');
    listaEl = document.getElementById('erp-cmd-results');

    modalEl.addEventListener('mousedown', (e) => {
      if (e.target === modalEl) fechar();
    });

    inputEl.addEventListener('input', () => {
      indiceSelecionado = 0;
      filtrar(inputEl.value);
    });

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (resultadosAtuais.length > 0) {
          indiceSelecionado = (indiceSelecionado + 1) % resultadosAtuais.length;
          atualizarDestaque();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (resultadosAtuais.length > 0) {
          indiceSelecionado = (indiceSelecionado - 1 + resultadosAtuais.length) % resultadosAtuais.length;
          atualizarDestaque();
        }
      } else if (e.key === 'Tab' && !e.shiftKey) {
        const atual = resultadosAtuais.at(indiceSelecionado);
        if (!alunoSubmenuAtivo && atual && atual.tipo === 'aluno') {
          e.preventDefault();
          entrarSubmenuAluno(atual.dados);
        }
      } else if (e.key === 'ArrowRight') {
        const cursorNoFim = inputEl.selectionStart === inputEl.value.length;
        const atual = resultadosAtuais.at(indiceSelecionado);
        if (!alunoSubmenuAtivo && cursorNoFim && atual && atual.tipo === 'aluno') {
          e.preventDefault();
          entrarSubmenuAluno(atual.dados);
        }
      } else if (e.key === 'ArrowLeft') {
        const cursorNoInicio = inputEl.selectionStart === 0 && inputEl.selectionEnd === 0;
        if (alunoSubmenuAtivo && cursorNoInicio) {
          e.preventDefault();
          sairSubmenuAluno();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const escolhido = resultadosAtuais.at(indiceSelecionado);
        if (escolhido) executarItem(escolhido);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (alunoSubmenuAtivo) {
          sairSubmenuAluno();
        } else {
          fechar();
        }
      }
    });

    document.getElementById('erp-cmd-refresh')?.addEventListener('click', () => {
      carregarAlunos(true);
    });
  }
  function entrarSubmenuAluno(aluno) {
    if (!aluno) return;
    alunoSubmenuAtivo = aluno;
    termoAntesSubmenu = inputEl?.value || '';
    indiceSelecionado = 0;

    if (inputEl) {
      inputEl.value = '';
      inputEl.placeholder = `Filtrar ação rápida para ${aluno.nome}...`;
    }

    const subHeader = document.getElementById('erp-cmd-submenu-header');
    if (subHeader) {
      subHeader.style.display = 'flex';
      subHeader.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
          <span style="font-weight:700; color:var(--erp-primary);">⚡ Ações Rápidas:</span>
          <span style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHTML(aluno.nome)}</span>
          <small style="color:var(--erp-muted);">(Mat: ${escapeHTML(aluno.matricula || '-')})</small>
        </div>
        <button type="button" class="erp-cmd-kbd" style="cursor:pointer;" onclick="CommandPalett.sairSubmenuAluno()">← Voltar (Esc)</button>
      `;
    }

    const footerHint = document.getElementById('erp-cmd-footer-hint');
    if (footerHint) {
      footerHint.innerHTML = '↑↓ Escolher ação • <strong>Enter</strong> Executar • <strong>← / Esc</strong> Voltar para busca';
    }

    filtrar('');
  }

  function sairSubmenuAluno() {
    alunoSubmenuAtivo = null;
    indiceSelecionado = 0;

    const subHeader = document.getElementById('erp-cmd-submenu-header');
    if (subHeader) {
      subHeader.style.display = 'none';
      subHeader.innerHTML = '';
    }

    const footerHint = document.getElementById('erp-cmd-footer-hint');
    if (footerHint) {
      footerHint.innerHTML = '↑↓ Navegar • Enter Abrir • <strong>Tab/→</strong> Ações do Aluno • <strong>&gt;</strong> Páginas e Comandos';
    }

    if (inputEl) {
      inputEl.placeholder = 'Buscar estudante, comando ou digite > para páginas...';
      inputEl.value = termoAntesSubmenu;
      inputEl.focus();
    }

    filtrar(termoAntesSubmenu);
  }

  function abrirSubmenuPorIndice(idx, event) {
    if (event) {
      event.stopPropagation();
      event.preventDefault();
    }
    const item = resultadosAtuais.at(Number(idx));
    if (item && item.tipo === 'aluno') {
      entrarSubmenuAluno(item.dados);
    }
  }

  function renderizarBlocoLoadingAlunos() {
    const linhasSkeleton = Array(4).fill(`
      <div style="padding:10px 12px; display:flex; align-items:center; gap:12px;">
        <span class="erp-cmd-skel" style="width:36px; height:36px; border-radius:50%; flex-shrink:0;"></span>
        <div style="flex:1;">
          <span class="erp-cmd-skel" style="width:58%; height:14px; display:block; margin-bottom:6px;"></span>
          <span class="erp-cmd-skel" style="width:38%; height:11px; display:block;"></span>
        </div>
      </div>
    `).join('');

    return `
      <div class="erp-cmd-section-title">Estudantes</div>
      <div class="erp-cmd-loading-banner">
        <span class="erp-cmd-spinner"></span>
        <span>Carregando base de estudantes pela primeira vez...</span>
      </div>
      ${linhasSkeleton}
    `;
  }

  function atualizarEstadoUI(emCarregamento) {
    const countEl = document.getElementById('erp-cmd-count');
    const refreshBtn = document.getElementById('erp-cmd-refresh');
    const searchIcon = document.getElementById('erp-cmd-search-icon');

    if (emCarregamento) {
      if (countEl) countEl.textContent = 'Carregando estudantes...';
      if (refreshBtn) {
        refreshBtn.disabled = true;
        refreshBtn.style.opacity = '0.6';
        refreshBtn.textContent = '⏳ Carregando...';
      }
      if (searchIcon) {
        searchIcon.innerHTML = '<span class="erp-cmd-spinner" style="display:inline-block; vertical-align:middle;"></span>';
      }
    } else {
      if (countEl) countEl.textContent = `${alunosCache.length} estudantes em cache`;
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.style.opacity = '1';
        refreshBtn.textContent = '↻ Sincronizar';
      }
      if (searchIcon) {
        searchIcon.textContent = '🔍';
      }
    }
  }

  async function carregarAlunos(forcar = false) {
    if (carregando) return;
    if (!forcar && alunosCache.length > 0) {
      filtrar(inputEl?.value || '');
      return;
    }

    carregando = true;
    atualizarEstadoUI(true);
    filtrar(inputEl?.value || '');

    try {
      if (window.SupabaseDataService && window.DataCatalog) {
        const entMeta = window.DataCatalog.obterEntidade?.('alunos') || {};
        const schemaTemp = {
          id: 'alunos',
          entidadeId: 'alunos',
          tabela: entMeta.tabelaSupabase || 'alunos',
          chavePrimaria: entMeta.chavePrimaria || 'id',
          selectJoin: 'id, matricula, nome, cpf, enturmacao(ano_vigencia)',
          limite: 5000,
          campos: []
        };
        const lista = await window.SupabaseDataService.buscar(schemaTemp, null);
        if (Array.isArray(lista)) {
          const anoAtual = new Date().getFullYear();
          alunosCache = lista.map((a) => ({
            ...a,
            status: a.status || (Array.isArray(a.enturmacao) && a.enturmacao.some((e) => Number(e.ano_vigencia) === anoAtual) ? 'ativo' : 'inativo')
          }));
        }
      } else if (typeof erpApiGet === 'function') {
        const res = await erpApiGet({ recurso: 'alunos', pagina: 1, itensPorPagina: 5000 }, { silencioso: true });
        if (res && res.success && Array.isArray(res.data)) alunosCache = res.data;
      }
    } catch (e) {
      console.warn('[CommandPalette] Falha ao carregar estudantes:', e);
    } finally {
      carregando = false;
      atualizarEstadoUI(false);
      filtrar(inputEl?.value || '');
    }
  }
  function filtrar(termoBruto) {
    if (alunoSubmenuAtivo) {
      const termoSub = String(termoBruto || '').toLowerCase().trim();
      const acoes = obterSubAcoesAluno()
        .filter((a) => !termoSub || a.titulo.toLowerCase().includes(termoSub) || a.desc.toLowerCase().includes(termoSub))
        .map((a) => ({
          tipo: 'subacao',
          dados: a,
          aluno: alunoSubmenuAtivo,
          secao: `Ações Imediatas • ${alunoSubmenuAtivo.nome}`
        }));

      resultadosAtuais = acoes;
      renderizarLista(termoSub, false, false);
      return;
    }

    const raw = String(termoBruto || '').trim();
    const apenasPaginas = raw.startsWith('>');
    const termo = (apenasPaginas ? raw.slice(1) : raw).toLowerCase().trim();

    const comandosFiltrados = obterComandosSistema()
      .filter((c) => !termo || c.titulo.toLowerCase().includes(termo) || c.desc.toLowerCase().includes(termo) || c.keywords.toLowerCase().includes(termo))
      .map((c) => ({ tipo: 'comando', dados: c, secao: '⚡ Comandos Rápidos' }));

    const paginasFiltradas = obterPaginasSistema().filter((p) => {
      if (!usuarioTemAcesso(p)) return false;
      if (!termo) return true;
      return (
        p.titulo.toLowerCase().includes(termo) ||
        p.desc.toLowerCase().includes(termo) ||
        p.rota.toLowerCase().includes(termo) ||
        p.keywords.toLowerCase().includes(termo)
      );
    }).map((p) => ({ tipo: 'pagina', dados: p, secao: 'Páginas & Módulos' }));

    if (apenasPaginas) {
      resultadosAtuais = [...comandosFiltrados, ...paginasFiltradas];
      renderizarLista(termo, true, false);
      return;
    }

    if (!termo) {
      const favoritos = obterFavoritos().map((f) => ({ ...f, secao: '⭐ Favoritos Fixados' }));
      const chavesFav = new Set(favoritos.map(getChaveUnica));

      const recentes = obterRecentes()
        .filter((r) => !chavesFav.has(getChaveUnica(r)))
        .map((r) => ({ ...r, secao: '🕒 Recentes' }));

      const chavesTopo = new Set([...chavesFav, ...recentes.map(getChaveUnica)]);

      const comandosSugeridos = comandosFiltrados.filter((c) => !chavesTopo.has(getChaveUnica(c)));
      const paginasSugeridas = paginasFiltradas.filter((p) => !chavesTopo.has(getChaveUnica(p))).slice(0, 3);

      if (carregando && alunosCache.length === 0) {
        resultadosAtuais = [...favoritos, ...recentes, ...comandosSugeridos, ...paginasSugeridas];
        renderizarLista('', false, true);
        return;
      }

      const alunosSugeridos = alunosCache
        .map((a) => ({ tipo: 'aluno', dados: a, secao: 'Estudantes' }))
        .filter((a) => !chavesTopo.has(getChaveUnica(a)))
        .slice(0, 5);

      resultadosAtuais = [...favoritos, ...recentes, ...comandosSugeridos, ...paginasSugeridas, ...alunosSugeridos];
      renderizarLista('', false, false);
      return;
    }

    if (carregando && alunosCache.length === 0) {
      resultadosAtuais = [...comandosFiltrados, ...paginasFiltradas.slice(0, 4)];
      renderizarLista(termo, false, true);
      return;
    }

    const alunosFiltrados = alunosCache
      .filter((a) => {
        const turmaStr = `${a.serie || ''} ${a.turma || ''} ${a.turno || ''}`.toLowerCase();
        return (
          String(a.nome || '').toLowerCase().includes(termo) ||
          String(a.matricula || '').toLowerCase().includes(termo) ||
          String(a.cpf || '').toLowerCase().includes(termo) ||
          turmaStr.includes(termo)
        );
      })
      .slice(0, 10)
      .map((a) => ({ tipo: 'aluno', dados: a, secao: 'Estudantes' }));

    resultadosAtuais = [...comandosFiltrados, ...paginasFiltradas.slice(0, 4), ...alunosFiltrados];
    renderizarLista(termo, false, false);
  }
  function renderizarLista(termo, apenasPaginas, exibindoLoadingAlunos = false) {
    if (!listaEl) return;

    if (!resultadosAtuais.length && !exibindoLoadingAlunos) {
      listaEl.innerHTML = [
        '<div style="padding: 28px 16px; text-align: center; color: var(--erp-muted); font-size: 0.9rem;">',
        `Nenhum resultado encontrado para "<strong>${escapeHTML(termo)}</strong>".`,
        '</div>'
      ].join('');
      return;
    }

    const partesHtml = [];
    let secaoAtual = '';

    resultadosAtuais.forEach((item, idx) => {
      const novaSecao = item.secao || (item.tipo === 'pagina' ? 'Páginas & Módulos' : 'Estudantes');
      if (novaSecao !== secaoAtual) {
        secaoAtual = novaSecao;
        let acaoSecao = '';
        if (secaoAtual.includes('Favoritos')) {
          acaoSecao = `<span>${obterFavoritos().length}/${MAX_FAVORITOS}</span>`;
        } else if (secaoAtual.includes('Recentes')) {
          acaoSecao = `<button type="button" onclick="CommandPalette.limparRecentes(event)" title="Limpar histórico de recentes" style="background:none; border:none; color:var(--erp-muted); font-size:0.72rem; font-weight:600; cursor:pointer; padding:2px 6px; border-radius:4px;" onmouseover="this.style.color='#ef4444'; this.style.background='rgba(239,68,68,0.1)'" onmouseout="this.style.color='var(--erp-muted)'; this.style.background='none'">🗑️ Limpar</button>`;
        }
        partesHtml.push(`<div class="erp-cmd-section-title"><span>${escapeHTML(secaoAtual)}</span>${acaoSecao}</div>`);
      }

      const activeClass = idx === indiceSelecionado ? 'active' : '';

      if (item.tipo === 'subacao') {
        const sub = item.dados;
        partesHtml.push(
          `<div class="erp-cmd-item ${activeClass}" data-cmd-idx="${idx}" onclick="CommandPalett.selecionarPorIndice(${idx})" onmouseenter="CommandPalett.destacarIndice(${idx})">` +
            '<div style="display:flex; align-items:center; gap:12px; min-width:0;">' +
              `<div class="erp-cmd-page-icon">${sub.icone}</div>` +
              '<div style="min-width:0;">' +
                `<div style="font-weight: 600; font-size: 0.92rem;">${escapeHTML(sub.titulo)}</div>` +
                `<div style="font-size: 0.78rem; color: var(--erp-muted);">${escapeHTML(sub.desc)}</div>` +
              '</div>' +
            '</div>' +
            '<div class="erp-cmd-actions">' +
              `<span class="erp-cmd-kbd">${escapeHTML(sub.atalho || 'Executar')} ↵</span>` +
            '</div>' +
          '</div>'
        );
        return;
      }

      const fixado = isFavorito(item);
      const botaoFavorito = `<button type="button" class="erp-cmd-pin-btn ${fixado ? 'pinned' : ''}" title="${fixado ? 'Remover dos favoritos' : 'Fixar nos favoritos (máx. 3)'}" onclick="CommandPalett.alternarFavorito(${idx}, event)">${fixado ? '★' : '☆'}</button>`;

      if (item.tipo === 'comando') {
        const c = item.dados;
        partesHtml.push(
          `<div class="erp-cmd-item ${activeClass}" data-cmd-idx="${idx}" onclick="CommandPalett.selecionarPorIndice(${idx})" onmouseenter="CommandPalett.destacarIndice(${idx})">` +
            '<div style="display:flex; align-items:center; gap:12px; min-width:0;">' +
              `<div class="erp-cmd-cmd-icon">${c.icone || '⚡'}</div>` +
              '<div style="min-width:0;">' +
                `<div style="font-weight: 600; font-size: 0.92rem;">${escapeHTML(c.titulo)}</div>` +
                `<div style="font-size: 0.78rem; color: var(--erp-muted);">${escapeHTML(c.desc)}</div>` +
              '</div>' +
            '</div>' +
            `<div class="erp-cmd-actions">${botaoFavorito}<span class="erp-cmd-kbd">Executar ↵</span></div>` +
          '</div>'
        );
      } else if (item.tipo === 'pagina') {
        const p = item.dados;
        partesHtml.push(
          `<div class="erp-cmd-item ${activeClass}" data-cmd-idx="${idx}" onclick="CommandPalett.selecionarPorIndice(${idx})" onmouseenter="CommandPalett.destacarIndice(${idx})">` +
            '<div style="display:flex; align-items:center; gap:12px; min-width:0;">' +
              `<div class="erp-cmd-page-icon">${p.icone}</div>` +
              '<div style="min-width:0;">' +
                `<div style="font-weight: 600; font-size: 0.92rem;">${escapeHTML(p.titulo)}</div>` +
                `<div style="font-size: 0.78rem; color: var(--erp-muted);">${escapeHTML(p.desc)}</div>` +
              '</div>' +
            '</div>' +
            `<div class="erp-cmd-actions">${botaoFavorito}<span class="erp-cmd-kbd">Ir ↵</span></div>` +
          '</div>'
        );
      } else {
        const a = item.dados;
        const palavras = String(a.nome || 'AL').trim().split(/\s+/);
        const iniciais = ((palavras.at(0)?.slice(0, 1) || 'A') + (palavras.length > 1 ? palavras.at(-1)?.slice(0, 1) : '')).toUpperCase();
        const turmaInfo = [a.serie, a.turma ? `Turma ${a.turma}` : '', a.turno].filter(Boolean).join(' • ') || 'Sem turma';
        const isAtivo = String(a.status || '').toLowerCase() === 'ativo';

        partesHtml.push(
          `<div class="erp-cmd-item ${activeClass}" data-cmd-idx="${idx}" onclick="CommandPalett.selecionarPorIndice(${idx})" onmouseenter="CommandPalett.destacarIndice(${idx})">` +
            '<div style="display:flex; align-items:center; gap:12px; min-width:0;">' +
              `<div class="erp-cmd-avatar">${iniciais}</div>` +
              '<div style="min-width:0;">' +
                `<div style="font-weight: 600; font-size: 0.92rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHTML(a.nome)}</div>` +
                `<div style="font-size: 0.78rem; color: var(--erp-muted);">Mat: <strong>${escapeHTML(a.matricula || '-')}</strong> • ${escapeHTML(turmaInfo)}</div>` +
              '</div>' +
            '</div>' +
            '<div class="erp-cmd-actions">' +
              `<button type="button" class="erp-cmd-sub-btn" title="Ações rápidas do estudante (Tab ou →)" onclick="CommandPalett.abrirSubmenuPorIndice(${idx}, event)">⚡</button>` +
              botaoFavorito +
              `<span class="erp-badge ${isAtivo ? 'ativo' : 'inativo'}" style="flex-shrink:0;">${escapeHTML(a.status || 'ativo')}</span>` +
            '</div>' +
          '</div>'
        );
      }
    });

    if (exibindoLoadingAlunos && !apenasPaginas) {
      partesHtml.push(renderizarBlocoLoadingAlunos());
    }

    listaEl.innerHTML = partesHtml.join('');
  }
  function atualizarDestaque() {
    if (!listaEl) return;
    const itens = listaEl.querySelectorAll('.erp-cmd-item');
    itens.forEach((el, idx) => {
      el.classList.toggle('active', idx === indiceSelecionado);
      if (idx === indiceSelecionado) el.scrollIntoView({ block: 'nearest' });
    });
  }

  function destacarIndice(idx) {
    indiceSelecionado = Number(idx);
    atualizarDestaque();
  }

  function selecionarPorIndice(idx) {
    const item = resultadosAtuais.at(Number(idx));
    if (item) executarItem(item);
  }

  async function focarAlunoNaTela(aluno, painelAlvoId = null) {
    if (!aluno) return;
    const engine = window.ScreenBuilderEngine;

    if (window.location.hash !== '#alunos' && engine?.menuConfig?.itensMap?.['alunos']) {
      window.location.hash = '#alunos';
      await new Promise((r) => setTimeout(r, 180));
    }

    const instAlunos = engine?.instancias?.['alunos'];
    if (!instAlunos) return;

    const filtroAluno = aluno.matricula
      ? { matricula: aluno.matricula }
      : { nome: aluno.nome };

    instAlunos.state.filtrosAtivos = filtroAluno;
    instAlunos.state.filtroServidorAtivo = true;
    instAlunos.state.paginaAtual = 1;

    await instAlunos.carregarDados(null, true, true);

    const fb = window.FilterBarManager?.obter?.('fb-alunos');
    if (fb) {
      fb.definirValores?.(filtroAluno);
      fb.abrir?.();
    }

    const idx = instAlunos.state.registros.findIndex(
      (r) => String(r[instAlunos.schema.chavePrimaria]) === String(aluno.id) || (aluno.matricula && r.matricula === aluno.matricula)
    );

    if (idx >= 0 && typeof instAlunos.selecionarPorIndice === 'function') {
      await instAlunos.selecionarPorIndice(idx, false);
    }

    if (painelAlvoId) {
      const painelEl = document.querySelector(`[data-screen-id="${painelAlvoId}"]`);
      painelEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  async function executarSubAcaoAluno(subacao, aluno) {
    registrarRecente({ tipo: 'aluno', dados: aluno });
    fechar();

    sessionStorage.setItem('erp_acao_rapida_aluno', JSON.stringify(aluno));

    if (typeof subacao.executar === 'function') {
      await subacao.executar(aluno);
      return;
    }

    const destino = typeof subacao.hashDestino === 'function'
      ? subacao.hashDestino(aluno)
      : `#${subacao.rota}`;

    window.location.hash = destino;
  }

  async function executarItem(item) {
    if (item.tipo === 'subacao') {
      await executarSubAcaoAluno(item.dados, item.aluno);
      return;
    }

    if (item.tipo === 'comando') {
      registrarRecente({ tipo: 'comando', dados: item.dados });
      fechar();
      const cmdAtual = obterComandosSistema().find((c) => c.id === item.dados.id) || item.dados;
      if (typeof cmdAtual.executar === 'function') {
        await cmdAtual.executar();
      }
      return;
    }

    registrarRecente({ tipo: item.tipo, dados: item.dados });

    if (item.tipo === 'pagina') {
      fechar();
      window.location.hash = `#${item.dados.rota}`;
      return;
    }

    const aluno = item.dados;
    fechar();
    await focarAlunoNaTela(aluno);
  }
  function abrir(modoInicial = '') {
    if (fecharTimer) {
      clearTimeout(fecharTimer);
      fecharTimer = null;
    }

    criarDOM();
    alunoSubmenuAtivo = null;
    termoAntesSubmenu = '';
    indiceSelecionado = 0;

    const subHeader = document.getElementById('erp-cmd-submenu-header');
    if (subHeader) {
      subHeader.style.display = 'none';
      subHeader.innerHTML = '';
    }

    const footerHint = document.getElementById('erp-cmd-footer-hint');
    if (footerHint) {
      footerHint.innerHTML = '↑↓ Navegar • Enter Abrir • <strong>Tab/→</strong> Ações do Aluno • <strong>&gt;</strong> Páginas e Comandos';
    }

    modalEl.style.display = 'flex';
    inputEl.placeholder = 'Buscar estudante, comando ou digite > para páginas...';
    inputEl.value = modoInicial;

    requestAnimationFrame(() => {
      modalEl.classList.add('show');
      inputEl.focus();
      if (!modoInicial) inputEl.select();
    });

    if (modoInicial.startsWith('>')) {
      filtrar(modoInicial);
      if (alunosCache.length === 0) carregarAlunos(false);
    } else {
      carregarAlunos(false);
    }
  }

  function fechar() {
    if (!modalEl) return;
    alunoSubmenuAtivo = null;
    modalEl.classList.remove('show');
    if (fecharTimer) clearTimeout(fecharTimer);
    fecharTimer = setTimeout(() => {
      modalEl.style.display = 'none';
      fecharTimer = null;
    }, 180);
  }

  function alternar() {
    const agora = Date.now();
    if (agora - ultimoToggleAt < 220) return;
    ultimoToggleAt = agora;

    const estaVisivel = modalEl && modalEl.classList.contains('show') && modalEl.style.display === 'flex';
    if (estaVisivel) fechar();
    else abrir('');
  }

  function init() {
    if (listenerRegistrado || window._nexusCmdPaletteKeydownBound) return;
    listenerRegistrado = true;
    window._nexusCmdPaletteKeydownBound = true;

    document.addEventListener('keydown', (e) => {
      if (e.repeat) return;

      const tecla = String(e.key || '').toLowerCase();
      const ctrlOuCmd = e.ctrlKey || e.metaKey;

      if (ctrlOuCmd && !e.altKey && !e.shiftKey && tecla === 'k') {
        e.preventDefault();
        e.stopImmediatePropagation();
        alternar();
        return;
      }

      if (ctrlOuCmd && !e.altKey && !e.shiftKey && tecla === 'p') {
        e.preventDefault();
        e.stopImmediatePropagation();
        abrir('>');
      }
    }, true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    init,
    abrir,
    fechar,
    alternar,
    destacarIndice,
    selecionarPorIndice,
    alternarFavorito,
    abrirSubmenuPorIndice,
    sairSubmenuAluno,
    limparRecentes
  };
})();
