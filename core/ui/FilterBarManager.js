/**
 * core/ui/FilterBarManager.js
 * Gerenciador modular de filtros com carrossel horizontal (< >) e ações fixas.
 */
window.FilterBarManager = window.FilterBarManager || (() => {
  const instancias = new Map();
  const STORAGE_KEY_SIZE = 'erp_toolbar_size';
  const STORAGE_PREFIX_FILTERS = 'erp_fb_saved_';

  function _injetarEstilosSlide() {
    if (document.getElementById('nexus-fb-external-css')) return;

    const link = document.createElement('link');
    link.id = 'nexus-fb-external-css';
    link.rel = 'stylesheet';
    link.href = 'assets/css/nexus-filterbar.css';
    document.head.appendChild(link);
  }

  function criarSvg(paths, size = 16) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="fill:none !important; stroke:currentColor !important; stroke-width:2px; stroke-linecap:round; stroke-linejoin:round; display:block;" aria-hidden="true">${paths}</svg>`;
  }

  function obterTamanhoSalvo(fallback = 'md') {
    const salvo = localStorage.getItem(STORAGE_KEY_SIZE);
    return ['xs', 'sm', 'md', 'lg'].includes(salvo) ? salvo : fallback;
  }

  function resolverIdInstancia(target, idExplicito) {
    if (idExplicito) return String(idExplicito);
    if (typeof target === 'string') {
      const limpo = target.replace(/[^a-zA-Z0-9_-]/g, '');
      if (limpo) return limpo;
    }
    return 'fb-' + Math.random().toString(36).slice(2, 9);
  }

  function lerStorageFiltros(chave) {
    if (!chave) return null;
    try { const raw = localStorage.getItem(chave); return raw ? JSON.parse(raw) : null; } catch { return null; }
  }

  function gravarStorageFiltros(chave, dados) {
    if (!chave) return;
    try { localStorage.setItem(chave, JSON.stringify(dados)); } catch {}
  }

  function _vincularLookupAutocomplete(input, campo, onSelecionar) {
    let dropdown = null;
    let resultadosAtuais = [];

    const fechar = () => {
      if (dropdown) {
        dropdown.remove();
        dropdown = null;
      }
    };

    const obterInputVisivel = () => {
      if (input && input.isConnected && input.getBoundingClientRect().width > 0) {
        return input;
      }
      if (document.activeElement && document.activeElement.classList?.contains('nexus-fb__input--lookup')) {
        return document.activeElement;
      }
      const fbId = input?.closest('[data-filterbar-id]')?.dataset?.filterbarId;
      const selector = fbId
        ? `[data-filterbar-id="${fbId}"] [data-field-id="${campo.id}"] input`
        : `[data-field-id="${campo.id}"] input`;
      return document.querySelector(selector) || input;
    };

    const posicionar = () => {
      if (!dropdown) return;
      const alvo = obterInputVisivel();
      const rect = alvo.getBoundingClientRect();
      const fallbackEl = alvo.closest('.nexus-fb__item') || alvo.closest('.nexus-filterbar') || alvo;
      const rectFinal = rect.width > 0 ? rect : fallbackEl.getBoundingClientRect();

      if (rectFinal.width > 0) {
        dropdown.style.top = `${Math.round(rectFinal.bottom + 4)}px`;
        dropdown.style.left = `${Math.round(rectFinal.left)}px`;
        dropdown.style.minWidth = `${Math.max(Math.round(rectFinal.width), 250)}px`;
      }
    };

    const pesquisar = async (termo) => {
      fechar();
      const entidadeAlvo = campo.lookupEntidade || '';
      if (!entidadeAlvo) return;

      dropdown = document.createElement('div');
      dropdown.className = 'nexus-fb-lookup-dropdown';
      dropdown.style.cssText = 'position:fixed;z-index:999999;background:#ffffff;border:1px solid #cbd5e1;border-radius:6px;box-shadow:0 10px 25px rgba(15,23,42,0.18);max-height:230px;overflow-y:auto;display:flex;flex-direction:column;';
      dropdown.innerHTML = '<div class="nexus-fb-lookup-status" style="padding:10px 12px;font-size:12px;color:#64748b;">Pesquisando...</div>';
      document.body.appendChild(dropdown);
      posicionar();
      requestAnimationFrame(posicionar);

      const campoExibicao = campo.lookupCampoExibicao || 'nome';
      let lista = [];

      try {
        const entCat = window.DataCatalog?.obterEntidade?.(entidadeAlvo);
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
        const q = String(termo || '').toLowerCase();
        lista = brutos
          .filter((item) => !q || String(item[campoExibicao] || item.nome || '').toLowerCase().includes(q))
          .slice(0, 20);
      } catch (err) {
        console.error('[FilterBarManager] Erro ao buscar lookup:', err);
        if (dropdown) {
          dropdown.innerHTML = `<div class="nexus-fb-lookup-status" style="padding:10px 12px;font-size:12px;color:#dc2626;">Erro ao consultar ${entidadeAlvo}.</div>`;
        }
        return;
      }

      if (!dropdown) return;
      resultadosAtuais = Array.isArray(lista) ? lista : [];
      if (resultadosAtuais.length === 0) {
        dropdown.innerHTML = '<div class="nexus-fb-lookup-status" style="padding:10px 12px;font-size:12px;color:#64748b;">Nenhum registro encontrado.</div>';
        posicionar();
        return;
      }

      dropdown.innerHTML = resultadosAtuais.map((item, idx) => {
        const titulo = item[campoExibicao] || item.nome || item.id;
        const detalhe = item.matricula ? `Mat: ${item.matricula}` : (item.turma || '');
        return `
          <button type="button" class="nexus-fb-lookup-item" data-idx="${idx}" style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:8px 12px;border:none;border-bottom:1px solid #f1f5f9;background:#fff;text-align:left;cursor:pointer;">
            <span class="nexus-fb-lookup-main" style="font-size:13px;font-weight:600;color:#0f172a;">${titulo}</span>
            ${detalhe ? `<small class="nexus-fb-lookup-sub" style="font-size:11px;color:#64748b;">${detalhe}</small>` : ''}
          </button>
        `;
      }).join('');

      posicionar();

      dropdown.querySelectorAll('.nexus-fb-lookup-item').forEach((btn) => {
        btn.addEventListener('mouseenter', () => { btn.style.background = '#eff6ff'; });
        btn.addEventListener('mouseleave', () => { btn.style.background = '#ffffff'; });
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const item = resultadosAtuais[Number(btn.dataset.idx)];
          const texto = item[campoExibicao] || item.nome || '';
          const alvo = obterInputVisivel();
          alvo.value = texto;
          fechar();
          onSelecionar(texto, item);
        });
      });
    };

    input.addEventListener('keydown', async (e) => {
      if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        await pesquisar(input.value.trim());
      } else if (e.key === 'Escape') {
        fechar();
      }
    }, { capture: true });

    input.addEventListener('blur', () => setTimeout(fechar, 150));
    window.addEventListener('resize', fechar);
  }

  function criar(target, opcoes = {}) {
    const container = typeof target === 'string' ? document.querySelector(target) : target;
    if (!container) return null;

    _injetarEstilosSlide();

    const idResolvido = resolverIdInstancia(target, opcoes.id);
    const persistir = opcoes.persistir !== false;
    const storageKey = persistir ? `${STORAGE_PREFIX_FILTERS}${idResolvido}` : null;
    const estadoSalvo = lerStorageFiltros(storageKey);

    const config = {
      id: idResolvido,
      modo: opcoes.modo || 'bloco',
      tamanho: opcoes.tamanho || obterTamanhoSalvo('md'),
      recolhivel: opcoes.recolhivel === true,
      abertoInicial: opcoes.abertoInicial !== false,
      aplicarManual: opcoes.aplicarManual === true,
      persistir,
      campos: Array.isArray(opcoes.campos) ? opcoes.campos : [],
      onChange: typeof opcoes.onChange === 'function' ? opcoes.onChange : null,
      onApply: typeof opcoes.onApply === 'function' ? opcoes.onApply : null,
      onClear: typeof opcoes.onClear === 'function' ? opcoes.onClear : null,
      toolbarVinculada: opcoes.toolbarVinculada || null
    };

    const estado = {};
    const estadoAplicado = {};
    const controles = new Map();
    let toolbarRef = null;

    const wrapper = document.createElement('div');
    wrapper.className = `nexus-filterbar nexus-fb--${config.modo} nexus-tb--${config.tamanho}`;
    wrapper.dataset.filterbarId = config.id;

    const fieldsGroup = document.createElement('div');
    fieldsGroup.className = 'nexus-fb__fields';

    const btnAplicar = document.createElement('button');
    btnAplicar.type = 'button';
    btnAplicar.className = 'nexus-tb__btn nexus-tb__btn--primary nexus-fb__apply';
    btnAplicar.disabled = true;
    btnAplicar.innerHTML = criarSvg('<polyline points="20 6 9 17 4 12"/>', 15) + '<span class="nexus-tb__label">Aplicar filtros</span>';

    const btnLimpar = document.createElement('button');
    btnLimpar.type = 'button';
    btnLimpar.className = 'nexus-tb__btn nexus-tb__btn--ghost nexus-fb__clear';
    btnLimpar.disabled = true;
    btnLimpar.title = 'Limpar filtros';
    btnLimpar.setAttribute('aria-label', 'Limpar filtros');
    btnLimpar.setAttribute('data-tooltip', 'Limpar filtros');
    btnLimpar.innerHTML = criarSvg('<path d="M18 3a2.83 2.83 0 0 1 3 3l-8.5 8.5-3-3L18 3z"/><path d="M9.5 11.5 4 17c-1 1-1.5 2.5-1 4 1.5.5 3 0 4-1l5.5-5.5"/><path d="m7 14 3 3"/>', 16);

    const skeletonGroup = document.createElement('div');
    skeletonGroup.className = 'nexus-fb__skeleton-group';
    skeletonGroup.setAttribute('aria-hidden', 'true');
    const skelUnico = document.createElement('span');
    skelUnico.className = 'nexus-fb__skeleton';
    skelUnico.style.width = '100%';
    skeletonGroup.appendChild(skelUnico);
    wrapper.appendChild(skeletonGroup);

    function sincronizarEstadoAplicado(pularGravacao = false) {
      config.campos.forEach((campo) => { estadoAplicado[campo.id] = estado[campo.id]; });
      if (config.persistir && !pularGravacao) gravarStorageFiltros(storageKey, estado);
    }

    function possuiAlteracaoPendente() {
      return config.campos.some((campo) => {
        const atual = estado[campo.id] ?? (campo.tipo === 'boolean' ? false : '');
        const aplicado = estadoAplicado[campo.id] ?? (campo.tipo === 'boolean' ? false : '');
        return String(atual) !== String(aplicado);
      });
    }

    function estaVisivel() { return !wrapper.classList.contains('is-collapsed'); }

    function contarAtivos() {
      return config.campos.reduce((acc, campo) => {
        const val = estado[campo.id];
        if (campo.tipo === 'boolean') return acc + (val === true ? 1 : 0);
        return acc + (val !== '' && val !== null && val !== undefined ? 1 : 0);
      }, 0);
    }
    function obterElementoToolbar(tb) {
      if (!tb) return null;
      if (tb instanceof HTMLElement) return tb;
      if (tb.el instanceof HTMLElement) return tb.el;
      return typeof tb === 'string' ? document.querySelector(tb) : null;
    }

    function atualizarEstadoVisual() {
      const ativos = contarAtivos();
      const pendente = possuiAlteracaoPendente();

      btnAplicar.disabled = !pendente;
      btnLimpar.disabled = ativos === 0;
      btnLimpar.classList.toggle('has-active', ativos > 0);

      const tbEl = obterElementoToolbar(toolbarRef);
      if (tbEl) {
        const btnFiltro = tbEl.querySelector('[data-action="filtrar"]');
        if (btnFiltro) {
          const aberto = estaVisivel();
          btnFiltro.classList.toggle('is-active', aberto || ativos > 0);
          btnFiltro.setAttribute('aria-expanded', aberto ? 'true' : 'false');
          const btnLabel = btnFiltro.querySelector('.nexus-tb__label');
          if (btnLabel) btnLabel.textContent = 'Filtros';
          let badge = btnFiltro.querySelector('.nexus-tb__badge');
          if (!badge) {
            badge = document.createElement('span');
            badge.className = 'nexus-tb__badge';
            btnFiltro.appendChild(badge);
          }
          badge.textContent = ativos > 0 ? String(ativos) : '';
          badge.hidden = ativos === 0;
          btnFiltro.title = ativos > 0 ? 'Filtros (' + ativos + ' ativo' + (ativos > 1 ? 's' : '') + ')' : 'Filtros';
        }
      }
    }

    function aplicarAgora() {
      sincronizarEstadoAplicado();
      atualizarEstadoVisual();
      if (config.onApply) config.onApply({ ...estado }, instancia);
      else if (config.onChange) config.onChange({ ...estado }, null, instancia);
    }

    function registrarAlteracaoCampo(campoId = null) {
      if (config.aplicarManual) {
        if (config.persistir) gravarStorageFiltros(storageKey, estado);
        atualizarEstadoVisual();
        return;
      }
      sincronizarEstadoAplicado();
      atualizarEstadoVisual();
      if (config.onChange) config.onChange({ ...estado }, campoId, instancia);
    }

    config.campos.forEach((campo) => {
      const fieldWrap = document.createElement('div');
      fieldWrap.className = 'nexus-fb__item nexus-fb__item--' + (campo.tipo || 'select');
      fieldWrap.dataset.fieldId = campo.id;
      const possuiSalvo = estadoSalvo && Object.prototype.hasOwnProperty.call(estadoSalvo, campo.id);

      if (campo.tipo === 'select' || !campo.tipo) {
        estado[campo.id] = possuiSalvo ? (estadoSalvo[campo.id] ?? '') : (campo.valorInicial ?? '');
        const select = document.createElement('select');
        select.className = 'nexus-fb__select';
        select.ariaLabel = campo.label || campo.id;

        const preencherOpcoes = (listaOpcoes) => {
          const placeholder = campo.placeholder || 'Todos (' + (campo.label || campo.id) + ')';
          const optsHtml = ['<option value="">' + placeholder + '</option>'];
          (listaOpcoes || []).forEach((opt) => {
            const obj = typeof opt === 'object' ? opt : { label: String(opt), valor: String(opt) };
            optsHtml.push('<option value="' + obj.valor + '">' + obj.label + '</option>');
          });
          select.innerHTML = optsHtml.join('');
          select.value = estado[campo.id];
          select.classList.toggle('is-filtered', select.value !== '');
        };

        preencherOpcoes(campo.opcoes);
        select.addEventListener('change', () => {
          estado[campo.id] = select.value;
          select.classList.toggle('is-filtered', select.value !== '');
          registrarAlteracaoCampo(campo.id);
        });
        fieldWrap.appendChild(select);
        controles.set(campo.id, { el: select, tipo: 'select', preencherOpcoes });
      } else if (campo.tipo === 'boolean') {
        estado[campo.id] = possuiSalvo ? Boolean(estadoSalvo[campo.id]) : Boolean(campo.valorInicial);
        const labelSwitch = document.createElement('label');
        labelSwitch.className = 'nexus-fb__switch';
        labelSwitch.innerHTML = '<input type="checkbox" class="nexus-fb__checkbox" ' + (estado[campo.id] ? 'checked' : '') + '><span class="nexus-fb__slider"></span><span class="nexus-fb__switch-text">' + (campo.label || campo.id) + '</span>';
        const checkbox = labelSwitch.querySelector('input');
        labelSwitch.classList.toggle('is-filtered', checkbox.checked);
        checkbox.addEventListener('change', () => {
          estado[campo.id] = checkbox.checked;
          labelSwitch.classList.toggle('is-filtered', checkbox.checked);
          registrarAlteracaoCampo(campo.id);
        });
        fieldWrap.appendChild(labelSwitch);
        controles.set(campo.id, { el: checkbox, wrap: labelSwitch, tipo: 'boolean' });
      } else if (campo.tipo === 'lookup' || campo.lookupEntidade) {
        estado[campo.id] = possuiSalvo ? (estadoSalvo[campo.id] ?? '') : (campo.valorInicial ?? '');
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'nexus-fb__input nexus-fb__input--lookup';
        input.placeholder = campo.placeholder || `${campo.label || campo.id} (Enter)...`;
        input.ariaLabel = campo.label || campo.id;
        input.autocomplete = 'off';
        input.value = estado[campo.id];
        input.classList.toggle('is-filtered', estado[campo.id] !== '');

        _vincularLookupAutocomplete(input, campo, (valorSelecionado) => {
          estado[campo.id] = valorSelecionado;
          input.classList.toggle('is-filtered', valorSelecionado !== '');
          registrarAlteracaoCampo(campo.id);
        });

        input.addEventListener('input', () => {
          if (input.value.trim() === '' && estado[campo.id] !== '') {
            estado[campo.id] = '';
            input.classList.remove('is-filtered');
            registrarAlteracaoCampo(campo.id);
          }
        });

        fieldWrap.appendChild(input);
        controles.set(campo.id, { el: input, tipo: 'lookup' });
      } else if (campo.tipo === 'date' || campo.tipo === 'text') {
        estado[campo.id] = possuiSalvo ? (estadoSalvo[campo.id] ?? '') : (campo.valorInicial ?? '');
        const input = document.createElement('input');
        input.type = campo.tipo;
        input.className = 'nexus-fb__input';
        input.placeholder = campo.placeholder || campo.label || '';
        input.ariaLabel = campo.label || campo.id;
        input.value = estado[campo.id];
        input.classList.toggle('is-filtered', estado[campo.id] !== '');

        const sincronizarInput = () => {
          estado[campo.id] = input.value.trim();
          input.classList.toggle('is-filtered', estado[campo.id] !== '');
        };
        input.addEventListener(campo.tipo === 'date' ? 'change' : 'input', () => {
          sincronizarInput();
          if (campo.tipo === 'date' || !config.aplicarManual) registrarAlteracaoCampo(campo.id);
          else { if (config.persistir) gravarStorageFiltros(storageKey, estado); atualizarEstadoVisual(); }
        });
        fieldWrap.appendChild(input);
        controles.set(campo.id, { el: input, tipo: campo.tipo });
      }

      fieldsGroup.appendChild(fieldWrap);
    });
    if (config.recolhivel && !config.abertoInicial && contarAtivos() === 0) {
      wrapper.classList.add('is-collapsed');
    }

    sincronizarEstadoAplicado();

    const actionsRightGroup = document.createElement('div');
    actionsRightGroup.className = 'nexus-fb__actions-right';

    if (config.aplicarManual) {
      btnAplicar.addEventListener('click', () => { if (!btnAplicar.disabled) aplicarAgora(); });
      actionsRightGroup.appendChild(btnAplicar);
    }

    btnLimpar.addEventListener('click', () => instancia.limpar(true));
    actionsRightGroup.appendChild(btnLimpar);

    wrapper.appendChild(fieldsGroup);
    wrapper.appendChild(actionsRightGroup);

    container.innerHTML = '';
    container.appendChild(wrapper);
    const atualizarSetas = _vincularNavegacaoHorizontal(wrapper);

    const instancia = {
      id: config.id,
      el: wrapper,
      estaVisivel,
      contarAtivos,
      aplicar: aplicarAgora,
      setCarregando(ativo) { wrapper.classList.toggle('is-loading', Boolean(ativo)); atualizarSetas?.(); },
      vincularToolbar(tb) { toolbarRef = tb; atualizarEstadoVisual(); return instancia; },
      obterValores() { return { ...estado }; },
      sincronizarOrdem(ordemColunas = []) {
        if (!Array.isArray(ordemColunas) || ordemColunas.length === 0) return;
        const itensMap = new Map();
        Array.from(fieldsGroup.querySelectorAll('.nexus-fb__item[data-field-id]')).forEach((el) => {
          itensMap.set(el.dataset.fieldId, el);
        });

        ordemColunas.forEach((colId) => {
          const itemEl = itensMap.get(colId);
          if (itemEl) {
            fieldsGroup.appendChild(itemEl);
            itensMap.delete(colId);
          }
        });

        itensMap.forEach((itemEl) => fieldsGroup.appendChild(itemEl));
        atualizarSetas?.();
      },
      definirValor(campoId, valor, dispararEvento = false) {
        const ctrl = controles.get(campoId);
        if (!ctrl) return;
        if (ctrl.tipo === 'boolean') {
          estado[campoId] = Boolean(valor);
          ctrl.el.checked = estado[campoId];
          ctrl.wrap.classList.toggle('is-filtered', estado[campoId]);
        } else {
          estado[campoId] = valor ?? '';
          ctrl.el.value = estado[campoId];
          ctrl.el.classList.toggle('is-filtered', estado[campoId] !== '');
        }
        if (dispararEvento) { if (config.aplicarManual) aplicarAgora(); else registrarAlteracaoCampo(campoId); }
        else { sincronizarEstadoAplicado(); atualizarEstadoVisual(); }
      },
      atualizarOpcoes(campoId, novasOpcoes) {
        const ctrl = controles.get(campoId);
        if (!ctrl) return;
        if (ctrl.tipo === 'select') {
          ctrl.preencherOpcoes(novasOpcoes);
          atualizarEstadoVisual();
          atualizarSetas?.();
        } else if (ctrl.tipo === 'text' && Array.isArray(novasOpcoes) && novasOpcoes.length > 0) {
          const fieldWrap = ctrl.el.closest('.nexus-fb__item');
          const campoMeta = config.campos.find((c) => c.id === campoId) || { id: campoId };
          if (fieldWrap) {
            fieldWrap.className = 'nexus-fb__item nexus-fb__item--select';
            const select = document.createElement('select');
            select.className = 'nexus-fb__select';
            select.ariaLabel = campoMeta.label || campoId;
            const preencherOpcoes = (listaOps) => {
              const placeholder = campoMeta.placeholder || 'Todos (' + (campoMeta.label || campoId) + ')';
              const optsHtml = ['<option value="">' + placeholder + '</option>'];
              (listaOps || []).forEach((opt) => {
                const obj = typeof opt === 'object' ? opt : { label: String(opt), valor: String(opt) };
                optsHtml.push('<option value="' + obj.valor + '">' + obj.label + '</option>');
              });
              select.innerHTML = optsHtml.join('');
              select.value = estado[campoId] || '';
              select.classList.toggle('is-filtered', select.value !== '');
            };
            preencherOpcoes(novasOpcoes);
            select.addEventListener('change', () => {
              estado[campoId] = select.value;
              select.classList.toggle('is-filtered', select.value !== '');
              registrarAlteracaoCampo(campoId);
            });
            fieldWrap.innerHTML = '';
            fieldWrap.appendChild(select);
            controles.set(campoId, { el: select, tipo: 'select', preencherOpcoes });
            atualizarEstadoVisual();
            atualizarSetas?.();
          }
        }
      },


      limpar(dispararEvento = true) {
        config.campos.forEach((campo) => {
          const ctrl = controles.get(campo.id);
          if (!ctrl) return;
          if (ctrl.tipo === 'boolean') { estado[campo.id] = false; ctrl.el.checked = false; ctrl.wrap.classList.remove('is-filtered'); }
          else { estado[campo.id] = ''; ctrl.el.value = ''; ctrl.el.classList.remove('is-filtered'); }
        });
        if (storageKey) localStorage.removeItem(storageKey);
        config.campos.forEach((campo) => { estadoAplicado[campo.id] = estado[campo.id]; });
        atualizarEstadoVisual();
        if (dispararEvento) {
          if (config.onClear) config.onClear({ ...estado }, instancia);
          else if (config.onApply) config.onApply({ ...estado }, instancia);
          else if (config.onChange) config.onChange({ ...estado }, null, instancia);
        }
      },
      alternarVisibilidade(forcarEstado) {
        const deveAbrir = typeof forcarEstado === 'boolean' ? forcarEstado : wrapper.classList.contains('is-collapsed');
        wrapper.classList.toggle('is-collapsed', !deveAbrir);
        atualizarEstadoVisual();
        if (deveAbrir) {
          setTimeout(() => {
            atualizarSetas?.();
            wrapper.querySelector('select, input:not([type="checkbox"])')?.focus();
          }, 120);
        }
        return estaVisivel();
      },
      setTamanho(novoTamanho) {
        if (!['xs', 'sm', 'md', 'lg'].includes(novoTamanho)) return;
        wrapper.classList.remove('nexus-tb--xs', 'nexus-tb--sm', 'nexus-tb--md', 'nexus-tb--lg');
        wrapper.classList.add('nexus-tb--' + novoTamanho);
      },
      destruir() {
        toolbarRef = null;
        wrapper._roSetas?.disconnect();
        wrapper.remove();
        instancias.delete(config.id);
      }
    };

    if (config.toolbarVinculada) instancia.vincularToolbar(config.toolbarVinculada);
    else atualizarEstadoVisual();

    instancias.set(config.id, instancia);
    return instancia;
  }

  function _vincularNavegacaoHorizontal(rootEl) {
    const fieldsEl = rootEl?.querySelector('.nexus-fb__fields');
    const actionsEl = rootEl?.querySelector('.nexus-fb__actions-right');
    if (!fieldsEl || fieldsEl.dataset.navBound) return null;
    fieldsEl.dataset.navBound = '1';

    const shell = document.createElement('div');
    shell.className = 'nexus-fb__scroll-shell';
    fieldsEl.parentNode.insertBefore(shell, fieldsEl);

    const btnPrev = document.createElement('button');
    btnPrev.type = 'button';
    btnPrev.className = 'nexus-fb__nav-btn is-hidden';
    btnPrev.innerHTML = criarSvg('<polyline points="15 18 9 12 15 6"/>', 15);
    btnPrev.title = 'Rolar filtros para a esquerda';

    const btnNext = document.createElement('button');
    btnNext.type = 'button';
    btnNext.className = 'nexus-fb__nav-btn is-hidden';
    btnNext.innerHTML = criarSvg('<polyline points="9 18 15 12 9 6"/>', 15);
    btnNext.title = 'Rolar filtros para a direita';

    shell.appendChild(btnPrev);
    shell.appendChild(fieldsEl);
    shell.appendChild(btnNext);
    if (actionsEl) shell.appendChild(actionsEl);

    let rafAtualizar = 0;
    let ultimoEstadoSetas = '';

    const executarAtualizacaoSetas = () => {
      rafAtualizar = 0;
      if (!fieldsEl.isConnected) return;

      const sWidth = fieldsEl.scrollWidth;
      const cWidth = fieldsEl.clientWidth;
      const sLeft = fieldsEl.scrollLeft;

      const estavaComOverflow = ultimoEstadoSetas.startsWith('1:');
      const margemOverflow = estavaComOverflow ? 2 : 26;
      const temOverflow = sWidth > cWidth + margemOverflow;

      const podeVoltar = temOverflow && sLeft > 4;
      const podeAvancar = temOverflow && sLeft + cWidth < sWidth - 4;

      const assinatura = `${temOverflow ? 1 : 0}:${podeVoltar ? 1 : 0}:${podeAvancar ? 1 : 0}`;
      if (assinatura === ultimoEstadoSetas) return;
      ultimoEstadoSetas = assinatura;

      btnPrev.classList.toggle('is-hidden', !podeVoltar);
      btnNext.classList.toggle('is-hidden', !podeAvancar);
      fieldsEl.classList.toggle('fade-left', podeVoltar);
      fieldsEl.classList.toggle('fade-right', podeAvancar);
    };

    const atualizarSetas = () => {
      if (rafAtualizar) return;
      rafAtualizar = window.requestAnimationFrame(executarAtualizacaoSetas);
    };

    btnPrev.onclick = () => fieldsEl.scrollBy({ left: -240, behavior: 'smooth' });
    btnNext.onclick = () => fieldsEl.scrollBy({ left: 240, behavior: 'smooth' });

    let isDown = false;
    let isDragging = false;
    let startX = 0;
    let startScrollLeft = 0;
    let alvoSelect = null;

    fieldsEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;

      const selectClicado = e.target.closest('select');
      if (selectClicado) {
        e.preventDefault();
        alvoSelect = selectClicado;
      } else {
        alvoSelect = null;
      }

      isDown = true;
      isDragging = false;
      startX = e.pageX;
      startScrollLeft = fieldsEl.scrollLeft;
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      const dx = e.pageX - startX;

      if (!isDragging && Math.abs(dx) > 6) {
        isDragging = true;
        alvoSelect = null;
        fieldsEl.classList.add('is-dragging');
      }

      if (isDragging) {
        e.preventDefault();
        fieldsEl.scrollLeft = startScrollLeft - dx;
      }
    });

    window.addEventListener('mouseup', () => {
      if (!isDown) return;
      isDown = false;

      if (isDragging) {
        fieldsEl.classList.remove('is-dragging');
        const bloquearClique = (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        fieldsEl.addEventListener('click', bloquearClique, { capture: true, once: true });
        setTimeout(() => fieldsEl.removeEventListener('click', bloquearClique, { capture: true }), 50);
        isDragging = false;
      } else if (alvoSelect) {
        const sel = alvoSelect;
        alvoSelect = null;
        sel.focus();
        if (typeof sel.showPicker === 'function') {
          try { sel.showPicker(); } catch {}
        }
      }
    });

    fieldsEl.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); fieldsEl.scrollLeft += e.deltaY; }
    }, { passive: false });

    fieldsEl.addEventListener('scroll', atualizarSetas, { passive: true });

    const ro = new ResizeObserver(atualizarSetas);
    ro.observe(shell);
    rootEl._roSetas = ro;

    setTimeout(atualizarSetas, 80);
    return atualizarSetas;
  }

  return { criar, obter: (id) => instancias.get(id), _vincularNavegacaoHorizontal };
})();
