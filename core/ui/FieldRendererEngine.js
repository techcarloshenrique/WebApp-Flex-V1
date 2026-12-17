/**
 * Nexus ERP - FieldRendererEngine.js (v2.0)
 * Motor único e extensível de renderização e vinculação de campos para Modais, Formulários e Edição Inline.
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

  function _vincularAutocompleteLookup(wrap, col) {
    if (!wrap || wrap.dataset.lookupBound === '1') return;
    wrap.dataset.lookupBound = '1';

    const input = wrap.querySelector('.nexus-lookup-input-unico');
    const hidden = wrap.querySelector('input[type="hidden"][data-campo]');
    if (!input || !hidden) return;

    const ehMultiplo = Boolean(col.lookupMultiplo);
    const campoExibicao = col.lookupCampoExibicao || 'nome';
    let dropdown = null;
    let resultadosAtuais = [];

    let selecionados = [];
    if (ehMultiplo) {
      try {
        const parsed = JSON.parse(hidden.value || '[]');
        selecionados = Array.isArray(parsed) ? parsed : [];
      } catch {
        selecionados = [];
      }
    }

    const sincronizarMultiplo = () => {
      if (!ehMultiplo) return;
      hidden.value = JSON.stringify(selecionados);
      const nomes = selecionados
        .map((it) => (typeof it === 'object' ? (it[campoExibicao] || it.nome || it.id) : String(it)))
        .filter(Boolean);
      input.placeholder = nomes.length > 0
        ? `${nomes.join(', ')} (+ Enter para adicionar)`
        : (col.placeholder || 'Digite e pressione Enter...');
    };

    if (ehMultiplo) sincronizarMultiplo();

    const fecharDropdown = () => {
      if (dropdown) {
        dropdown.remove();
        dropdown = null;
      }
    };

    const posicionarDropdown = () => {
      if (!dropdown) return;
      const rect = input.getBoundingClientRect();
      if (rect.width > 0) {
        dropdown.style.top = `${Math.round(rect.bottom + 4)}px`;
        dropdown.style.left = `${Math.round(rect.left)}px`;
        dropdown.style.minWidth = `${Math.max(Math.round(rect.width), 260)}px`;
      }
    };

    const abrirDropdown = (htmlConteudo) => {
      fecharDropdown();
      dropdown = document.createElement('div');
      dropdown.className = 'nexus-lookup-dropdown';
      dropdown.style.cssText = 'position:fixed;z-index:999999;background:var(--erp-surface,#ffffff);color:var(--erp-text,#0f172a);border:1px solid var(--erp-border,#cbd5e1);border-radius:6px;box-shadow:0 10px 25px rgba(15,23,42,0.22);max-height:230px;overflow-y:auto;display:flex;flex-direction:column;';
      dropdown.innerHTML = htmlConteudo;
      document.body.appendChild(dropdown);
      posicionarDropdown();
      requestAnimationFrame(posicionarDropdown);
    };

    const pesquisar = async (termoRaw) => {
      const q = String(termoRaw || '').trim();

      if (!q) {
        abrirDropdown('<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Digite algo para buscar...</div>');
        return;
      }

      const entidadeAlvo = col.lookupEntidade || '';
      if (!entidadeAlvo) return;

      abrirDropdown('<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Buscando...</div>');

      let lista = [];
      try {
        const entCat = window.DataCatalog?.obterEntidade?.(entidadeAlvo);
        if (typeof window.ScreenBuilderEngine?.opcoesGlobais?.buscarLookup === 'function') {
          lista = await window.ScreenBuilderEngine.opcoesGlobais.buscarLookup(
            { ...(entCat || {}), id: entidadeAlvo },
            q
          );
        } else {
          const schemaEnt = {
            ...(entCat || {}),
            id: entidadeAlvo,
            entidadeId: entidadeAlvo,
            tabela: entCat?.tabela || entCat?.tabelaSupabase || entidadeAlvo,
            selectJoin: entCat?.selectJoin || '*'
          };
          let res = null;
          if (typeof window.ScreenBuilderEngine?.opcoesGlobais?.dadosIniciais === 'function') {
            res = await window.ScreenBuilderEngine.opcoesGlobais.dadosIniciais(schemaEnt, null);
          } else if (typeof window.SupabaseDataService?.buscar === 'function') {
            res = await window.SupabaseDataService.buscar(schemaEnt, null);
          }
          const brutos = Array.isArray(res) ? res : (res?.mestre || res?.data || []);
          const qLower = q.toLowerCase();
          lista = brutos.filter((item) =>
            String(item[campoExibicao] || item.nome || '').toLowerCase().includes(qLower) ||
            String(item.matricula || '').toLowerCase().includes(qLower)
          );
        }
      } catch (err) {
        console.error('[FieldRendererEngine] Erro no lookup:', err);
        if (dropdown) {
          dropdown.innerHTML = `<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:#dc2626;">Erro ao consultar ${_esc(entidadeAlvo)}.</div>`;
        }
        return;
      }

      if (!dropdown) return;
      resultadosAtuais = Array.isArray(lista) ? lista.slice(0, 20) : [];

      if (resultadosAtuais.length === 0) {
        dropdown.innerHTML = '<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Nenhum registro encontrado.</div>';
        posicionarDropdown();
        return;
      }

      dropdown.innerHTML = resultadosAtuais.map((item, idx) => {
        const titulo = _esc(item[campoExibicao] || item.nome || item.id);
        const detalhe = item.matricula ? `Mat: ${_esc(item.matricula)}` : (item.turma ? _esc(item.turma) : '');
        return `
          <button type="button" class="nexus-lookup-option" data-idx="${idx}" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:8px 12px;border:none;border-bottom:1px solid var(--erp-border,#f1f5f9);background:transparent;color:inherit;text-align:left;cursor:pointer;">
            <span style="font-size:12.5px;font-weight:600;">${titulo}</span>
            ${detalhe ? `<small style="font-size:11px;color:var(--erp-text-muted,#64748b);">${detalhe}</small>` : ''}
          </button>
        `;
      }).join('');

      posicionarDropdown();
      dropdown.querySelectorAll('.nexus-lookup-option').forEach((btn) => {
        btn.addEventListener('mouseenter', () => { btn.style.background = 'var(--erp-primary-soft,#eff6ff)'; });
        btn.addEventListener('mouseleave', () => { btn.style.background = 'transparent'; });
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const item = resultadosAtuais[Number(btn.dataset.idx)];
          const texto = item[campoExibicao] || item.nome || '';

          if (ehMultiplo) {
            const pk = item.id ?? texto;
            const jaExiste = selecionados.some((s) => (typeof s === 'object' ? s.id : s) === pk);
            if (!jaExiste) {
              selecionados.push({ id: pk, [campoExibicao]: texto });
            }
            input.value = '';
            sincronizarMultiplo();
          } else {
            hidden.value = item.id ?? texto;
            input.value = texto;
          }

          hidden.dispatchEvent(new Event('change', { bubbles: true }));
          fecharDropdown();
        });
      });
    };

    input.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        await pesquisar(input.value);
      } else if (e.key === 'Escape') {
        if (dropdown) {
          e.preventDefault();
          e.stopPropagation();
          fecharDropdown();
        }
      }
    }, { capture: true });

    input.addEventListener('input', () => {
      if (!ehMultiplo && input.value.trim() === '') {
        hidden.value = '';
      }
    });

    input.addEventListener('blur', () => setTimeout(fecharDropdown, 150));
    window.addEventListener('resize', fecharDropdown);
  }

  const FieldRendererEngine = {
    renderers: {
      boolean(col, val, opts) {
        const ehLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const ro = ehLeitura ? 'disabled data-somente-leitura="true"' : '';
        const corTexto = ehLeitura ? 'color:#f87171 !important;' : '';
        const checked = val === true || ['true', 'sim', '1'].includes(String(val).toLowerCase()) ? 'checked' : '';
        return `
          <div class="nexus-field nexus-field--checkbox">
            <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;margin-top:20px;${corTexto}">
              <input type="checkbox" name="${_esc(col.id)}" data-campo="${_esc(col.id)}" data-bool="1" ${checked} ${ro} />
              <span>${_esc(col.label)}</span>
            </label>
          </div>`;
      },

      select(col, val, opts) {
        const ehLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const ro = ehLeitura ? 'disabled data-somente-leitura="true"' : '';
        const estiloRo = ehLeitura ? 'style="color:#f87171 !important;"' : '';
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
            <select name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input ${ehLeitura ? 'nexus-field--readonly' : ''}" ${estiloRo} ${ro} ${req}>
              <option value="">Selecione...</option>
              ${opcoes}
            </select>
          </div>`;
      },

      textarea(col, val, opts) {
        const ehLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const ro = ehLeitura ? 'readonly data-somente-leitura="true"' : '';
        const corRo = ehLeitura ? 'color:#f87171 !important;' : '';
        const req = (!ehLeitura && col.obrigatorio) ? 'required' : '';
        const rows = col.rows || (opts.contexto === 'formulario' ? 5 : 3);
        const placeholder = ehLeitura ? '' : _esc(col.label);
        return `
          <div class="nexus-field" style="grid-column: 1 / -1;">
            <label>${_esc(col.label)}${(!ehLeitura && col.obrigatorio) ? ' <span style="color:#ef4444">*</span>' : ''}</label>
            <textarea name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input ${ehLeitura ? 'nexus-field--readonly' : ''}" rows="${rows}" style="width:100%;resize:vertical;${corRo}" placeholder="${placeholder}" ${ro} ${req}>${_esc(val)}</textarea>
          </div>`;
      },

      json(col, val, opts) {
        const ehLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const ro = ehLeitura ? 'readonly data-somente-leitura="true"' : '';
        const corRo = ehLeitura ? 'color:#f87171 !important;' : '';
        const jsonStr = (val && typeof val === 'object') ? JSON.stringify(val, null, 2) : String(val ?? '');
        return `
          <div class="nexus-field" style="grid-column: 1 / -1;">
            <label>${_esc(col.label)}</label>
            <textarea name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input ${ehLeitura ? 'nexus-field--readonly' : ''}" rows="7" style="font-family:monospace;font-size:12px;width:100%;${corRo}" ${ro}>${_esc(jsonStr)}</textarea>
          </div>`;
      },

      lookup(col, val, opts) {
        const somenteLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const ehInline = opts.contexto === 'inline';
        const spanFull = (!ehInline && (col.lookupMultiplo || col.largura === 'full')) ? 'grid-column: 1 / -1;' : '';
        const campoExibicao = col.lookupCampoExibicao || 'nome';

        let lista = val;
        if (typeof val === 'string' && val.trim().startsWith('[')) {
          try { lista = JSON.parse(val); } catch { lista = []; }
        }

        const reg = opts.registro || {};
        let textoInicial = '';
        let valorHidden = '';

        if (col.lookupMultiplo || Array.isArray(lista)) {
          const arr = Array.isArray(lista) ? lista : [];
          valorHidden = JSON.stringify(arr);
          textoInicial = '';
        } else {
          valorHidden = val ?? '';
          textoInicial = reg[col.lookupEntidade]?.[campoExibicao] || (typeof val === 'object' ? (val?.[campoExibicao] || '') : String(val ?? ''));
        }

        const ro = somenteLeitura ? 'readonly disabled data-somente-leitura="true"' : '';
        const estiloRo = somenteLeitura ? 'style="color:#f87171 !important;"' : '';
        const placeholder = col.lookupMultiplo && Array.isArray(lista) && lista.length > 0
          ? `${lista.map((it) => (typeof it === 'object' ? (it[campoExibicao] || it.nome || it.id) : it)).join(', ')} (+ Enter)`
          : 'Digite e pressione Enter...';

        const inputHtml = `
          <div class="nexus-lookup-single" data-lookup-wrapper="${_esc(col.id)}" style="width:100%;">
            <input type="hidden" name="${_esc(col.id)}" data-campo="${_esc(col.id)}" data-lookup-json="${col.lookupMultiplo ? '1' : '0'}" value="${_esc(valorHidden)}" />
            <input type="text" class="nexus-input nexus-lookup-input-unico ${somenteLeitura ? 'nexus-field--readonly' : ''}" value="${_esc(textoInicial)}" placeholder="${_esc(placeholder)}" autocomplete="off" ${estiloRo} ${ro} />
          </div>`;

        if (ehInline) {
          return inputHtml;
        }

        return `
          <div class="nexus-field nexus-field--lookup" style="${spanFull}">
            <label>${_esc(col.label)}${(!somenteLeitura && col.obrigatorio) ? ' <span style="color:#ef4444">*</span>' : ''}</label>
            ${inputHtml}
          </div>`;
      },
      default(col, val, opts) {
        const ehLeitura = Boolean(opts.somenteLeitura || col.somenteLeitura);
        const ro = ehLeitura ? 'readonly data-somente-leitura="true"' : '';
        const estiloRo = ehLeitura ? 'style="color:#f87171 !important;"' : '';
        const req = col.obrigatorio ? 'required' : '';
        const tiposHtml = ['date', 'time', 'email', 'number', 'tel', 'password'];
        const tipo = tiposHtml.includes(col.tipo) ? col.tipo : 'text';
        const valFmt = tipo === 'date' && val ? String(val).slice(0, 10) : val;
        const spanFull = col.largura === 'full' ? 'grid-column: 1 / -1;' : '';

        return `
          <div class="nexus-field" style="${spanFull}">
            <label>${_esc(col.label)}${col.obrigatorio ? ' <span style="color:#ef4444">*</span>' : ''}</label>
            <input type="${tipo}" name="${_esc(col.id)}" data-campo="${_esc(col.id)}" class="nexus-input ${ehLeitura ? 'nexus-field--readonly' : ''}" value="${_esc(valFmt)}" placeholder="${_esc(col.label)}" ${estiloRo} ${ro} ${req} />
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

        if (col.tipo === 'lookup') {
          const wrap = container.querySelector(`[data-lookup-wrapper="${col.id}"]`);
          _vincularAutocompleteLookup(wrap, col);
        }

        if (col.mascara === 'cep' || col.id === 'cep' || col.id === 'endereco_cep') {
          const inputCep = container.querySelector(`[data-campo="${col.id}"]`);
          _vincularBuscaCep(container, inputCep);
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
  function _vincularBuscaCep(container, inputCep) {
    if (!container || !inputCep || inputCep.dataset.cepBound === '1') return;
    inputCep.dataset.cepBound = '1';

    let dropdown = null;
    let resultadosAtuais = [];

    const CAMPOS_VINCULADOS_CEP = [
      'logradouro', 'endereco_logradouro',
      'bairro', 'endereco_bairro',
      'cidade', 'localidade', 'endereco_cidade',
      'uf', 'estado', 'endereco_uf'
    ];

    const aplicarMascaraCep = (valor) => {
      const apenasNumeros = String(valor || '').replace(/\D/g, '');
      if (/^[\d-]+$/.test(String(valor || '').trim()) && apenasNumeros.length <= 8) {
        return apenasNumeros.replace(/(\d{5})(\d)/, '$1-$2');
      }
      return valor;
    };

    const alternarBloqueioCamposCep = (bloquear) => {
      CAMPOS_VINCULADOS_CEP.forEach((nome) => {
        const el = container.querySelector(`[data-campo="${nome}"]`);
        if (!el) return;
        el.readOnly = Boolean(bloquear);
        el.classList.toggle('nexus-inline-readonly', Boolean(bloquear));
      });
    };

    const definirCampoAlvo = (nomesPossiveis, valor) => {
      for (const nome of nomesPossiveis) {
        const el = container.querySelector(`[data-campo="${nome}"]`);
        if (el) {
          el.value = valor ?? '';
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          break;
        }
      }
    };

    const fecharDropdown = () => {
      if (dropdown) {
        dropdown.remove();
        dropdown = null;
      }
    };

    const posicionarDropdown = () => {
      if (!dropdown) return;
      const rect = inputCep.getBoundingClientRect();
      if (rect.width > 0) {
        dropdown.style.top = `${Math.round(rect.bottom + 4)}px`;
        dropdown.style.left = `${Math.round(rect.left)}px`;
        dropdown.style.minWidth = `${Math.max(Math.round(rect.width), 310)}px`;
      }
    };

    const abrirDropdown = (htmlConteudo) => {
      fecharDropdown();
      dropdown = document.createElement('div');
      dropdown.className = 'nexus-lookup-dropdown nexus-cep-dropdown';
      dropdown.style.cssText = 'position:fixed;z-index:999999;background:var(--erp-surface,#ffffff);color:var(--erp-text,#0f172a);border:1px solid var(--erp-border,#cbd5e1);border-radius:6px;box-shadow:0 10px 25px rgba(15,23,42,0.22);max-height:240px;overflow-y:auto;display:flex;flex-direction:column;';
      dropdown.innerHTML = htmlConteudo;
      document.body.appendChild(dropdown);
      posicionarDropdown();
      requestAnimationFrame(posicionarDropdown);
    };

    const aplicarEnderecoSelecionado = (item) => {
      inputCep.value = aplicarMascaraCep(item.cep || inputCep.value);
      definirCampoAlvo(['logradouro', 'endereco_logradouro'], item.logradouro || '');
      definirCampoAlvo(['bairro', 'endereco_bairro'], item.bairro || '');
      definirCampoAlvo(['cidade', 'localidade', 'endereco_cidade'], item.localidade || '');
      definirCampoAlvo(['uf', 'estado', 'endereco_uf'], (item.uf || '').toUpperCase());

      if (item.complemento) {
        const compEl = container.querySelector('[data-campo="complemento"], [data-campo="endereco_complemento"]');
        if (compEl && !compEl.value.trim()) compEl.value = item.complemento;
      }

      alternarBloqueioCamposCep(true);
      fecharDropdown();

      const numEl = container.querySelector('[data-campo="numero"], [data-campo="endereco_numero"]');
      if (numEl && !numEl.disabled && !numEl.readOnly) {
        numEl.focus();
      }
    };

    const pesquisarCep = async (termoRaw) => {
      const q = String(termoRaw || '').trim();

      if (!q) {
        abrirDropdown('<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Digite algo para buscar (CEP ou logradouro)...</div>');
        return;
      }

      const digitos = q.replace(/\D/g, '');
      const ehBuscaPorCep = /^[\d-]+$/.test(q);

      if (ehBuscaPorCep && digitos.length !== 8) {
        abrirDropdown('<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Informe os 8 dígitos do CEP para buscar.</div>');
        return;
      }

      abrirDropdown('<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Buscando endereço...</div>');

      try {
        let lista = [];

        if (ehBuscaPorCep) {
          try {
            const urlViaCep = ['https:/', 'viacep.com.br', 'ws', digitos, 'json', ''].join('/');
            const resp = await fetch(urlViaCep);
            if (!resp.ok) throw new Error('ViaCEP indisponível');
            const dados = await resp.json();
            if (!dados.erro) lista = [dados];
          } catch (_) {
            const urlBrasilApi = ['https:/', 'brasilapi.com.br', 'api', 'cep', 'v1', digitos].join('/');
            const respFallback = await fetch(urlBrasilApi);
            if (respFallback.ok) {
              const fb = await respFallback.json();
              lista = [{
                cep: fb.cep,
                logradouro: fb.street,
                bairro: fb.neighborhood,
                localidade: fb.city,
                uf: fb.state,
                complemento: ''
              }];
            }
          }
        } else {
          if (q.length < 3) {
            abrirDropdown('<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Digite pelo menos 3 letras do logradouro...</div>');
            return;
          }
          const ufAtual = (container.querySelector('[data-campo="uf"], [data-campo="endereco_uf"]')?.value || 'CE').trim().toUpperCase();
          const cidadeAtual = (container.querySelector('[data-campo="cidade"], [data-campo="endereco_cidade"]')?.value || 'Fortaleza').trim();
          const urlLogradouro = ['https:/', 'viacep.com.br', 'ws', encodeURIComponent(ufAtual), encodeURIComponent(cidadeAtual), encodeURIComponent(q), 'json', ''].join('/');
          const resp = await fetch(urlLogradouro);
          if (!resp.ok) throw new Error('Falha na busca por logradouro');
          const dados = await resp.json();
          if (Array.isArray(dados)) lista = dados;
        }

        if (!dropdown) return;
        resultadosAtuais = lista.slice(0, 20);

        if (resultadosAtuais.length === 0) {
          dropdown.innerHTML = '<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:var(--erp-text-muted,#64748b);">Nenhum endereço encontrado.</div>';
          posicionarDropdown();
          return;
        }

        dropdown.innerHTML = resultadosAtuais.map((item, idx) => {
          const cepFmt = _esc(item.cep || '');
          const rua = _esc(item.logradouro || '(Sem logradouro)');
          const detalhes = [item.bairro, item.localidade ? `${item.localidade}/${item.uf}` : item.uf]
            .filter(Boolean)
            .map(_esc)
            .join(' • ');
          return `
            <button type="button" class="nexus-lookup-option" data-idx="${idx}" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:8px 12px;border:none;border-bottom:1px solid var(--erp-border,#f1f5f9);background:transparent;color:inherit;text-align:left;cursor:pointer;">
              <span style="font-size:12.5px;font-weight:600;">${cepFmt} — ${rua}</span>
              ${detalhes ? `<small style="font-size:11px;color:var(--erp-text-muted,#64748b);">${detalhes}</small>` : ''}
            </button>
          `;
        }).join('');

        posicionarDropdown();

        dropdown.querySelectorAll('.nexus-lookup-option').forEach((btn) => {
          btn.addEventListener('mouseenter', () => { btn.style.background = 'var(--erp-primary-soft,#eff6ff)'; });
          btn.addEventListener('mouseleave', () => { btn.style.background = 'transparent'; });
          btn.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const item = resultadosAtuais[Number(btn.dataset.idx)];
            if (item) aplicarEnderecoSelecionado(item);
          });
        });
      } catch (err) {
        console.error('[FieldRendererEngine] Erro ao buscar CEP:', err);
        if (dropdown) {
          dropdown.innerHTML = '<div class="nexus-lookup-status" style="padding:10px 12px;font-size:12px;color:#dc2626;">Erro ao consultar serviço de CEP.</div>';
        }
      }
    };

    inputCep.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        await pesquisarCep(inputCep.value);
      } else if (e.key === 'Escape') {
        if (dropdown) {
          e.preventDefault();
          e.stopPropagation();
          fecharDropdown();
        }
      }
    }, { capture: true });

    inputCep.addEventListener('input', () => {
      inputCep.value = aplicarMascaraCep(inputCep.value);
      if (inputCep.value.trim() === '') {
        alternarBloqueioCamposCep(false);
      }
    });

    inputCep.addEventListener('blur', () => setTimeout(fecharDropdown, 150));
    window.addEventListener('resize', fecharDropdown);
  }

  window.FieldRendererEngine = FieldRendererEngine;
})(window);
