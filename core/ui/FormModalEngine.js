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

  function escaparAttr(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function notificarAviso(msg) {
    if (global.NexusFeedback?.toast) global.NexusFeedback.toast(msg, 'warning');
    else if (global.FeedbackManager?.aviso) global.FeedbackManager.aviso(msg);
    else alert(msg);
  }

  function resolverCamposFormulario(schema) {
    const entidadeId = schema.entidadeId || schema.entidade || schema.id;
    const colsCatalog = global.DataCatalog?.obterColunas?.(entidadeId) || [];

    if (colsCatalog.length > 0) {
      return colsCatalog
        .filter((col) => {
          if (col.id === schema.chavePrimaria) return false;
          if (typeof col.calcular === 'function') return false;
          if (col.relacao && col.relacaoFiltro) return false;
          if (col.relacao && col.campoDestino) return false;
          return true;
        })
        .map((col) => ({
          ...col,
          id: col.id,
          nome: col.id,
          label: col.label || col.id,
          titulo: col.label || col.id,
          obrigatorio: Boolean(col.fixa || col.obrigatorio),
          fixa: Boolean(col.fixa || col.obrigatorio),
          somenteLeitura: Boolean(col.somenteLeitura)
        }));
    }

    return (schema.campos || []).filter((c) => !c.virtual && typeof c.calcular !== 'function' && c.nome !== schema.chavePrimaria);
  }

  function renderControleFallback(campo, valorAtual) {
    const ro = campo.somenteLeitura ? 'readonly disabled' : '';
    return `
      <div class="nexus-modal-field">
        <label>${escaparAttr(campo.titulo)}</label>
        <input type="text" data-campo="${escaparAttr(campo.nome)}" class="nexus-input" value="${escaparAttr(valorAtual)}" ${ro} />
      </div>`;
  }
  const FormModalEngine = {
    modalAtivo: null,

    estaAberto() {
      return Boolean(this.modalAtivo);
    },

    fechar() {
      if (!this.modalAtivo) return;
      this.modalAtivo.remove();
      this.modalAtivo = null;
    },

    abrir(instancia, registro = null, dadosBaseOverride = null) {
      if (!instancia || this.estaAberto()) return null;

      const { schema, state } = instancia;
      const entidadeId = schema.entidadeId || schema.id;
      const ehNovo = !registro || !registro[schema.chavePrimaria];
      const acao = ehNovo ? 'incluir' : 'editar';
      const parentRow = state?.registroPai || instancia?.instanciaMestre?.state?.registroAtivo || null;

      if (global.DataCatalog?.verificarPermissao && !global.DataCatalog.verificarPermissao(entidadeId, acao, registro, parentRow)) {
        notificarAviso(ehNovo ? 'Inclusão bloqueada pelas regras deste registro.' : 'Edição bloqueada pelas regras deste registro.');
        return null;
      }

      const dadosBase = ehNovo
        ? { ...(dadosBaseOverride || {}) }
        : { ...registro };

      const campos = resolverCamposFormulario(schema);

      if (ehNovo) {
        campos.forEach((col) => {
          if (dadosBase[col.nome] === undefined && col.valorPadrao !== undefined && col.valorPadrao !== '') {
            dadosBase[col.nome] = typeof col.valorPadrao === 'function' ? col.valorPadrao() : col.valorPadrao;
          }
        });
        if (schema.chaveEstrangeira && state.chavePai) {
          dadosBase[schema.chaveEstrangeira] = state.chavePai;
        }
      }

      const optsRender = { ehNovo, contexto: 'modal', registro: dadosBase };
      const camposHtml = campos.map((c) => {
        const val = c.relacao ? (dadosBase[c.relacao]?.[c.nome] ?? dadosBase[c.nome] ?? '') : (dadosBase[c.nome] ?? '');
        return global.FieldRendererEngine
          ? global.FieldRendererEngine.renderizarCampo(c, val, optsRender)
          : renderControleFallback(c, val);
      }).join('');

      const tituloModal = `${ehNovo ? 'Novo Registro' : 'Editar Registro'} — ${schema.titulo || schema.id}`;

      const overlay = document.createElement('div');
      overlay.className = 'nexus-form-modal-overlay';
      overlay.innerHTML = `
        <div class="nexus-form-modal" role="dialog" aria-modal="true" aria-labelledby="nexus-fmodal-title">
          <div class="nexus-form-modal__header">
            <h3 id="nexus-fmodal-title">${escaparAttr(tituloModal)}</h3>
            <button type="button" class="nexus-form-modal__close" data-action="fechar" title="Fechar (Esc)">✕</button>
          </div>
          <form class="nexus-form-modal__body" novalidate>
            <div class="nexus-form-modal__grid">
              ${camposHtml}
            </div>
            <div class="nexus-form-modal__footer">
              <button type="button" class="nexus-btn nexus-btn--ghost" data-action="fechar">Cancelar</button>
              <button type="submit" class="nexus-btn nexus-btn--primary">Salvar</button>
            </div>
          </form>
        </div>
      `;

      document.body.appendChild(overlay);
      this.modalAtivo = overlay;

      const form = overlay.querySelector('form');
      this._vincularMascaras(form, campos);
      global.FieldRendererEngine?.vincularInteracoes(form, campos, optsRender);

      overlay.querySelectorAll('[data-action="fechar"]').forEach((btn) => {
        btn.addEventListener('click', () => this.fechar());
      });

      overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          this.fechar();
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        await this._salvar(instancia, form, campos, dadosBase);
      });

      form.querySelector('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])')?.focus();
      return overlay;
    },

    _vincularMascaras(container, campos) {
      campos.forEach((c) => {
        const input = container.querySelector(`[data-campo="${c.nome}"]`);
        if (!input || (!c.mascara && !c.mascaraCondicional)) return;

        const aplicar = () => {
          let tipoMascara = c.mascara;
          if (c.mascaraCondicional) {
            const refEl = container.querySelector(`[data-campo="${c.mascaraCondicional.campo}"]`);
            tipoMascara = refEl ? (c.mascaraCondicional.mapa[refEl.value] || '') : '';
          }
          if (tipoMascara && MASCARAS[tipoMascara]) {
            input.value = MASCARAS[tipoMascara](input.value);
          }
        };

        input.addEventListener('input', aplicar);
        if (c.mascaraCondicional) {
          const refEl = container.querySelector(`[data-campo="${c.mascaraCondicional.campo}"]`);
          refEl?.addEventListener('change', aplicar);
        }
      });
    },

    _validarPayload(container, campos, payload) {
      for (const c of campos) {
        const val = payload[c.nome];
        const el = container.querySelector(`[data-campo="${c.nome}"]`);
        const vazio = val === '' || val === null || val === undefined || (Array.isArray(val) && val.length === 0);

        if (c.obrigatorio && vazio) {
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
        if (val && c.validacao === 'data_passada') {
          const hoje = new Date().toISOString().slice(0, 10);
          if (String(val).slice(0, 10) > hoje) {
            notificarAviso(`A data informada em "${c.titulo}" não pode ser futura.`);
            el?.focus();
            return false;
          }
        }
      }
      return true;
    },

    async _salvar(instancia, form, campos, dadosBase) {
      const { schema, state } = instancia;
      const payload = global.FieldRendererEngine
        ? global.FieldRendererEngine.coletarPayload(form, dadosBase)
        : { ...dadosBase };

      if (schema.chaveEstrangeira && state.chavePai && !payload[schema.chaveEstrangeira]) {
        payload[schema.chaveEstrangeira] = state.chavePai;
      }

      if (!this._validarPayload(form, campos, payload)) return false;

      const btnSalvar = form.querySelector('button[type="submit"]');
      if (btnSalvar) btnSalvar.disabled = true;

      try {
        if (typeof global.ScreenBuilderEngine?.opcoesGlobais?.onSalvar === 'function') {
          await global.ScreenBuilderEngine.opcoesGlobais.onSalvar(schema, payload, state.chavePai);
        }

        this.fechar();

        if (typeof instancia.recarregarPreservandoSelecao === 'function') {
          await instancia.recarregarPreservandoSelecao();
        } else {
          await instancia.renderizar();
        }

        const entidadeId = schema.entidadeId || schema.id;
        const alvos = global.DataCatalog?.obterAlvosRefresh?.(entidadeId) || [];
        alvos.forEach((recursoAlvo) => {
          document.dispatchEvent(new CustomEvent('nexus:grid-refresh', {
            detail: { recurso: recursoAlvo, origem: entidadeId, manterSelecao: true }
          }));
        });

        return true;
      } finally {
        if (btnSalvar) btnSalvar.disabled = false;
      }
    }
  };

  global.FormModalEngine = FormModalEngine;
})(window);
