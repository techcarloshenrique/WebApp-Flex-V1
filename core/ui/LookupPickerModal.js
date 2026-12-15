/**
 * Nexus ERP - LookupPickerModal.js (v1.0)
 * Modal global de busca pontual (seleção única e múltipla) guiado pelo Catalogo.xml
 */
(function (window) {
  'use strict';

  let _modalEl = null;
  let _debounceTimer = null;

  function _escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const LookupPickerModal = {
    abrir(opcoes = {}) {
      const {
        entidadeId,
        titulo,
        campoExibicao = 'nome',
        colunasVisiveis = [],
        multiplo = false,
        selecionadosIniciais = [],
        onConfirmar
      } = opcoes;

      const entMeta = window.DataCatalog?.obterEntidade(entidadeId);
      if (!entMeta) {
        console.error(`[LookupPickerModal] Entidade "${entidadeId}" não encontrada no DataCatalog.`);
        return;
      }

      const pk = entMeta.chavePrimaria || 'id';
      const todasColunas = window.DataCatalog.obterColunas(entidadeId);
      const colsParaExibir = colunasVisiveis.length > 0
        ? colunasVisiveis.map((id) => todasColunas.find((c) => c.id === id)).filter(Boolean)
        : todasColunas.filter((c) => c.visivel !== false).slice(0, 5);

      const mapaSelecionados = new Map();
      (Array.isArray(selecionadosIniciais) ? selecionadosIniciais : []).forEach((item) => {
        if (item && typeof item === 'object' && item[pk] !== undefined) {
          mapaSelecionados.set(String(item[pk]), item);
        } else if (item !== null && item !== undefined && item !== '') {
          mapaSelecionados.set(String(item), { [pk]: item, [campoExibicao]: String(item) });
        }
      });

      this.fechar();

      _modalEl = document.createElement('div');
      _modalEl.className = 'nexus-lookup-overlay';
      _modalEl.innerHTML = `
        <div class="nexus-lookup-dialog" role="dialog" aria-modal="true">
          <header class="nexus-lookup-header">
            <div>
              <h3>${_escapeHtml(titulo || `Buscar ${entMeta.label}`)}</h3>
              <span class="nexus-lookup-sub">${multiplo ? 'Selecione um ou mais registros' : 'Clique em um registro para selecionar'}</span>
            </div>
            <button type="button" class="nexus-lookup-close" data-lookup-close aria-label="Fechar">&times;</button>
          </header>

          <div class="nexus-lookup-searchbar">
            <input type="search" class="nexus-input nexus-lookup-input" placeholder="Digite para pesquisar em ${_escapeHtml(entMeta.label)}..." autocomplete="off" />
            <button type="button" class="nexus-btn nexus-btn-primary" data-lookup-buscar>Buscar</button>
          </div>

          <div class="nexus-lookup-body">
            <div class="nexus-empty-state">Carregando registros...</div>
          </div>

          <footer class="nexus-lookup-footer">
            <span class="nexus-lookup-count">${multiplo ? `${mapaSelecionados.size} selecionado(s)` : ''}</span>
            <div class="nexus-lookup-actions">
              <button type="button" class="nexus-btn nexus-btn-secondary" data-lookup-close>Cancelar</button>
              ${multiplo ? '<button type="button" class="nexus-btn nexus-btn-primary" data-lookup-confirmar>Confirmar Seleção</button>' : ''}
            </div>
          </footer>
        </div>
      `;

      document.body.appendChild(_modalEl);

      const inputBusca = _modalEl.querySelector('.nexus-lookup-input');
      const bodyEl = _modalEl.querySelector('.nexus-lookup-body');
      const countEl = _modalEl.querySelector('.nexus-lookup-count');
      let listaAtual = [];

      const atualizarContador = () => {
        if (multiplo && countEl) {
          countEl.textContent = `${mapaSelecionados.size} selecionado(s)`;
        }
      };

      const renderizarGrade = () => {
        if (!listaAtual.length) {
          bodyEl.innerHTML = '<div class="nexus-empty-state">Nenhum registro encontrado para a busca.</div>';
          return;
        }

        const ths = colsParaExibir.map((c) => `<th>${_escapeHtml(c.label)}</th>`).join('');
        const trs = listaAtual.map((row, idx) => {
          const idStr = String(row[pk]);
          const marcado = mapaSelecionados.has(idStr);
          const tds = colsParaExibir.map((c) => {
            const val = window.DataCatalog.extrairValorRegistro(row, entidadeId, c.id);
            return `<td>${_escapeHtml(val)}</td>`;
          }).join('');

          return `
            <tr data-idx="${idx}" class="${marcado ? 'is-selected' : ''}">
              ${multiplo ? `<td style="width:36px;text-align:center;"><input type="checkbox" ${marcado ? 'checked' : ''} /></td>` : ''}
              ${tds}
            </tr>
          `;
        }).join('');

        bodyEl.innerHTML = `
          <div class="nexus-table-wrap">
            <table class="nexus-table">
              <thead><tr>${multiplo ? '<th style="width:36px;"></th>' : ''}${ths}</tr></thead>
              <tbody>${trs}</tbody>
            </table>
          </div>
        `;

        bodyEl.querySelectorAll('tbody tr[data-idx]').forEach((tr) => {
          tr.addEventListener('click', (e) => {
            const row = listaAtual[Number(tr.dataset.idx)];
            if (!row) return;
            const idStr = String(row[pk]);

            if (!multiplo) {
              if (typeof onConfirmar === 'function') onConfirmar([row]);
              this.fechar();
              return;
            }

            if (mapaSelecionados.has(idStr)) {
              mapaSelecionados.delete(idStr);
              tr.classList.remove('is-selected');
              const chk = tr.querySelector('input[type="checkbox"]');
              if (chk && e.target !== chk) chk.checked = false;
            } else {
              mapaSelecionados.set(idStr, row);
              tr.classList.add('is-selected');
              const chk = tr.querySelector('input[type="checkbox"]');
              if (chk && e.target !== chk) chk.checked = true;
            }
            atualizarContador();
          });
        });
      };

      const executarBusca = async (termo = '') => {
        bodyEl.innerHTML = '<div class="nexus-empty-state">Pesquisando...</div>';
        try {
          const tabelaAlvo = entMeta.tabelaSupabase || entMeta.recursoApi || entidadeId;
          const termoLimpo = termo.trim().toLowerCase();

          if (typeof window.ScreenBuilderEngine?.opcoesGlobais?.buscarLookup === 'function') {
            listaAtual = await window.ScreenBuilderEngine.opcoesGlobais.buscarLookup(entMeta, termoLimpo);
          } else if (typeof window.ScreenBuilderEngine?.opcoesGlobais?.dadosIniciais === 'function') {
            const schemaSimulado = {
              id: entidadeId,
              entidadeId: entidadeId,
              tabela: tabelaAlvo,
              chavePrimaria: pk,
              selectJoin: entMeta.selectJoin || '*'
            };
            const res = await window.ScreenBuilderEngine.opcoesGlobais.dadosIniciais(schemaSimulado, null);
            const todos = Array.isArray(res) ? res : (res?.mestre || []);

            if (!termoLimpo) {
              listaAtual = todos;
            } else {
              const camposBusca = [entMeta.campoBuscaPrincipal, ...colsParaExibir.map((c) => c.id)].filter(Boolean);
              listaAtual = todos.filter((row) =>
                camposBusca.some((campo) =>
                  String(window.DataCatalog.extrairValorRegistro(row, entidadeId, campo) ?? '')
                    .toLowerCase()
                    .includes(termoLimpo)
                )
              );
            }
          } else if (window.SupabaseDataService?.buscar) {
            listaAtual = await window.SupabaseDataService.buscar(tabelaAlvo, {
              select: entMeta.selectJoin || '*',
              limite: 50
            });
          }

          renderizarGrade();
        } catch (err) {
          bodyEl.innerHTML = `<div class="nexus-empty-state">Erro ao buscar: ${_escapeHtml(err.message)}</div>`;
        }
      };


      _modalEl.querySelectorAll('[data-lookup-close]').forEach((btn) => btn.addEventListener('click', () => this.fechar()));
      _modalEl.querySelector('[data-lookup-buscar]')?.addEventListener('click', () => executarBusca(inputBusca.value));
      _modalEl.querySelector('[data-lookup-confirmar]')?.addEventListener('click', () => {
        if (typeof onConfirmar === 'function') onConfirmar(Array.from(mapaSelecionados.values()));
        this.fechar();
      });

      inputBusca.addEventListener('input', () => {
        clearTimeout(_debounceTimer);
        _debounceTimer = setTimeout(() => executarBusca(inputBusca.value), 260);
      });

      inputBusca.focus();
      executarBusca('');
    },

        renderCampoFormulario(colMeta, valorAtual, labelExibicaoInicial = '') {
      const multiplo = Boolean(colMeta.lookupMultiplo);
      const valorJson = multiplo
        ? JSON.stringify(Array.isArray(valorAtual) ? valorAtual : [])
        : String(valorAtual ?? '');

      const chipsHtml = multiplo
        ? (Array.isArray(valorAtual) ? valorAtual : []).map((item) => {
            const id = typeof item === 'object' ? item.id : item;
            const rotulo = typeof item === 'object' ? (item[colMeta.lookupCampoExibicao] || id) : item;
            return `<span class="nexus-lookup-chip" data-chip-id="${_escapeHtml(id)}">${_escapeHtml(rotulo)} <button type="button" data-remove-chip="${_escapeHtml(id)}">&times;</button></span>`;
          }).join('')
        : (labelExibicaoInicial ? `<span class="nexus-lookup-single-text">${_escapeHtml(labelExibicaoInicial)}</span>` : '<span class="nexus-lookup-placeholder">Clique na lupa para selecionar...</span>');

      return `
        <div class="nexus-lookup-field" data-lookup-wrapper="${_escapeHtml(colMeta.id)}">
          <input type="hidden" name="${_escapeHtml(colMeta.id)}" value="${_escapeHtml(valorJson)}" ${colMeta.fixa ? 'required' : ''} />
          <div class="nexus-lookup-display">${chipsHtml}</div>
          <button type="button" class="nexus-btn nexus-btn-secondary nexus-lookup-trigger" title="Pesquisar">🔍</button>
        </div>
      `;
    },

    vincularCampoFormulario(wrapperEl, colMeta) {
      if (!wrapperEl) return;
      const hiddenInput = wrapperEl.querySelector('input[type="hidden"]');
      const displayEl = wrapperEl.querySelector('.nexus-lookup-display');
      const btnTrigger = wrapperEl.querySelector('.nexus-lookup-trigger');
      const multiplo = Boolean(colMeta.lookupMultiplo);
      const campoExib = colMeta.lookupCampoExibicao || 'nome';

      const obterListaAtual = () => {
        if (!multiplo) return hiddenInput.value ? [hiddenInput.value] : [];
        try { return JSON.parse(hiddenInput.value || '[]'); } catch { return []; }
      };

      const atualizarVisual = (itens) => {
        if (!multiplo) {
          const item = itens[0];
          const entMeta = window.DataCatalog?.obterEntidade(colMeta.lookupEntidade);
          const pk = entMeta?.chavePrimaria || 'id';
          hiddenInput.value = item ? item[pk] : '';
          displayEl.innerHTML = item
            ? `<span class="nexus-lookup-single-text">${_escapeHtml(item[campoExib] || item[pk])}</span>`
            : '<span class="nexus-lookup-placeholder">Clique na lupa para selecionar...</span>';
        } else {
          const entMeta = window.DataCatalog?.obterEntidade(colMeta.lookupEntidade);
          const pk = entMeta?.chavePrimaria || 'id';
          const normalizados = itens.map((it) => (typeof it === 'object' ? { [pk]: it[pk], [campoExib]: it[campoExib] } : it));
          hiddenInput.value = JSON.stringify(normalizados);
          displayEl.innerHTML = normalizados.length
            ? normalizados.map((it) => `<span class="nexus-lookup-chip">${_escapeHtml(it[campoExib] || it[pk])} <button type="button" data-remove-chip="${_escapeHtml(it[pk])}">&times;</button></span>`).join('')
            : '<span class="nexus-lookup-placeholder">Nenhum item selecionado...</span>';
        }
        hiddenInput.dispatchEvent(new Event('change', { bubbles: true }));
      };

      displayEl.addEventListener('click', (e) => {
        const btnRem = e.target.closest('[data-remove-chip]');
        if (btnRem && multiplo) {
          e.stopPropagation();
          const idRem = btnRem.getAttribute('data-remove-chip');
          const restantes = obterListaAtual().filter((it) => String(typeof it === 'object' ? it.id : it) !== String(idRem));
          atualizarVisual(restantes);
          return;
        }
        btnTrigger.click();
      });

      btnTrigger.addEventListener('click', () => {
        this.abrir({
          entidadeId: colMeta.lookupEntidade,
          titulo: `Selecionar ${colMeta.label}`,
          campoExibicao: campoExib,
          colunasVisiveis: colMeta.lookupColunas || [],
          multiplo,
          selecionadosIniciais: obterListaAtual(),
          onConfirmar: (selecionados) => atualizarVisual(selecionados)
        });
      });
    },


    fechar() {
      if (_modalEl) {
        _modalEl.remove();
        _modalEl = null;
      }
    }
  };

  window.LookupPickerModal = LookupPickerModal;
})(window);
