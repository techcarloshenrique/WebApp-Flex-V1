/**
 * Nexus ERP - TreeMenuRenderer.js
 * Renderizador visual de árvore hierárquica tabular com expansão assíncrona em lotes,
 * spinner no botão de toggle e linha skeleton para grupos grandes.
 */
(function (window) {
  'use strict';

  const STORAGE_EXPANDED_KEY = 'nexus_menu_tree_expanded_v1';
  const LOTE_RENDER = 60;

  function _escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _obterExpandidos() {
    try {
      const raw = localStorage.getItem(STORAGE_EXPANDED_KEY);
      const arr = raw ? JSON.parse(raw) : null;
      return Array.isArray(arr) ? new Set(arr.map((v) => Number(v))) : null;
    } catch {
      return null;
    }
  }

  function _salvarExpandidos(setIds) {
    try {
      localStorage.setItem(STORAGE_EXPANDED_KEY, JSON.stringify(Array.from(setIds).map((v) => Number(v))));
    } catch {}
  }

  function _construirListaHierarquica(registros) {
    const mapa = new Map();
    const raizes = [];

    (registros || []).forEach((reg) => {
      const idNum = Number(reg.id);
      const supNum = reg.grupo_superior ? Number(reg.grupo_superior) : null;
      mapa.set(idNum, { ...reg, id: idNum, grupo_superior: supNum, _filhos: [] });
    });

    mapa.forEach((no) => {
      if (no.grupo_superior && mapa.has(no.grupo_superior)) {
        mapa.get(no.grupo_superior)._filhos.push(no);
      } else {
        raizes.push(no);
      }
    });

    const ordenar = (lista) => {
      lista.sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
      lista.forEach((item) => ordenar(item._filhos));
    };
    ordenar(raizes);

    return { raizes };
  }

  function _renderizarGuias(ancestraisContinua, nivel, ehUltimo, temFilhosAbertos) {
    let html = '<span class="nexus-tree-guides" aria-hidden="true">';
    for (let i = 1; i < nivel; i++) {
      html += `<span class="nexus-tree-guide-seg ${ancestraisContinua[i] ? 'is-line' : ''}"></span>`;
    }
    if (nivel > 0) {
      html += `<span class="nexus-tree-guide-seg ${ehUltimo ? 'is-elbow' : 'is-tee'}"></span>`;
    }
    if (temFilhosAbertos) {
      html += '<span class="nexus-tree-guide-seg is-trunk"></span>';
    }
    html += '</span>';
    return html;
  }

  function _renderizarIcone(no) {
    const nivel = (no.nivel_arvore || '').toLowerCase();
    if (nivel === 'separador') {
      return '<span class="nexus-tree-icon is-sep">—</span>';
    }
    if (no.icone_svg && String(no.icone_svg).trim().startsWith('<svg')) {
      return `<span class="nexus-tree-icon">${no.icone_svg}</span>`;
    }
    if (no._ehGrupo) {
      return `<span class="nexus-tree-icon is-folder"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>`;
    }
    return `<span class="nexus-tree-icon is-leaf"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></span>`;
  }

  const TreeMenuRenderer = {
    _pendentesPorTela: new Map(),
    _expandindoIds: new Set(),
    _renderTokens: new Map(),

    injetarEstilos() {
      const prev = document.getElementById('nexus-tree-menu-styles');
      if (prev) prev.remove();

      const style = document.createElement('style');
      style.id = 'nexus-tree-menu-styles';
      style.textContent = `
        @keyframes nexus-tree-spin { to { transform: rotate(360deg); } }
        @keyframes nexus-tree-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        .nexus-tree-shell { display: flex; flex-direction: column; height: 100%; min-height: 0; --tree-guide-color: rgba(100, 116, 139, 0.38); }
        [data-color-scheme="dark"] .nexus-tree-shell { --tree-guide-color: rgba(148, 163, 184, 0.35); }
        .nexus-tree-table-wrap { flex: 1; overflow: auto; min-height: 0; }
        .nexus-tree-table { width: max-content; min-width: 100%; border-collapse: collapse; table-layout: auto; }
        .nexus-tree-table thead th { position: relative; white-space: nowrap; }
        .nexus-tree-table tbody tr.nexus-tree-row { height: 32px !important; min-height: 32px !important; max-height: 32px !important; cursor: pointer; }
        .nexus-tree-table tbody tr.nexus-tree-row.nexus-inline-editing { height: auto !important; min-height: 36px !important; max-height: none !important; }
        .nexus-tree-table tbody tr.nexus-tree-row.is-inactive { opacity: 0.52; }
        .nexus-tree-table tbody tr.nexus-tree-row.is-order-dirty td:first-child { box-shadow: inset 3px 0 0 var(--primary-color, #2563eb); }
        .nexus-tree-table tbody tr.nexus-tree-row td { padding: 0 8px !important; height: 32px !important; vertical-align: middle; white-space: nowrap; }
        .nexus-tree-table tbody tr.nexus-tree-row td.nexus-cell-id,
        .nexus-tree-table tbody tr.nexus-tree-row td.nexus-cell-readonly,
        .nexus-tree-table tbody tr.nexus-tree-row td.nexus-cell-readonly * { color: #f87171 !important; font-weight: 600; }
        [data-color-scheme="dark"] .nexus-tree-table tbody tr.nexus-tree-row td.nexus-cell-id,
        [data-color-scheme="dark"] .nexus-tree-table tbody tr.nexus-tree-row td.nexus-cell-readonly,
        [data-color-scheme="dark"] .nexus-tree-table tbody tr.nexus-tree-row td.nexus-cell-readonly * { color: #f87171 !important; }
        .nexus-tree-table tbody tr.nexus-tree-row.nexus-inline-editing td { padding: 4px 6px !important; height: auto !important; }
        .nexus-tree-table tbody tr.nexus-tree-row td.nexus-tree-primary-cell { padding-top: 0 !important; padding-bottom: 0 !important; }
        .nexus-tree-left { position: relative; display: flex !important; align-items: stretch !important; gap: 0 !important; min-width: 0; height: 32px !important; }
        .nexus-tree-guides { display: inline-flex !important; align-items: stretch !important; height: 32px !important; flex-shrink: 0; }
        .nexus-tree-guide-seg { position: relative; width: 22px; height: 32px !important; display: inline-block; flex-shrink: 0; }
        .nexus-tree-guide-seg.is-line::before { content: ''; position: absolute; left: 10px; top: 0; height: 32px; width: 1px; background-color: var(--tree-guide-color) !important; }
        .nexus-tree-guide-seg.is-tee::before { content: ''; position: absolute; left: 10px; top: 0; height: 32px; width: 1px; background-color: var(--tree-guide-color) !important; }
        .nexus-tree-guide-seg.is-tee::after { content: ''; position: absolute; left: 10px; top: 15px; width: 12px; height: 1px; background-color: var(--tree-guide-color) !important; }
        .nexus-tree-guide-seg.is-elbow::before { content: ''; position: absolute; left: 10px; top: 0; height: 16px; width: 1px; background-color: var(--tree-guide-color) !important; }
        .nexus-tree-guide-seg.is-elbow::after { content: ''; position: absolute; left: 10px; top: 15px; width: 12px; height: 1px; background-color: var(--tree-guide-color) !important; }
        .nexus-tree-guide-seg.is-trunk { width: 0 !important; overflow: visible !important; }
        .nexus-tree-guide-seg.is-trunk::before { content: ''; position: absolute; left: 10px; top: 22px; height: 10px; width: 1px; background-color: var(--tree-guide-color) !important; }
        .nexus-tree-toggle { width: 22px; height: 32px !important; border: none !important; background: transparent !important; cursor: pointer; color: inherit; display: inline-flex; align-items: center; justify-content: center; padding: 0; font-size: 11px; opacity: 0.85; flex-shrink: 0; z-index: 1; }
        .nexus-tree-toggle:hover { opacity: 1; color: var(--primary-color, #2563eb); }
        .nexus-tree-toggle.is-loading { pointer-events: none; opacity: 1; color: var(--primary-color, #2563eb); }
        .nexus-tree-toggle.is-loading svg { animation: nexus-tree-spin 0.7s linear infinite; }
        .nexus-tree-toggle.is-placeholder { width: 4px; visibility: hidden; pointer-events: none; }
        .nexus-tree-icon { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 32px !important; margin-right: 6px; flex-shrink: 0; border: none !important; background: transparent !important; box-shadow: none !important; padding: 0; color: inherit; opacity: 0.85; }
        .nexus-tree-icon svg { width: 16px; height: 16px; display: block; border: none !important; background: transparent !important; }
        .nexus-tree-title { display: inline-flex; align-items: center; height: 32px; font-weight: 500; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .nexus-tree-row.is-group .nexus-tree-title { font-weight: 600; }
        .nexus-tree-skeleton-row td { padding: 0 8px !important; height: 32px !important; vertical-align: middle; }
        .nexus-tree-skel-bar { display: inline-block; height: 12px; width: 72%; min-width: 60px; border-radius: 4px; background: linear-gradient(90deg, rgba(148,163,184,0.18) 25%, rgba(148,163,184,0.36) 50%, rgba(148,163,184,0.18) 75%); background-size: 200% 100%; animation: nexus-tree-shimmer 1.1s infinite linear; }
      `;
      document.head.appendChild(style);
    },
    _montarListaPlana(registros, expandidos = null) {
      const { raizes } = _construirListaHierarquica(registros || []);
      const nos = [];

      const coletar = (lista, nivel = 0, oculto = false, ancestraisContinua = []) => {
        lista.forEach((no, idx) => {
          const ehUltimo = idx === lista.length - 1;
          const nivelNorm = String(no.nivel_arvore || '').toLowerCase().trim();
          const ehGrupo = nivelNorm === 'grupo' || (nivelNorm !== 'separador' && no._filhos.length > 0);
          const colapsado = expandidos ? !expandidos.has(no.id) : false;

          nos.push({
            ...no,
            _nivel: nivel,
            _ehGrupo: ehGrupo,
            _ehUltimo: ehUltimo,
            _colapsado: colapsado,
            _ancestraisContinua: [...ancestraisContinua],
            _temFilhos: no._filhos.length > 0,
            _ocultoPorColapso: oculto,
            _irmaoAnterior: idx > 0 ? lista[idx - 1] : null,
            _irmaoProximo: !ehUltimo ? lista[idx + 1] : null
          });

          coletar(no._filhos, nivel + 1, oculto || colapsado, [...ancestraisContinua, !ehUltimo]);
        });
      };

      coletar(raizes, 0, false, []);
      return nos;
    },

    _criarElementoLinha(no, contexto) {
      const {
        schema, campos, idxColArvore, ativoId, pendMapa,
        obterEstiloLargura, ehColunaSomenteLeitura, formatarCelulaColuna
      } = contexto;

      const sel = Number(no[schema.chavePrimaria]) === ativoId;
      const ehSep = (no.nivel_arvore || '').toLowerCase() === 'separador';
      const sujo = Boolean(pendMapa && pendMapa.has(no.id));
      const carregando = this._expandindoIds.has(no.id);

      const svgToggle = carregando
        ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>'
        : (no._colapsado
            ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>'
            : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>');

      const tdsHtml = campos.map((c, idx) => {
        const estiloCol = obterEstiloLargura(c, idx);
        const ehColunaId = c.nome === 'id' || c.nome === schema.chavePrimaria;
        const ehRo = ehColunaSomenteLeitura(c);

        if (idx === idxColArvore) {
          const texto = ehSep ? '─── Separador Visual ───' : _escapeHtml(no[c.nome] || no.nome_arvore || no.titulo || no.chave);
          const classesTd = [
            'nexus-tree-primary-cell',
            ehColunaId ? 'nexus-cell-id' : '',
            ehRo ? 'nexus-cell-readonly' : ''
          ].filter(Boolean).join(' ');
          return `
            <td class="${classesTd}" style="${estiloCol}">
              <div class="nexus-tree-left">
                ${_renderizarGuias(no._ancestraisContinua, no._nivel, no._ehUltimo, no._temFilhos && !no._colapsado)}
                <button type="button" class="nexus-tree-toggle ${no._temFilhos ? '' : 'is-placeholder'} ${carregando ? 'is-loading' : ''}" data-tree-toggle="${no.id}" title="Expandir / Recolher" ${carregando ? 'disabled' : ''}>${svgToggle}</button>
                ${_renderizarIcone(no)}
                <span class="nexus-tree-title">${texto}</span>
              </div>
            </td>
          `;
        }
        const classesTd = [
          ehColunaId ? 'nexus-cell-id' : '',
          ehRo ? 'nexus-cell-readonly' : ''
        ].filter(Boolean).join(' ');
        const clsAttr = classesTd ? ` class="${classesTd}"` : '';
        return `<td${clsAttr} style="${estiloCol}">${formatarCelulaColuna(no, c)}</td>`;
      }).join('');

      const tr = document.createElement('tr');
      tr.className = `nexus-tree-row ${no._ehGrupo ? 'is-group' : ''} ${sel ? 'is-selected' : ''} ${no.ativo === false ? 'is-inactive' : ''} ${sujo ? 'is-order-dirty' : ''}`;
      tr.setAttribute('data-node-id', String(no.id));
      tr.innerHTML = `<td class="nexus-row-header" aria-hidden="true"></td>${tdsHtml}`;
      return tr;
    },

    _criarLinhaSkeleton(noPai, campos, idxColArvore, obterEstiloLargura) {
      const tr = document.createElement('tr');
      tr.className = 'nexus-tree-row nexus-tree-skeleton-row';
      tr.setAttribute('data-skeleton-for', String(noPai.id));

      const nivelFilho = (noPai._nivel || 0) + 1;
      const ancestraisFilho = [...(noPai._ancestraisContinua || []), !noPai._ehUltimo];

      const tdsHtml = campos.map((c, idx) => {
        const estiloCol = obterEstiloLargura(c, idx);
        if (idx === idxColArvore) {
          return `
            <td class="nexus-tree-primary-cell" style="${estiloCol}">
              <div class="nexus-tree-left">
                ${_renderizarGuias(ancestraisFilho, nivelFilho, true, false)}
                <span class="nexus-tree-toggle is-placeholder"></span>
                <span class="nexus-tree-skel-bar" style="width:160px;"></span>
              </div>
            </td>
          `;
        }
        return `<td style="${estiloCol}"><span class="nexus-tree-skel-bar"></span></td>`;
      }).join('');

      tr.innerHTML = `<td class="nexus-row-header" aria-hidden="true"></td>${tdsHtml}`;
      return tr;
    },
    renderizar(instancia) {
      if (!instancia || instancia.schema?.modo !== 'arvore') return;
      this.injetarEstilos();
      const paneEl = document.querySelector(`[data-screen-id="${instancia.schema.id}"]`);
      const bodyEl = paneEl?.querySelector('.nexus-pane-body');
      if (!bodyEl) return;

      const { schema, state } = instancia;
      const registros = state.registros || [];

      let expandidos = _obterExpandidos();
      if (!expandidos && registros.length > 0) {
        expandidos = new Set(registros.map((r) => Number(r.id)));
        _salvarExpandidos(expandidos);
      } else if (!expandidos) {
        expandidos = new Set();
      }

      const nos = this._montarListaPlana(registros, expandidos);
      const pendMapa = this._pendentesPorTela.get(schema.id);

      const campos = Array.isArray(schema.campos) ? schema.campos : [];
      const colExplicita = schema.colunaArvore || campos.find((c) => c.arvore)?.nome || '';
      let idxColArvore = colExplicita
        ? campos.findIndex((c) => c.nome === colExplicita)
        : campos.findIndex((c) => ['nome_arvore', 'nome', 'label', 'descricao', 'chave'].includes(c.nome));

      if (idxColArvore < 0) idxColArvore = 0;

      const entMeta = window.DataCatalog?.obterEntidade?.(schema.entidadeId || schema.id);
      const ehColunaSomenteLeitura = (c) => Boolean(c.somenteLeitura || entMeta?.colunas?.[c.nome]?.somenteLeitura);

      const formatarCelulaColuna = (no, campo) => {
        const val = campo.relacao
          ? (no[campo.relacao]?.[campo.campoDestino || campo.nome] ?? no[campo.nome] ?? '')
          : (no[campo.nome] ?? '');

        if (campo.nome === 'icone_svg') return _renderizarIcone(no);
        if (campo.tipo === 'boolean' || typeof val === 'boolean') {
          const sim = val === true || String(val).toLowerCase() === 'true' || String(val) === 'Sim';
          return `<span class="nexus-pill ${sim ? 'nexus-pill--yes' : 'nexus-pill--no'}">${sim ? 'Sim' : 'Não'}</span>`;
        }
        if (val === null || val === undefined || val === '') return '';
        return _escapeHtml(String(val));
      };

      const storageColsKey = `nexus_grid_cols_${schema.id}`;
      let largurasSalvas = {};
      try {
        largurasSalvas = JSON.parse(localStorage.getItem(storageColsKey) || '{}') || {};
      } catch (_) {}

      const obterEstiloLargura = (c, idx) => {
        const salva = largurasSalvas[c.nome];
        if (salva) return `width:${salva};min-width:${salva};max-width:${salva};`;
        const min = idx === idxColArvore ? '180px' : '72px';
        return `width:auto;min-width:${min};`;
      };

      const theadHtml = campos.map((c, idx) => {
        const estiloCol = obterEstiloLargura(c, idx);
        return `
          <th data-sort-col="${c.nome}" style="${estiloCol}">
            <span class="nexus-th-label">${_escapeHtml(c.titulo)}</span>
            <span class="nexus-col-resizer" data-resize-col="${c.nome}" title="Arraste para redimensionar • Duplo clique para auto-ajustar"></span>
          </th>
        `;
      }).join('');

      bodyEl.innerHTML = `
        <div class="nexus-tree-shell">
          <div class="nexus-table-wrap nexus-tree-table-wrap">
            <table class="nexus-table nexus-tree-table">
              <thead>
                <tr>
                  <th class="nexus-row-header" aria-hidden="true"></th>
                  ${theadHtml}
                </tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </div>
        <div class="nexus-grid-statusbar">
          <span>${registros.length} registro(s)</span>
          <span class="nexus-statusbar-hint">Duplo clique para editar na linha • Ctrl+S para salvar ordem</span>
        </div>
      `;

      const tbodyEl = bodyEl.querySelector('.nexus-tree-table tbody');
      const theadEl = bodyEl.querySelector('.nexus-tree-table thead');
      const tableEl = bodyEl.querySelector('.nexus-tree-table');
      const ativoId = state.registroAtivo ? Number(state.registroAtivo[schema.chavePrimaria]) : null;
      const visiveis = nos.filter((n) => !n._ocultoPorColapso);

      const contextoRender = {
        schema, campos, idxColArvore, ativoId, pendMapa,
        obterEstiloLargura, ehColunaSomenteLeitura, formatarCelulaColuna
      };

      // Delegação única de eventos no tbody (evita milhares de listeners individuais)
      tbodyEl?.addEventListener('click', async (e) => {
        const btnToggle = e.target.closest('[data-tree-toggle]');
        if (btnToggle) {
          e.stopPropagation();
          const id = Number(btnToggle.getAttribute('data-tree-toggle'));
          if (this._expandindoIds.has(id)) return;

          const vaiExpandir = !expandidos.has(id);
          if (vaiExpandir) {
            this._expandindoIds.add(id);
            btnToggle.classList.add('is-loading');
            btnToggle.disabled = true;
            btnToggle.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>';

            const trAtual = btnToggle.closest('tr');
            const noInfo = nos.find((n) => n.id === id);
            if (trAtual && noInfo) {
              const skelRow = this._criarLinhaSkeleton(noInfo, campos, idxColArvore, obterEstiloLargura);
              trAtual.insertAdjacentElement('afterend', skelRow);
            }

            expandidos.add(id);
            _salvarExpandidos(expandidos);

            requestAnimationFrame(() => {
              setTimeout(() => {
                this._expandindoIds.delete(id);
                this.renderizar(instancia);
              }, 16);
            });
          } else {
            expandidos.delete(id);
            _salvarExpandidos(expandidos);
            this.renderizar(instancia);
          }
          return;
        }

        const rowEl = e.target.closest('.nexus-tree-row');
        if (!rowEl || rowEl.classList.contains('nexus-tree-skeleton-row')) return;
        if (window.ScreenInlineCrud?.estaEditando(instancia.schema.id)) return;
        const id = Number(rowEl.getAttribute('data-node-id'));
        const idx = (instancia.state.registros || []).findIndex((r) => Number(r.id) === id);
        if (idx >= 0) await instancia.selecionarPorIndice(idx, false);
      });

      tbodyEl?.addEventListener('dblclick', async (e) => {
        const rowEl = e.target.closest('.nexus-tree-row');
        if (!rowEl || rowEl.classList.contains('nexus-tree-skeleton-row')) return;
        if (window.ScreenInlineCrud?.estaEditando(instancia.schema.id)) return;
        const id = Number(rowEl.getAttribute('data-node-id'));
        const reg = (instancia.state.registros || []).find((r) => Number(r.id) === id);
        if (!reg) return;
        if (instancia.schema.comportamento !== 'modal' && window.ScreenInlineCrud) {
          window.ScreenInlineCrud.editarLinha(instancia, rowEl, reg);
          return;
        }
        const idx = (instancia.state.registros || []).findIndex((r) => Number(r.id) === id);
        if (idx >= 0) await instancia.selecionarPorIndice(idx, true);
      });

      // Injeção progressiva em lotes via requestAnimationFrame (evita travar a UI)
      const tokenAtual = (this._renderTokens.get(schema.id) || 0) + 1;
      this._renderTokens.set(schema.id, tokenAtual);

      if (visiveis.length === 0) {
        tbodyEl.innerHTML = `<tr><td class="nexus-row-header" aria-hidden="true"></td><td class="nexus-td-empty" colspan="${campos.length}">Nenhum item cadastrado.</td></tr>`;
        window.ToolbarBridge?.aplicarVisibilidadeColunas?.(schema);
      } else {
        let ponteiro = 0;
        const injetarLote = () => {
          if (this._renderTokens.get(schema.id) !== tokenAtual || !tbodyEl.isConnected) return;

          const frag = document.createDocumentFragment();
          const fim = Math.min(ponteiro + LOTE_RENDER, visiveis.length);
          for (; ponteiro < fim; ponteiro++) {
            frag.appendChild(this._criarElementoLinha(visiveis[ponteiro], contextoRender));
          }
          tbodyEl.appendChild(frag);
          window.ToolbarBridge?.aplicarVisibilidadeColunas?.(schema);

          if (ponteiro < visiveis.length) {
            requestAnimationFrame(injetarLote);
          }
        };
        injetarLote();
      }
      theadEl?.addEventListener('pointerdown', (e) => {
        const resizer = e.target.closest('.nexus-col-resizer');
        if (!resizer || window.ScreenInlineCrud?.estaEditando(schema.id)) return;

        e.preventDefault();
        e.stopPropagation();

        const th = resizer.closest('th');
        const colNome = resizer.dataset.resizeCol;
        if (!th || !colNome || !tableEl) return;

        const colIndex = Array.from(th.parentElement.children).indexOf(th);
        const startX = e.clientX;
        const startWidth = th.getBoundingClientRect().width;
        const MIN_COL_WIDTH = 48;

        resizer.classList.add('is-resizing');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        tableEl.style.width = 'max-content';
        tableEl.style.minWidth = '100%';

        const onPointerMove = (ev) => {
          const novaLargura = Math.max(MIN_COL_WIDTH, Math.round(startWidth + (ev.clientX - startX)));
          const px = `${novaLargura}px`;
          th.style.width = px;
          th.style.minWidth = px;
          th.style.maxWidth = px;

          tableEl.querySelectorAll('tbody tr').forEach((tr) => {
            const td = tr.children[colIndex];
            if (td && !td.classList.contains('nexus-td-empty')) {
              td.style.width = px;
              td.style.minWidth = px;
              td.style.maxWidth = px;
            }
          });
        };

        const onPointerUp = () => {
          resizer.classList.remove('is-resizing');
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          document.removeEventListener('pointermove', onPointerMove);
          document.removeEventListener('pointerup', onPointerUp);

          const larguraSalva = th.style.width;
          const campoSchema = schema.campos.find((c) => c.nome === colNome);
          if (campoSchema) campoSchema.largura = larguraSalva;

          try {
            const atual = JSON.parse(localStorage.getItem(storageColsKey) || '{}') || {};
            atual[colNome] = larguraSalva;
            localStorage.setItem(storageColsKey, JSON.stringify(atual));
          } catch (_) {}
        };

        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', onPointerUp);
      });
    },

    _sincronizarToolbar(instancia, emEdicao = true) {
      const slotTb = document.querySelector(`[data-toolbar-for="${instancia.schema.id}"]`);
      if (slotTb && window.ToolbarBridge?.montarNaTela) {
        window.ToolbarBridge.montarNaTela(instancia, slotTb);
      }
      window.ToolbarBridge?.alternarEstadoEdicao?.(instancia.schema.id, emEdicao);
    },

    _registrarPendencia(instancia, id, alteracoes) {
      const schemaId = instancia.schema.id;
      if (!this._pendentesPorTela.has(schemaId)) {
        this._pendentesPorTela.set(schemaId, new Map());
      }
      const pend = this._pendentesPorTela.get(schemaId);
      const idNum = Number(id);

      const regBase = (instancia.state.registrosOriginais || new Array())
        .find((r) => Number(r.id) === idNum) || {};

      const limpo = {};
      Object.keys(regBase).forEach((k) => {
        if (!k.startsWith('_') && k !== 'pai') {
          limpo[k] = regBase[k];
        }
      });

      const atualPend = pend.get(idNum) || limpo;
      pend.set(idNum, { ...atualPend, ...alteracoes, id: idNum });
    },

    obterInfoNo(instancia, id) {
      if (!instancia || id === null || id === undefined) return null;
      const idNum = Number(id);
      return this._montarListaPlana(instancia.state.registros).find((n) => n.id === idNum) || null;
    },

    adicionarSubitemAtivo(instancia) {
      const ativo = instancia?.state?.registroAtivo;
      if (!ativo) return null;
      return instancia.novoRegistro({
        chave: `item_${Date.now().toString(36)}`,
        grupo_superior: Number(ativo.id),
        nivel_arvore: 'item',
        origem: 'USUARIO',
        posicao: ativo.posicao || 'top',
        nome_arvore: '',
        rota: '#',
        ordem: 99,
        ativo: true
      });
    },

    temAlteracoesPendentes(schemaId) {
      const mapa = this._pendentesPorTela.get(schemaId);
      return Boolean(mapa && mapa.size > 0);
    },

    moverNo(instancia, id, dir) {
      if (!instancia || id === null || id === undefined) return false;
      const idNum = Number(id);
      const nos = this._montarListaPlana(instancia.state.registros);
      const atual = nos.find((n) => n.id === idNum);
      const alvo = dir === 'up' ? atual?._irmaoAnterior : atual?._irmaoProximo;
      if (!atual || !alvo) return false;

      const ordemAtual = Number(atual.ordem) || 0;
      const ordemAlvo = Number(alvo.ordem) || 0;
      const novaOrdemAtual = ordemAtual === ordemAlvo ? (dir === 'up' ? ordemAlvo - 1 : ordemAlvo + 1) : ordemAlvo;
      const novaOrdemAlvo = ordemAtual;

      const atualizarEmLista = (lista) => {
        (lista || new Array()).forEach((item) => {
          const itemId = Number(item.id);
          if (itemId === atual.id) item.ordem = novaOrdemAtual;
          else if (itemId === alvo.id) item.ordem = novaOrdemAlvo;
        });
      };

      atualizarEmLista(instancia.state.registros);
      atualizarEmLista(instancia.state.registrosOriginais);

      this._registrarPendencia(instancia, atual.id, { ordem: novaOrdemAtual });
      this._registrarPendencia(instancia, alvo.id, { ordem: novaOrdemAlvo });

      this.renderizar(instancia);
      this._sincronizarToolbar(instancia, true);
      return true;
    },
    moverEsquerda(instancia, id) {
      if (!instancia || id === null || id === undefined) return false;
      const idNum = Number(id);
      const nos = this._montarListaPlana(instancia.state.registros);
      const atual = nos.find((n) => n.id === idNum);
      if (!atual || !atual.grupo_superior) return false;

      const paiAtual = nos.find((n) => n.id === atual.grupo_superior);
      const avo = paiAtual?.grupo_superior ? nos.find((n) => n.id === Number(paiAtual.grupo_superior)) : null;
      const novoGrupoSuperior = avo ? Number(avo.id) : null;
      const novoObjPai = avo ? { id: avo.id, chave: avo.chave, nome_arvore: avo.nome_arvore } : null;
      const novaOrdem = paiAtual ? (Number(paiAtual.ordem) || 0) + 1 : 99;

      const atualizarEmLista = (lista) => {
        (lista || new Array()).forEach((item) => {
          if (Number(item.id) === atual.id) {
            item.grupo_superior = novoGrupoSuperior;
            item.pai = novoObjPai;
            item.ordem = novaOrdem;
          }
        });
      };

      atualizarEmLista(instancia.state.registros);
      atualizarEmLista(instancia.state.registrosOriginais);

      this._registrarPendencia(instancia, atual.id, { grupo_superior: novoGrupoSuperior, ordem: novaOrdem });

      this.renderizar(instancia);
      this._sincronizarToolbar(instancia, true);
      return true;
    },

    moverDireita(instancia, id) {
      if (!instancia || id === null || id === undefined) return false;
      const idNum = Number(id);
      const nos = this._montarListaPlana(instancia.state.registros);
      const atual = nos.find((n) => n.id === idNum);
      const irmaoAcima = atual?._irmaoAnterior;
      const irmaoEhGrupo = Boolean(
        irmaoAcima &&
        (String(irmaoAcima.nivel_arvore || '').toLowerCase() === 'grupo' || irmaoAcima._ehGrupo)
      );

      if (!atual || !irmaoEhGrupo) return false;

      const novoGrupoSuperior = Number(irmaoAcima.id);
      const filhosIrmao = nos.filter((n) => n.grupo_superior === novoGrupoSuperior);
      const maiorOrdem = filhosIrmao.reduce((max, f) => Math.max(max, Number(f.ordem) || 0), 0);
      const novaOrdem = maiorOrdem + 1;

      const atualizarEmLista = (lista) => {
        (lista || new Array()).forEach((item) => {
          if (Number(item.id) === atual.id) {
            item.grupo_superior = novoGrupoSuperior;
            item.pai = { id: irmaoAcima.id, chave: irmaoAcima.chave, nome_arvore: irmaoAcima.nome_arvore };
            item.ordem = novaOrdem;
          }
        });
      };

      atualizarEmLista(instancia.state.registros);
      atualizarEmLista(instancia.state.registrosOriginais);

      const expandidos = _obterExpandidos() || new Set();
      expandidos.add(novoGrupoSuperior);
      _salvarExpandidos(expandidos);

      this._registrarPendencia(instancia, atual.id, { grupo_superior: novoGrupoSuperior, ordem: novaOrdem });

      this.renderizar(instancia);
      this._sincronizarToolbar(instancia, true);
      return true;
    },

    async salvarOrdenacaoPendente(instancia) {
      const pend = this._pendentesPorTela.get(instancia?.schema?.id);
      if (!pend || pend.size === 0) return false;
      if (typeof window.ScreenBuilderEngine?.opcoesGlobais?.onSalvar !== 'function') return false;

      const itens = Array.from(pend.values());

      itens.forEach((item) => {
        instancia.marcarLinhaAtualizando?.(true, item.id);
      });

      try {
        for (const item of itens) {
          await window.ScreenBuilderEngine.opcoesGlobais.onSalvar(instancia.schema, item, null);
        }

        pend.clear();
        this._sincronizarToolbar(instancia, false);

        if (window.MenuService?.revalidarAgora) {
          await window.MenuService.revalidarAgora(true);
        }
        await instancia.carregarDados(null, false, true);
        return true;
      } catch (err) {
        itens.forEach((item) => {
          instancia.marcarLinhaAtualizando?.(false, item.id);
        });
        throw err;
      }
    },

    async cancelarOrdenacaoPendente(instancia) {
      const pend = this._pendentesPorTela.get(instancia?.schema?.id);
      if (!pend || pend.size === 0) return false;
      pend.clear();
      this._sincronizarToolbar(instancia, false);
      await instancia.recarregarPreservandoSelecao();
      return true;
    },

    expandirTudo(instancia) {
      if (!instancia) return;
      const todos = new Set((instancia.state.registros || new Array()).map((r) => Number(r.id)));
      _salvarExpandidos(todos);
      this.renderizar(instancia);
    },

    recolherTudo(instancia) {
      if (!instancia) return;
      _salvarExpandidos(new Set());
      this.renderizar(instancia);
    },

    estaTodoExpandido(instancia) {
      const registros = instancia?.state?.registros || new Array();
      if (registros.length === 0) return false;
      const idsPais = new Set(registros.map((r) => r.grupo_superior ? Number(r.grupo_superior) : null).filter(Boolean));
      if (idsPais.size === 0) return false;
      const expandidos = _obterExpandidos();
      if (!expandidos) return true;
      return Array.from(idsPais).every((id) => expandidos.has(id));
    },

    alternarExpandirRecolher(instancia) {
      if (!instancia) return false;
      if (this.estaTodoExpandido(instancia)) {
        this.recolherTudo(instancia);
        return false;
      }
      this.expandirTudo(instancia);
      return true;
    }
  };

  window.TreeMenuRenderer = TreeMenuRenderer;
})(window);
