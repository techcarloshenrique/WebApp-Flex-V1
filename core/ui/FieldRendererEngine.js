/**
 * Nexus ERP - FieldRendererEngine.js (v1.0)
 * Motor único e extensível de renderização e vinculação de campos para Modais, Formulários e Templates.
 */
(function (window) {
  'use strict';

  function _esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function _resolverValor(col, valorAtual, ehNovo) {
    if (valorAtual !== undefined && valorAtual !== null && String(valorAtual).trim() !== '') {
      return valorAtual;
    }
    if ((ehNovo || col.somenteLeitura) && col.valorPadrao !== '' && col.valorPadrao !== undefined) {
      return typeof col.valorPadrao === 'function' ? col.valorPadrao() : col.valorPadrao;
    }
    return '';
  }

  const FieldRendererEngine = {
    renderers: {
      boolean(col, val, opts) {
        const ro = (opts.somenteLeitura || col.somenteLeitura) ? 'disabled' : '';
        const checked = val === true || ['true', 'sim', '1'].includes(String(val).toLowerCase()) ? 'checked' : '';
        return `
          <div class="nexus-field nexus-field--checkbox">
            <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;margin-top:20px;">
              <input type="checkbox" name="${_esc(col.id)}" data-campo="${_esc(col.id)}" data-bool="1" ${checked} ${ro} />
              <span>${_esc(col.label)}</span>
            </label>
          </div>`;
      },

      select(col, val, opts) {
        const ro = (opts.somenteLeitura || col.somenteLeitura) ? 'disabled' : '';
        const req = col.obrigatorio ? 'required' : '';
        const opcoes = (col.opcoes || []).map((op) => {
          const v = typeof op === 'object' ? op.valor : op;
          const l = typeof op === 'object' ? op.label : op;
          const sel = String(val ?? '') === String(v) ? 'selected' : '';
          return `<option value="${_esc(v)}" ${sel}>${_esc(l)}</option>`;
        }).join('');

        return `
          <div class="nexus-field">
            <label>${_esc(col.label)}${col.obrigatorio ? ' <span style="color:#ef4444">*</span>' : ''}</label>
            <select name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input" ${ro} ${req}>
              <option value="">Selecione...</option>
              ${opcoes}
            </select>
          </div>`;
      },

    textarea(col, val, opts) {
        const ehLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const ro = ehLeitura ? 'readonly' : '';
        const req = (!ehLeitura && col.obrigatorio) ? 'required' : '';
        const rows = col.rows || (opts.contexto === 'formulario' ? 5 : 3);
        const placeholder = ehLeitura ? '' : _esc(col.label);
        return `
          <div class="nexus-field" style="grid-column: 1 / -1;">
            <label>${_esc(col.label)}${(!ehLeitura && col.obrigatorio) ? ' <span style="color:#ef4444">*</span>' : ''}</label>
            <textarea name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input" rows="${rows}" style="width:100%;resize:vertical;" placeholder="${placeholder}" ${ro} ${req}>${_esc(val)}</textarea>
          </div>`;
      },

    json(col, val, opts) {
        const ro = (opts.somenteLeitura || col.somenteLeitura) ? 'readonly' : '';
        const jsonStr = (val && typeof val === 'object') ? JSON.stringify(val, null, 2) : String(val ?? '');
        return `
          <div class="nexus-field" style="grid-column: 1 / -1;">
            <label>${_esc(col.label)}</label>
            <textarea name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input" rows="7" style="font-family:monospace;font-size:12px;width:100%;" ${ro}>${_esc(jsonStr)}</textarea>
          </div>`;
      },

    lookup(col, val, opts) {
        const somenteLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const spanFull = (col.lookupMultiplo || col.largura === 'full') ? 'grid-column: 1 / -1;' : '';
        let lista = val;
        if (typeof val === 'string' && val.trim().startsWith('[')) {
          try { lista = JSON.parse(val); } catch { lista = []; }
        }

        if (somenteLeitura) {
          const estiloBloqueado = 'border:1px dashed #fca5a5;background:#fef2f2;color:#f87171;cursor:not-allowed;';

          if (col.lookupMultiplo || Array.isArray(lista)) {
            const arr = Array.isArray(lista) ? lista : [];
            const chips = arr.length
              ? arr.map((v) => `<span class="nexus-lookup-chip" style="background:#fee2e2;color:#ef4444;border-color:#fecaca;">${_esc(typeof v === 'object' ? (v[col.lookupCampoExibicao || 'nome'] || v.id) : v)}</span>`).join('')
              : '<span class="nexus-lookup-placeholder" style="color:#f87171;">Nenhum registro vinculado.</span>';
            return `<div class="nexus-field" style="${spanFull}"><label>${_esc(col.label)}</label><div class="nexus-lookup-display" style="${estiloBloqueado}min-height:36px;">${chips}</div></div>`;
          }

          const reg = opts.registro || {};
          const texto = reg[col.lookupEntidade]?.[col.lookupCampoExibicao || 'nome'] || val || '-';
          return `<div class="nexus-field" style="${spanFull}"><label>${_esc(col.label)}</label><input type="text" class="nexus-input" value="${_esc(texto)}" readonly disabled style="${estiloBloqueado}" /></div>`;
        }

        if (window.LookupPickerModal) {
          const reg = opts.registro || {};
          const labelInicial = !col.lookupMultiplo && reg[col.lookupEntidade]
            ? (reg[col.lookupEntidade][col.lookupCampoExibicao || 'nome'] || '')
            : '';
          const html = window.LookupPickerModal.renderCampoFormulario(col, lista, labelInicial)
            .replace('<input type="hidden"', `<input type="hidden" data-campo="${_esc(col.id)}" data-lookup-json="${col.lookupMultiplo ? '1' : '0'}"`);
          return `<div class="nexus-field nexus-field--lookup" style="${spanFull}"><label>${_esc(col.label)}${col.obrigatorio ? ' <span style="color:#ef4444">*</span>' : ''}</label>${html}</div>`;
        }

        return `<div class="nexus-field nexus-field--lookup"><label>${_esc(col.label)}</label><input type="text" name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input" value="${_esc(val)}" /></div>`;
      },



      default(col, val, opts) {
        const ro = (opts.somenteLeitura || col.somenteLeitura) ? 'readonly' : '';
        const req = col.obrigatorio ? 'required' : '';
        const tiposHtml = ['date', 'time', 'email', 'number', 'tel', 'password'];
        const tipo = tiposHtml.includes(col.tipo) ? col.tipo : 'text';
        const valFmt = tipo === 'date' && val ? String(val).slice(0, 10) : val;
        const spanFull = col.largura === 'full' ? 'grid-column: 1 / -1;' : '';

        return `
          <div class="nexus-field" style="${spanFull}">
            <label>${_esc(col.label)}${col.obrigatorio ? ' <span style="color:#ef4444">*</span>' : ''}</label>
            <input type="${tipo}" name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input" value="${_esc(valFmt)}" placeholder="${_esc(col.label)}" ${ro} ${req} />
          </div>`;
      }
    },
    registrarTipo(tipo, fnRender) {
      if (tipo && typeof fnRender === 'function') {
        this.renderers[tipo] = fnRender;
      }
    },

    normalizarColuna(col) {
      const id = col.id || col.nome;
      let tipo = col.tipo || 'text';
      if (tipo === 'lookup' || col.lookupEntidade) tipo = 'lookup';
      else if (tipo === 'textarea') tipo = 'textarea';
      else if (tipo === 'json') tipo = 'json';
      else if (tipo === 'boolean') tipo = 'boolean';
      else if (Array.isArray(col.opcoes) && col.opcoes.length > 0) tipo = 'select';

      return {
        ...col,
        id,
        nome: id,
        label: col.label || col.titulo || id,
        tipo,
        obrigatorio: Boolean(col.fixa || col.obrigatorio)
      };
    },

    renderizarCampo(colRaw, valorAtual, opcoes = {}) {
      const col = this.normalizarColuna(colRaw);
      const val = _resolverValor(col, valorAtual, Boolean(opcoes.ehNovo));
      const fn = this.renderers[col.tipo] || this.renderers.default;
      return fn(col, val, opcoes);
    },

    vincularInteracoes(container, colunas = [], opcoes = {}) {
      if (!container) return;
      const somenteLeituraGlobal = Boolean(opcoes.somenteLeitura);

      colunas.forEach((colRaw) => {
        const col = this.normalizarColuna(colRaw);
        if (somenteLeituraGlobal || col.somenteLeitura) return;

        if (col.tipo === 'lookup' && window.LookupPickerModal) {
          const wrap = container.querySelector(`[data-lookup-wrapper="${col.id}"]`);
          window.LookupPickerModal.vincularCampoFormulario(wrap, col);
        }
      });
    },

    coletarPayload(container, base = {}) {
      const payload = { ...base };
      if (!container) return payload;

      container.querySelectorAll('[data-campo]').forEach((el) => {
        const chave = el.dataset.campo;
        if (!chave) return;
        if (el.dataset.bool === '1') {
          payload[chave] = el.checked;
        } else if (el.dataset.lookupJson === '1') {
          try { payload[chave] = JSON.parse(el.value || '[]'); } catch { payload[chave] = []; }
        } else {
          payload[chave] = el.value.trim();
        }
      });
      return payload;
    }
  };

  window.FieldRendererEngine = FieldRendererEngine;
})(window);
