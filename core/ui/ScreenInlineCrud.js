(function (global) {
  'use strict';

  const MASCARAS = {
    cpf(v) {
      return v.replace(/\D/g, '').slice(0, 11)
        .replace(/(\d{3})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d)/, '$1.$2')
        .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    },
    cep(v) {
      return v.replace(/\D/g, '').slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
    },
    telefone(v) {
      const d = v.replace(/\D/g, '').slice(0, 11);
      if (d.length <= 10) return d.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').trim();
      return d.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').trim();
    },
    uf(v) {
      return v.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2);
    }
  };

  let _canvasMedicao = null;
  function _medirTextoPx(texto, el) {
    if (!texto) return 0;
    if (!_canvasMedicao) _canvasMedicao = document.createElement('canvas');
    const ctx = _canvasMedicao.getContext('2d');
    const cs = el ? window.getComputedStyle(el) : null;
    ctx.font = cs ? `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}` : '400 13px sans-serif';
    return Math.ceil(ctx.measureText(String(texto)).width);
  }

  function _ajustarLarguraInputInline(el) {
    if (!el || !el.isConnected) return;
    const tag = el.tagName;

    if (tag === 'SELECT') {
      const textoOpcao = el.options[el.selectedIndex]?.text || el.value || 'Selecione...';
      const larguraPx = Math.max(88, _medirTextoPx(textoOpcao, el) + 38);
      el.style.width = `${larguraPx}px`;
      el.style.minWidth = `${larguraPx}px`;
      el.style.maxWidth = 'none';
      return;
    }

    if (tag === 'INPUT' && el.type !== 'checkbox' && el.type !== 'hidden') {
      if (el.type === 'date') {
        el.style.width = '136px';
        el.style.minWidth = '136px';
        el.style.maxWidth = 'none';
        return;
      }
      if (el.type === 'time') {
        el.style.width = '96px';
        el.style.minWidth = '96px';
        el.style.maxWidth = 'none';
        return;
      }

      const textoRef = el.value !== '' ? el.value : (el.placeholder || '');
      const extraPadding = el.classList.contains('nexus-inline-readonly') ? 22 : 28;
      const minPx = el.classList.contains('nexus-inline-readonly') ? 44 : 64;
      const larguraPx = Math.max(minPx, _medirTextoPx(textoRef, el) + extraPadding);

      el.style.width = `${larguraPx}px`;
      el.style.minWidth = `${larguraPx}px`;
      el.style.maxWidth = 'none';
    }
  }

  function _vincularAutoWidthInline(tr) {
    if (!tr) return;
    const aplicarTodos = () => {
      tr.querySelectorAll('input.nexus-input, select.nexus-input').forEach((el) => {
        _ajustarLarguraInputInline(el);
      });
    };

    tr.querySelectorAll('input.nexus-input, select.nexus-input').forEach((el) => {
      el.addEventListener('input', () => _ajustarLarguraInputInline(el));
      el.addEventListener('change', () => _ajustarLarguraInputInline(el));
    });

    aplicarTodos();
    requestAnimationFrame(aplicarTodos);
  }

  function validarCpf(cpf) {
    const d = String(cpf || '').replace(/\D/g, '');
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    let soma = 0;
    for (let i = 0; i < 9; i++) soma += Number(d[i]) * (10 - i);
    let resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    if (resto !== Number(d[9])) return false;
    soma = 0;
    for (let i = 0; i < 10; i++) soma += Number(d[i]) * (11 - i);
    resto = (soma * 10) % 11;
    if (resto === 10 || resto === 11) resto = 0;
    return resto === Number(d[10]);
  }

  function resolverValorInicial(campo, valorAtual, ehNovo) {
    if (valorAtual !== undefined && valorAtual !== null && String(valorAtual).trim() !== '') {
      return valorAtual;
    }
    if ((ehNovo || campo.somenteLeitura) && campo.valorPadrao !== '' && campo.valorPadrao !== undefined) {
      return typeof campo.valorPadrao === 'function' ? campo.valorPadrao() : campo.valorPadrao;
    }
    return '';
  }

  function escaparAttr(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function notificarAviso(msg) {
    if (global.NexusFeedback?.toast) global.NexusFeedback.toast(msg, 'warning');
    else alert(msg);
  }

  function gerarControleHtml(campo, valorAtual, ehNovo) {
    const valBase = resolverValorInicial(campo, valorAtual, ehNovo);
    const ehRelacaoEditavel = Boolean(campo.relacaoEditavel);
    const bloqueado = Boolean(campo.somenteLeitura || (!ehRelacaoEditavel && (campo.virtual || campo.relacao)) || typeof campo.calcular === 'function');

    if (bloqueado) {
      return `<input type="text" data-campo="${campo.nome}" class="nexus-input nexus-inline-readonly" style="color:#f87171 !important;" value="${escaparAttr(valBase)}" readonly disabled>`;
    }
    if ((campo.tipo === 'lookup' || campo.lookupEntidade) && global.FieldRendererEngine) {
      return global.FieldRendererEngine.renderizarCampo(campo, valBase, {
        somenteLeitura: Boolean(campo.somenteLeitura),
        contexto: 'inline'
      });
    }

    if (campo.tipo === 'select' && Array.isArray(campo.opcoes) && campo.opcoes.length > 0) {
      const ehBooleano = campo.opcoes.length === 2 && campo.opcoes[0] === 'Sim' && campo.opcoes[1] === 'Não';
      if (ehBooleano) {
        const checked = valBase === true || String(valBase).toLowerCase() === 'true' || String(valBase) === 'Sim' ? 'checked' : '';
        return `<label class="nexus-inline-bool"><input type="checkbox" data-campo="${campo.nome}" data-bool="1" ${checked}></label>`;
      }
      const opts = campo.opcoes.map((op) => {
        const sel = String(valBase ?? '') === String(op) ? 'selected' : '';
        return `<option value="${escaparAttr(op)}" ${sel}>${escaparAttr(op)}</option>`;
      }).join('');
      return `<select data-campo="${campo.nome}" class="nexus-input"><option value="">Selecione...</option>${opts}</select>`;
    }

    const tipo = ['date', 'email', 'number', 'tel', 'time'].includes(campo.tipo) ? campo.tipo : 'text';
    const valFormatado = tipo === 'date' && valBase ? String(valBase).slice(0, 10) : valBase;
    return `<input type="${tipo}" data-campo="${campo.nome}" class="nexus-input" value="${escaparAttr(valFormatado)}" placeholder="${escaparAttr(campo.titulo)}">`;
  }
  const ScreenInlineCrud = {
    sessoesAtivas: new Map(),

    estaEditando(schemaId) {
      return this.sessoesAtivas.has(schemaId);
    },

    _obterRegistroPai(instancia) {
      return instancia?.state?.registroPai
        || instancia?.instanciaMestre?.state?.registroAtivo
        || null;
    },

    _dispararRefreshDependentes(entidadeId) {
      const alvos = global.DataCatalog?.obterAlvosRefresh?.(entidadeId) || [];
      alvos.forEach((recursoAlvo) => {
        document.dispatchEvent(new CustomEvent('nexus:grid-refresh', {
          detail: { recurso: recursoAlvo, origem: entidadeId, manterSelecao: true }
        }));
      });
    },

    iniciarNovo(instancia, container, dadosBaseOverride = null) {
      if (!instancia) return null;

      if (instancia.schema?.comportamento === 'modal' && global.FormModalEngine) {
        return global.FormModalEngine.abrir(instancia, null, dadosBaseOverride);
      }

      if (this.estaEditando(instancia.schema.id)) return null;

      const parentRow = this._obterRegistroPai(instancia);
      if (global.DataCatalog?.verificarPermissao && !global.DataCatalog.verificarPermissao(instancia.schema.id, 'incluir', null, parentRow)) {
        notificarAviso('Inclusão bloqueada pelas regras deste registro.');
        return null;
      }

      const ehArvore = instancia.schema?.modo === 'arvore';
      const tbody = container.querySelector(ehArvore ? '.nexus-tree-table tbody' : '.nexus-table tbody');
      if (!tbody) return null;
      if (tbody.querySelector('.nexus-td-empty')) tbody.innerHTML = '';

      const registroAnterior = instancia.state.registroAtivo;
      const dadosIniciais = dadosBaseOverride ? { ...dadosBaseOverride } : {};

      const colsEntidade = global.DataCatalog?.obterColunas?.(instancia.schema.entidadeId || instancia.schema.id) || [];
      colsEntidade.forEach((col) => {
        if (dadosIniciais[col.id] === undefined && col.valorPadrao !== undefined && col.valorPadrao !== '') {
          dadosIniciais[col.id] = typeof col.valorPadrao === 'function' ? col.valorPadrao() : col.valorPadrao;
        }
      });

      if (instancia.schema.chaveEstrangeira && instancia.state.chavePai) {
        dadosIniciais[instancia.schema.chaveEstrangeira] = instancia.state.chavePai;
      }

      const tr = document.createElement('tr');
      tr.className = ehArvore ? 'nexus-tree-row nexus-inline-new-row' : 'nexus-inline-new-row';

      if (ehArvore) {
        if (!dadosIniciais.grupo_superior && registroAnterior) {
          const ehGrupoSel = registroAnterior.nivel_arvore === 'grupo';
          dadosIniciais.grupo_superior = ehGrupoSel ? registroAnterior.id : (registroAnterior.grupo_superior || null);
        }

        const trPai = dadosIniciais.grupo_superior
          ? tbody.querySelector(`tr.nexus-tree-row[data-node-id="${dadosIniciais.grupo_superior}"]`)
          : null;

        if (trPai && trPai.nextElementSibling) {
          tbody.insertBefore(tr, trPai.nextElementSibling);
        } else {
          tbody.appendChild(tr);
        }
      } else {
        tbody.appendChild(tr);
      }

      instancia.state.registroAtivo = dadosIniciais;

      const sessao = this._ativarLinha(instancia, tr, dadosIniciais, true, () => {
        this.sessoesAtivas.delete(instancia.schema.id);
        instancia.state.registroAtivo = registroAnterior;
        global.ToolbarBridge?.alternarEstadoEdicao(instancia.schema.id, false);
        instancia.renderizar();
      });

      tr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return sessao;
    },

    editarLinha(instancia, tr, registro) {
      if (!instancia || !registro) return null;

      if (instancia.schema?.comportamento === 'modal' && global.FormModalEngine) {
        return global.FormModalEngine.abrir(instancia, registro);
      }

      if (!tr || this.estaEditando(instancia.schema.id)) return null;

      const parentRow = this._obterRegistroPai(instancia);
      if (global.DataCatalog?.verificarPermissao && !global.DataCatalog.verificarPermissao(instancia.schema.id, 'editar', registro, parentRow)) {
        notificarAviso('Edição bloqueada pelas regras deste registro.');
        return null;
      }

      const registroAnterior = instancia.state.registroAtivo;
      instancia.state.registroAtivo = registro;

      return this._ativarLinha(instancia, tr, registro, false, () => {
        this.sessoesAtivas.delete(instancia.schema.id);
        instancia.state.registroAtivo = registroAnterior;
        global.ToolbarBridge?.alternarEstadoEdicao(instancia.schema.id, false);
        instancia.renderizar();
      });
    },

    _vincularMascaras(tr, schema) {
      schema.campos.forEach((c) => {
        const input = tr.querySelector(`[data-campo="${c.nome}"]`);
        if (!input || (!c.mascara && !c.mascaraCondicional)) return;

        input.addEventListener('input', () => {
          let tipoMascara = c.mascara;
          if (c.mascaraCondicional) {
            const refEl = tr.querySelector(`[data-campo="${c.mascaraCondicional.campo}"]`);
            tipoMascara = refEl ? (c.mascaraCondicional.mapa[refEl.value] || '') : '';
          }
          if (tipoMascara && MASCARAS[tipoMascara]) {
            input.value = MASCARAS[tipoMascara](input.value);
            _ajustarLarguraInputInline(input);
          }
        });
      });
    },

    _validarPayload(tr, schema, payload) {
      for (const c of schema.campos) {
        const val = payload[c.nome];
        const el = tr.querySelector(`[data-campo="${c.nome}"]`);

        if (c.obrigatorio && (val === '' || val === null || val === undefined)) {
          notificarAviso(`O campo "${c.titulo}" é obrigatório.`);
          el?.focus();
          return false;
        }
        if (val && c.validacao === 'cpf' && !validarCpf(val)) {
          notificarAviso(`O CPF informado em "${c.titulo}" é inválido.`);
          el?.focus();
          return false;
        }
        if (val && c.validacao === 'cep' && String(val).replace(/\D/g, '').length !== 8) {
          notificarAviso(`O CEP informado em "${c.titulo}" deve ter 8 dígitos.`);
          el?.focus();
          return false;
        }
      }
      return true;
    },
    _ativarLinha(instancia, tr, dadosBase, ehNovo, onEncerrar) {
      const { schema, state } = instancia;
      tr.classList.add('nexus-inline-editing', 'is-selected');
      tr.style.background = '';
      tr.style.boxShadow = '';

      const tabela = tr.closest('table');
      const temRowHeader = Boolean(tabela?.querySelector('thead th.nexus-row-header'));
      const ths = tabela
        ? Array.from(tabela.querySelectorAll('thead th[data-sort-col]'))
        : [];

      const colunasRenderizar = ths.length > 0
        ? ths.map((th) => {
            const colId = th.dataset.sortCol;
            const campoObj = schema.campos.find((c) => c.nome === colId) || { nome: colId, titulo: th.textContent.trim(), somenteLeitura: true };
            return {
              campo: campoObj,
              display: th.style.display || '',
              largura: campoObj.largura || th.style.minWidth || ''
            };
          })
        : schema.campos.map((c) => ({ campo: c, display: '', largura: c.largura || '' }));

      const rowHeaderHtml = temRowHeader
        ? `<td class="nexus-row-header" aria-hidden="true"></td>`
        : '';


      tr.innerHTML = rowHeaderHtml + colunasRenderizar.map(({ campo: c, display, largura }) => {
        let val = '';
        if (typeof c.calcular === 'function') {
          val = c.calcular(dadosBase) ?? '';
        } else if (c.tipo === 'lookup' || c.lookupEntidade) {
          val = dadosBase[c.nome] ?? '';
        } else if (c.relacao) {
          const alvo = Array.isArray(dadosBase[c.relacao]) ? dadosBase[c.relacao][0] : dadosBase[c.relacao];
          val = alvo?.[c.campoDestino || c.nome] ?? dadosBase[c.nome] ?? '';
        } else {
          val = dadosBase[c.nome] ?? '';
        }

        const ehNumerico = c.tipo === 'number' || c.nome === schema.chavePrimaria;
        const ehBooleano = c.tipo === 'boolean' || c.nome === 'principal' || c.nome === 'status';
        const tdClasses = [
          ehNumerico ? 'nexus-cell-num' : '',
          ehBooleano ? 'nexus-cell-bool' : ''
        ].filter(Boolean).join(' ');

        const styleParts = [];
        if (display === 'none') {
          styleParts.push('display:none');
        } else {
          styleParts.push('width:auto', 'max-width:none');
          if (largura) styleParts.push(`min-width:${largura}`);
        }

        const clsAttr = tdClasses ? ` class="${tdClasses}"` : '';
        const stAttr = styleParts.length ? ` style="${styleParts.join(';')}"` : '';

        return `<td${clsAttr}${stAttr}>${gerarControleHtml(c, val, ehNovo)}</td>`;
      }).join('');

      if (global.FieldRendererEngine) {
        global.FieldRendererEngine.vincularInteracoes(tr, schema.campos, {
          contexto: 'inline',
          registro: dadosBase
        });
      }

      const camposLookup = schema.campos.filter((c) => c.tipo === 'lookup' || c.lookupEntidade);
      if (camposLookup.length > 0 && global.FieldRendererEngine) {
        global.FieldRendererEngine.vincularInteracoes(tr, camposLookup, {
          contexto: 'inline',
          registro: dadosBase
        });
      }

      this._vincularMascaras(tr, schema);
      _vincularAutoWidthInline(tr);

      tr.querySelector('input:not([disabled]):not([type="hidden"]), select:not([disabled])')?.focus();
      global.ToolbarBridge?.alternarEstadoEdicao(schema.id, true);

      const salvar = async () => {
        let payload = { ...dadosBase };

        if (camposLookup.length > 0 && global.FieldRendererEngine) {
          payload = global.FieldRendererEngine.coletarPayload(tr, payload);
        } else {
          tr.querySelectorAll('[data-campo]').forEach((el) => {
            payload[el.dataset.campo] = el.dataset.bool === '1' ? el.checked : el.value.trim();
          });
        }

        if (schema.chaveEstrangeira && state.chavePai && !payload[schema.chaveEstrangeira]) {
          payload[schema.chaveEstrangeira] = state.chavePai;
        }

        if (!this._validarPayload(tr, schema, payload)) return false;

        tr.classList.add('is-row-updating');
        document.dispatchEvent(new CustomEvent('nexus:grid-row-updating', {
          detail: { origem: schema.entidadeId || schema.id }
        }));

        try {
          if (typeof global.ScreenBuilderEngine?.opcoesGlobais?.onSalvar === 'function') {
            await global.ScreenBuilderEngine.opcoesGlobais.onSalvar(schema, payload, state.chavePai);
          }
        } catch (err) {
          tr.classList.remove('is-row-updating');
          const alvos = global.DataCatalog?.obterAlvosRefresh?.(schema.entidadeId || schema.id) || [];
          alvos.forEach((rec) => global.ScreenBuilderEngine?.instancias?.[rec]?.marcarLinhaAtualizando?.(false));
          throw err;
        }

        this.sessoesAtivas.delete(schema.id);
        global.ToolbarBridge?.alternarEstadoEdicao(schema.id, false);

        if (typeof instancia.recarregarPreservandoSelecao === 'function') {
          await instancia.recarregarPreservandoSelecao();
        } else {
          instancia.renderizar();
        }

        this._dispararRefreshDependentes(schema.id);
        return true;
      };

      const cancelar = () => onEncerrar();

      tr.querySelector('[data-inline-save]')?.addEventListener('click', (e) => { e.stopPropagation(); salvar(); });
      tr.querySelector('[data-inline-cancel]')?.addEventListener('click', (e) => { e.stopPropagation(); cancelar(); });

      tr.addEventListener('keydown', (e) => {
        const ehLookupOuCep = e.target.classList?.contains('nexus-lookup-input-unico')
          || e.target.dataset?.campo === 'cep'
          || e.target.dataset?.campo === 'endereco_cep';

        if (ehLookupOuCep) return;

        if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); salvar(); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelar(); }
      });

      const sessao = { tr, salvar, cancelar };
      this.sessoesAtivas.set(schema.id, sessao);
      return sessao;
    }
  };

  global.ScreenInlineCrud = ScreenInlineCrud;
})(window);
