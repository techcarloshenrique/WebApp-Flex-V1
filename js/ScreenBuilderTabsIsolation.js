/**
 * Nexus ERP - ScreenBuilderTabsIsolation.js (Patch v5.4)
 * Isola os painéis split (split-vertical e split-horizontal) do registro mestre
 * dentro da respectiva aba (.nexus-tab-panel) em _montarArvoreTela / _montarComTabsMaster.
 * Carregue este arquivo no index.html imediatamente após ScreenBuilderEngine.js.
 */
(function (window) {
  'use strict';

  const engine = window.ScreenBuilderEngine;
  if (!engine) return;

  engine._montarArvoreTela = async function (containerAlvo, schema, chavePaiValor, ehRaiz = true) {
    const ordemAcoplamento = { 'split-vertical': 1, 'split-horizontal': 2, 'tabs': 3, 'drawer': 4 };
    const filhasOrdenadas = [...schema.filhas].sort(
      (a, b) => (ordemAcoplamento[a.acoplamento] || 99) - (ordemAcoplamento[b.acoplamento] || 99)
    );

    const filhasSplitV = filhasOrdenadas.filter((f) => f.acoplamento === 'split-vertical');
    const filhasSplitH = filhasOrdenadas.filter((f) => f.acoplamento === 'split-horizontal');
    const filhasTabs = filhasOrdenadas.filter((f) => f.acoplamento === 'tabs');
    const filhasDrawer = filhasOrdenadas.filter((f) => f.acoplamento === 'drawer');

    const layoutsSalvos = this.obterLayoutsSalvos();
    const montarGrupoSplit = async (paiEl, direcao, listaFilhas) => {
      const splitKey = `${schema.id}:${direcao}`;
      const medidasSalvas = Array.isArray(layoutsSalvos[splitKey]) ? layoutsSalvos[splitKey] : null;
      const prop = direcao === 'horizontal' ? 'width' : 'height';

      const wrap = document.createElement('div');
      wrap.className = `nexus-tree-split is-${direcao}`;
      wrap.dataset.splitKey = splitKey;
      paiEl.appendChild(wrap);

      const total = listaFilhas.length + 1;
      const pctPadrao = `${(100 / total).toFixed(2)}%`;

      const aplicarFlexInicial = (pane, idx, flexPadrao) => {
        if (medidasSalvas && medidasSalvas.length === total) {
          const isLast = idx === total - 1;
          pane.style.flex = isLast ? '1 1 0px' : `0 0 ${medidasSalvas[idx]}px`;
          pane.style[prop] = isLast ? 'auto' : `${medidasSalvas[idx]}px`;
        } else {
          pane.style.flex = flexPadrao;
        }
      };

      const paneMestre = document.createElement('div');
      paneMestre.className = 'nexus-tree-pane';
      const flexMestre = total === 2 && listaFilhas[0].proporcao
        ? `0 0 ${listaFilhas[0].proporcao}`
        : `1 1 ${pctPadrao}`;
      aplicarFlexInicial(paneMestre, 0, flexMestre);
      wrap.appendChild(paneMestre);
      let paneAnterior = paneMestre;

      for (let i = 0; i < listaFilhas.length; i++) {
        const paneFilha = document.createElement('div');
        paneFilha.className = 'nexus-tree-pane';
        aplicarFlexInicial(paneFilha, i + 1, `1 1 ${pctPadrao}`);

        this._inserirSplitter(wrap, direcao, paneAnterior, paneFilha);
        wrap.appendChild(paneFilha);

        await this._montarArvoreTela(paneFilha, listaFilhas[i], null, false);
        paneAnterior = paneFilha;
      }
      return paneMestre;
    };

    const montarConteudoMestre = async (alvoMestre) => {
      let slotMestre = alvoMestre;
      if (filhasSplitV.length > 0) {
        slotMestre = await montarGrupoSplit(slotMestre, 'vertical', filhasSplitV);
      }
      if (filhasSplitH.length > 0) {
        slotMestre = await montarGrupoSplit(slotMestre, 'horizontal', filhasSplitH);
      }

      const blocoPrincipal = document.createElement('div');
      blocoPrincipal.className = 'nexus-node-block';
      slotMestre.appendChild(blocoPrincipal);

      const instancia = this._criarInstanciaNo(blocoPrincipal, schema, chavePaiValor);
      this.instancias[schema.id] = instancia;
      await instancia.renderizar();
      window.ContextMenuBridge?.vincularNaTela(instancia, blocoPrincipal);
    };

    if (filhasTabs.length > 0) {
      await this._montarComTabsMaster(containerAlvo, schema, chavePaiValor, filhasTabs, montarConteudoMestre);
    } else {
      await montarConteudoMestre(containerAlvo);
    }

    if (filhasDrawer.length > 0) {
      await this._montarGrupoDrawer(containerAlvo, schema.id, filhasDrawer);
    }

    if (ehRaiz && this.instancias[schema.id]) {
      await this.instancias[schema.id].carregarDados(chavePaiValor, true, false);
    }
  };

  engine._montarComTabsMaster = async function (containerPai, schemaMestre, chavePaiValor, filhasTabs, montarConteudoMestre = null) {
    const abas = [schemaMestre, ...filhasTabs];
    const tabsWrap = document.createElement('div');
    tabsWrap.className = 'nexus-nested-tabs is-fullscreen-tabs';
    tabsWrap.innerHTML = `
      <div class="nexus-slaves-tabs">
        ${abas.map((aba, i) => `
          <button type="button" class="nexus-tab-btn ${i === 0 ? 'is-active' : ''}" data-target="${aba.id}">
            ${aba.titulo}
          </button>
        `).join('')}
      </div>
      <div class="nexus-nested-tabs-body"></div>
    `;
    containerPai.appendChild(tabsWrap);

    const body = tabsWrap.querySelector('.nexus-nested-tabs-body');
    const panelMestre = document.createElement('div');
    panelMestre.className = 'nexus-tab-panel is-active';
    panelMestre.dataset.panelId = schemaMestre.id;
    body.appendChild(panelMestre);

    if (typeof montarConteudoMestre === 'function') {
      await montarConteudoMestre(panelMestre);
    } else {
      const blocoPrincipal = document.createElement('div');
      blocoPrincipal.className = 'nexus-node-block';
      panelMestre.appendChild(blocoPrincipal);

      const instancia = this._criarInstanciaNo(blocoPrincipal, schemaMestre, chavePaiValor);
      this.instancias[schemaMestre.id] = instancia;
      await instancia.renderizar();
      window.ContextMenuBridge?.vincularNaTela(instancia, blocoPrincipal);
    }

    for (const filha of filhasTabs) {
      const panelFilha = document.createElement('div');
      panelFilha.className = 'nexus-tab-panel';
      panelFilha.dataset.panelId = filha.id;
      body.appendChild(panelFilha);
      await this._montarArvoreTela(panelFilha, filha, null, false);
    }

    tabsWrap.querySelectorAll('.nexus-tab-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const alvo = btn.dataset.target;
        tabsWrap.querySelectorAll('.nexus-tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        tabsWrap.querySelectorAll('.nexus-tab-panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panelId === alvo));

        const panelAtivo = body.querySelector(`.nexus-tab-panel[data-panel-id="${alvo}"]`);
        if (!panelAtivo) return;

        const telasNoPainel = Array.from(panelAtivo.querySelectorAll('[data-screen-id]'))
          .map((el) => this.instancias[el.dataset.screenId])
          .filter(Boolean);

        for (const inst of telasNoPainel) {
          if (inst.state.pendenteCarga && !inst.state.carregando) {
            await inst.carregarDados(inst.state.chavePai, true, true);
          }
        }
      });
    });
  };
})(window);
