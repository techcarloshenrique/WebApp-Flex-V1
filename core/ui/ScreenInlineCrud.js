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
    const bloqueado = Boolean(campo.somenteLeitura || campo.virtual || campo.relacao || typeof campo.calcular === 'function');

    if (bloqueado) {
      return `<input type="text" data-campo="${campo.nome}" class="nexus-input" value="${escaparAttr(valBase)}" readonly disabled style="height:30px;padding:2px 6px;width:100%;background:#f8fafc;color:#4338ca;font-weight:600;border-style:dashed;cursor:not-allowed;">`;
    }
    if ((campo.tipo === 'lookup' || campo.lookupEntidade) && global.FieldRendererEngine) {
      return global.FieldRendererEngine.renderizarCampo(campo, valBase, {
        somenteLeitura: Boolean(campo.somenteLeitura),
        contexto: 'inline'
      });
    }

    const roAttr = campo.somenteLeitura
      ? 'readonly disabled style="height:30px;padding:2px 6px;width:100%;min-width:110px;background:#f1f5f9;color:#64748b;cursor:not-allowed;"'
      : 'style="height:30px;padding:2px 6px;width:100%;min-width:110px;"';

    if (campo.tipo === 'select' && Array.isArray(campo.opcoes) && campo.opcoes.length > 0) {
      const ehBooleano = campo.opcoes.length === 2 && campo.opcoes[0] === 'Sim' && campo.opcoes[1] === 'Não';
      if (ehBooleano) {
        const checked = valBase === true || String(valBase).toLowerCase() === 'true' || String(valBase) === 'Sim' ? 'checked' : '';
        return `<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" data-campo="${campo.nome}" data-bool="1" ${checked} ${campo.somenteLeitura ? 'disabled' : ''}> Sim</label>`;
      }
      const opts = campo.opcoes.map((op) => {
        const sel = String(valBase ?? '') === String(op) ? 'selected' : '';
        return `<option value="${escaparAttr(op)}" ${sel}>${escaparAttr(op)}</option>`;
      }).join('');
      return `<select data-campo="${campo.nome}" class="nexus-input" ${roAttr}><option value="">Selecione...</option>${opts}</select>`;
    }

    const tipo = ['date', 'email', 'number', 'tel', 'time'].includes(campo.tipo) ? campo.tipo : 'text';
    const valFormatado = tipo === 'date' && valBase ? String(valBase).slice(0, 10) : valBase;
    return `<input type="${tipo}" data-campo="${campo.nome}" class="nexus-input" value="${escaparAttr(valFormatado)}" placeholder="${escaparAttr(campo.titulo)}" ${roAttr}>`;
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

      const tbody = container.querySelector('.nexus-table tbody');
      if (!tbody) return null;
      if (tbody.querySelector('.nexus-td-empty')) tbody.innerHTML = '';

      const registroAnterior = instancia.state.registroAtivo;
      const tr = document.createElement('tr');
      tr.className = 'nexus-inline-new-row';
      tbody.appendChild(tr);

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
      tr.classList.add('nexus-inline-editing');
      tr.style.background = 'rgba(37, 99, 235, 0.08)';
      tr.style.boxShadow = 'inset 4px 0 0 var(--erp-primary, #2563eb)';
      const tabela = tr.closest('table');
      const ths = tabela ? Array.from(tabela.querySelectorAll('thead th')) : [];

      // Segue exatamente a mesma ordem e visibilidade (display) dos cabeçalhos <th> da tabela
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

      tr.innerHTML = colunasRenderizar.map(({ campo: c, display, largura }) => {
        let val = '';
        if (typeof c.calcular === 'function') {
          val = c.calcular(dadosBase) ?? '';
        } else if (c.relacao) {
          const alvo = Array.isArray(dadosBase[c.relacao]) ? dadosBase[c.relacao][0] : dadosBase[c.relacao];
          val = alvo?.[c.campoDestino || c.nome] ?? dadosBase[c.nome] ?? '';
        } else {
          val = dadosBase[c.nome] ?? '';
        }

        const styleParts = ['padding:6px 8px', 'vertical-align:middle'];
        if (display === 'none') styleParts.push('display:none');
        if (largura) styleParts.push(`width:${largura}`, `min-width:${largura}`, `max-width:${largura}`);

        return `<td style="${styleParts.join(';')};">${gerarControleHtml(c, val, ehNovo)}</td>`;
      }).join('');



      const camposLookup = schema.campos.filter((c) => c.tipo === 'lookup' || c.lookupEntidade);
      if (camposLookup.length > 0 && global.FieldRendererEngine) {
        global.FieldRendererEngine.vincularInteracoes(tr, camposLookup, {
          contexto: 'inline',
          registro: dadosBase
        });

        tr.querySelectorAll('.nexus-lookup-field').forEach((wrap) => {
          const fieldContainer = wrap.closest('.nexus-field');
          if (fieldContainer) {
            fieldContainer.style.margin = '0';
            fieldContainer.style.gap = '0';
            const labelSpan = fieldContainer.querySelector(':scope > span:first-child, :scope > label');
            if (labelSpan) labelSpan.remove();
          }

          const display = wrap.querySelector('.nexus-lookup-display');
          const trigger = wrap.querySelector('.nexus-lookup-trigger');
          if (!display) return;

          display.querySelector('.nexus-lookup-placeholder')?.remove();

          const quickInput = document.createElement('input');
          quickInput.type = 'text';
          quickInput.className = 'nexus-lookup-quick-search';
          quickInput.placeholder = 'Digitar ou buscar...';
          quickInput.style.cssText = 'border:none;outline:none;background:transparent;font-size:0.8rem;color:inherit;min-width:90px;flex:1 1 90px;height:24px;';
          display.appendChild(quickInput);

          quickInput.addEventListener('click', (e) => e.stopPropagation());

          const injetarTermoNaModal = (termo) => {
            if (!termo) return;
            setTimeout(() => {
              const overlay = document.querySelector('.nexus-lookup-overlay');
              const modalInput = overlay?.querySelector('.nexus-lookup-input');
              if (modalInput) {
                modalInput.value = termo;
                modalInput.dispatchEvent(new Event('input', { bubbles: true }));
                modalInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
                overlay.querySelector('.nexus-lookup-searchbar button')?.click();
                modalInput.focus();
              }
            }, 30);
          };

          quickInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              const termo = quickInput.value.trim();
              quickInput.value = '';
              trigger?.click();
              injetarTermoNaModal(termo);
            }
          });

          trigger?.addEventListener('click', () => {
            const termo = quickInput.value.trim();
            if (!termo) return;
            quickInput.value = '';
            injetarTermoNaModal(termo);
          });
        });
      }

      this._vincularMascaras(tr, schema);
      tr.querySelector('input:not([disabled]):not([type="hidden"]), select:not([disabled]), .nexus-lookup-quick-search')?.focus();
      global.ToolbarBridge?.alternarEstadoEdicao(schema.id, true);

      const salvar = async () => {
        let payload = { ...dadosBase };

        if (camposLookup.length > 0 && global.FieldRendererEngine) {
          payload = global.FieldRendererEngine.coletarPayload(tr, payload);
        }

        tr.querySelectorAll('[data-campo]').forEach((el) => {
          payload[el.dataset.campo] = el.dataset.bool === '1' ? el.checked : el.value.trim();
        });

        if (schema.chaveEstrangeira && state.chavePai && !payload[schema.chaveEstrangeira]) {
          payload[schema.chaveEstrangeira] = state.chavePai;
        }

        if (!this._validarPayload(tr, schema, payload)) return false;

        if (typeof global.ScreenBuilderEngine?.opcoesGlobais?.onSalvar === 'function') {
          await global.ScreenBuilderEngine.opcoesGlobais.onSalvar(schema, payload, state.chavePai);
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
      tr.addEventListener('keydown', (e) => {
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
