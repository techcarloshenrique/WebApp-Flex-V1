/**
 * Nexus ERP - ScreenBuilderEngine.js (v5.4)
 * Motor de renderização declarativa com importação modular XML, Lazy Loading real em abas,
 * isolamento de splits por aba e modo="template"
 * Padrão: JavaScript Vanilla (IIFE)
 */
(function (window) {
  'use strict';

  const _templateCache = new Map();

  function _escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _getNestedValue(obj, path) {
    if (!obj || !path) return '';
    return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : ''), obj);
  }

  function _setNestedValue(obj, path, value) {
    if (!obj || !path) return;
    const parts = path.split('.');
    let current = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!current[parts[i]] || typeof current[parts[i]] !== 'object') {
        current[parts[i]] = {};
      }
      current = current[parts[i]];
    }
    current[parts[parts.length - 1]] = value;
  }

  // Dispara o skeleton imediatamente na linha ativa do(s) mestre(s) antes mesmo do banco responder
  document.addEventListener('nexus:grid-row-updating', (e) => {
    const { origem } = e.detail || {};
    if (!origem) return;

    const alvos = window.DataCatalog?.obterAlvosRefresh?.(origem) || [];
    alvos.forEach((recurso) => {
      const instAlvo = window.ScreenBuilderEngine?.instancias?.[recurso];
      instAlvo?.marcarLinhaAtualizando?.(true);
    });
  });

  document.addEventListener('nexus:grid-refresh', async (e) => {
    const { recurso, origem, manterSelecao } = e.detail || {};
    if (!recurso) return;

    const instanciaAlvo = window.ScreenBuilderEngine?.instancias?.[recurso];
    if (!instanciaAlvo) return;

    // Quando o refresh vem de uma tela filha (origem), atualiza APENAS a linha ativa do mestre
    if (origem && manterSelecao && typeof instanciaAlvo.atualizarRegistroUnico === 'function') {
      const idAtivo = instanciaAlvo.state.registroAtivo?.[instanciaAlvo.schema.chavePrimaria];
      if (idAtivo !== null && idAtivo !== undefined && idAtivo !== '') {
        await instanciaAlvo.atualizarRegistroUnico(idAtivo);
        return;
      }
    }

    if (manterSelecao && typeof instanciaAlvo.recarregarPreservandoSelecao === 'function') {
      await instanciaAlvo.recarregarPreservandoSelecao(origem, Boolean(origem));
    } else if (typeof instanciaAlvo.carregarDados === 'function') {
      await instanciaAlvo.carregarDados(instanciaAlvo.state.chavePai, false, true);
    }
  });

  const ScreenBuilderEngine = {
    version: '5.4.0',
    instancias: {},
    menuConfig: null,
    catalogoDoc: null,
    catalogoRawText: '',
    telasMap: {},
    opcoesGlobais: {},
    STORAGE_LAYOUT_KEY: 'nexus_layout_splits_v1',

    limparCacheTemplates() {
      _templateCache.clear();
    },

    obterLayoutsSalvos() {
      try {
        const bruto = localStorage.getItem(this.STORAGE_LAYOUT_KEY);
        const parsed = bruto ? JSON.parse(bruto) : {};
        return (parsed && typeof parsed === 'object') ? parsed : {};
      } catch {
        return {};
      }
    },

    salvarLayoutAtual() {
      const mapa = this.obterLayoutsSalvos();
      document.querySelectorAll('.nexus-tree-split[data-split-key]').forEach((wrap) => {
        const key = wrap.dataset.splitKey;
        const isHoriz = wrap.classList.contains('is-horizontal');
        const prop = isHoriz ? 'width' : 'height';
        const paineis = Array.from(wrap.children).filter((el) => el.classList.contains('nexus-tree-pane'));
        if (paineis.length < 2) return;

        const medidas = paineis.map((p) => Math.round(p.getBoundingClientRect()[prop]));
        if (medidas.every((m) => m > 0)) {
          mapa[key] = medidas;
        }
      });

      localStorage.setItem(this.STORAGE_LAYOUT_KEY, JSON.stringify(mapa));
      return mapa;
    },

    async resetarLayout() {
      localStorage.removeItem(this.STORAGE_LAYOUT_KEY);
      await this.navegarParaRotaAtual();
    },

    _normalizarMenuConfig(menuObj) {
      if (!menuObj || typeof menuObj !== 'object') return null;
      const layoutAttr = String(menuObj.layout || 'sidebar').toLowerCase();
      const estrutura = {
        sistema: menuObj.sistema || 'Nexus ERP',
        versao: menuObj.versao || '5.4',
        telaPadrao: menuObj.telaPadrao || '',
        layout: (layoutAttr === 'horizontal' || layoutAttr === 'topbar') ? 'topbar' : 'sidebar',
        origemDados: menuObj.origemDados || 'externo',
        modulos: Array.isArray(menuObj.modulos) ? menuObj.modulos : [],
        itensMap: menuObj.itensMap ? { ...menuObj.itensMap } : {}
      };
      const indexarRecursivo = (lista) => {
        (lista || []).forEach((item) => {
          if (!item || item.tipo === 'separador') return;
          const subitens = Array.isArray(item.subitens) ? item.subitens : [];
          if (!item.rota && item.id && subitens.length === 0) {
            item.rota = `#${item.id}`;
          }
          if (item.id && subitens.length === 0) {
            estrutura.itensMap[item.id] = item;
            if (item.rota) estrutura.itensMap[item.rota] = item;
          }
          if (subitens.length > 0) indexarRecursivo(subitens);
        });
      };

      estrutura.modulos.forEach((mod) => indexarRecursivo(mod.itens));
      return estrutura;
    },

    registrarMenu(menuObj) {
      const normalizado = this._normalizarMenuConfig(menuObj);
      if (normalizado) {
        this.menuConfig = normalizado;
      }
      return this.menuConfig;
    },

    async iniciarAplicacao(opcoes = {}) {
      this.opcoesGlobais = opcoes;
      const menuUrl = opcoes.menuUrl || 'Menu.xml';
      const catalogoUrl = opcoes.catalogoUrl || 'Catalogo.xml';

      const respCat = await fetch(catalogoUrl, { cache: 'no-cache' });
      if (!respCat.ok) throw new Error(`[ScreenBuilderEngine] Falha ao carregar ${catalogoUrl}`);
      const xmlCat = await respCat.text();

      this.catalogoRawText = xmlCat;
      this.catalogoDoc = this._parseDocXML(xmlCat, catalogoUrl);
      if (opcoes.menuDados && Array.isArray(opcoes.menuDados.modulos)) {
        this.registrarMenu(opcoes.menuDados);
      } else {
        const respMenu = await fetch(menuUrl, { cache: 'no-cache' });
        if (!respMenu.ok) throw new Error(`[ScreenBuilderEngine] Falha ao carregar ${menuUrl}`);
        const xmlMenu = await respMenu.text();
        this.menuConfig = this._parseMenuXML(xmlMenu);
      }

      await this._resolverImportacoesXML(this.catalogoDoc, catalogoUrl);

      if (window.DataCatalog && typeof window.DataCatalog.carregarDoXML === 'function') {
        window.DataCatalog.carregarDoXML(this.catalogoDoc);
      }

      this._indexarCatalogo();

      window.ContextMenuBridge?.vincularGlobal(this.catalogoDoc);

      if (typeof opcoes.onMenuCarregado === 'function') {
        await opcoes.onMenuCarregado(this.menuConfig);
      }

      window.addEventListener('hashchange', () => this.navegarParaRotaAtual());
      await this.navegarParaRotaAtual();
    },

    _parseDocXML(xmlString, origem) {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlString, 'application/xml');
      const erro = doc.querySelector('parsererror');
      if (erro) {
        const msgLimpa = erro.textContent.replace(/Below is a rendering of the page up to the first error\./i, '').trim();
        window.XmlErrorOverlay?.exibir({
          arquivo: origem,
          tipo: 'Erro de Sintaxe XML',
          mensagem: msgLimpa,
          xmlBruto: xmlString
        });
        throw new Error(`Erro de sintaxe XML (${origem}): ${msgLimpa}`);
      }
      return doc;
    },

    async _resolverImportacoesXML(docPrincipal, urlOrigem = 'Catalogo.xml', visitados = new Set()) {
      visitados.add(urlOrigem);
      const rootPrincipal = docPrincipal.documentElement;
      let entidadesContainer = rootPrincipal.querySelector(':scope > Entidades');

      if (!entidadesContainer) {
        entidadesContainer = docPrincipal.createElement('Entidades');
        rootPrincipal.appendChild(entidadesContainer);
      }

      const tagsImportar = Array.from(rootPrincipal.querySelectorAll(':scope > Importar'));

      for (const impEl of tagsImportar) {
        const src = (impEl.getAttribute('src') || '').trim();
        if (!src || visitados.has(src)) {
          impEl.remove();
          continue;
        }

        const resp = await fetch(src, { cache: 'no-cache' });
        if (!resp.ok) {
          window.XmlErrorOverlay?.exibir({
            arquivo: urlOrigem,
            tipo: 'Erro de Importação Modular',
            mensagem: `Não foi possível carregar o módulo "${src}" (HTTP ${resp.status}).`,
            xmlBruto: this.catalogoRawText || ''
          });
          throw new Error(`[ScreenBuilderEngine] Falha ao importar módulo XML "${src}" (HTTP ${resp.status}).`);
        }

        const xmlModulo = await resp.text();
        const docModulo = this._parseDocXML(xmlModulo, src);
        await this._resolverImportacoesXML(docModulo, src, visitados);

        const rootMod = docModulo.documentElement;
        rootMod.querySelectorAll(':scope > Entidades > Entidade').forEach((entNode) => {
          entidadesContainer.appendChild(docPrincipal.importNode(entNode, true));
        });
        rootMod.querySelectorAll(':scope > Tela, :scope > Telas > Tela').forEach((telaNode) => {
          rootPrincipal.insertBefore(docPrincipal.importNode(telaNode, true), impEl);
        });

        impEl.remove();
      }
      return docPrincipal;
    },

    _indexarCatalogo() {
      this.telasMap = {};

      const mapearTipo = (meta) => {
        if (meta.relacao || typeof meta.calcular === 'function' || meta.virtual) return 'text';
        if (meta.tipo === 'imagem') return 'imagem';
        if (meta.tipo === 'json') return 'json';
        if (meta.tipo === 'textarea') return 'textarea';
        if (meta.tipo === 'lookup' || meta.lookupEntidade) return 'lookup';
        if (Array.isArray(meta.opcoes) && meta.opcoes.length > 0) return 'select';
        if (meta.tipo === 'number') return 'number';
        if (meta.tipo === 'date') return 'date';
        if (meta.tipo === 'time') return 'time';
        if (meta.tipo === 'email') return 'email';
        if (meta.tipo === 'phone') return 'tel';
        if (meta.tipo === 'boolean') return 'select';

        return 'text';
      };

      const resolverCampos = (tEl, entidadeId, modo) => {
        const entMeta = window.DataCatalog?.obterEntidade(entidadeId);
        const colsCatalog = entMeta?.colunas || {};
        const telaSomenteLeitura = tEl.getAttribute('somenteLeitura') === 'true' || Boolean(entMeta?.somenteLeitura);
        const listaIdsAttr = (tEl.getAttribute('campos') || '').split(',').map((s) => s.trim()).filter(Boolean);

        if (listaIdsAttr.length > 0 && window.DataCatalog && entidadeId) {
          const todasCols = window.DataCatalog.obterColunas(entidadeId);
          return listaIdsAttr.map((colId) => {
            const col = todasCols.find((c) => c.id === colId) || { id: colId, label: colId };
            const colXmlNode = this.catalogoDoc?.querySelector(`Entidade[id="${entidadeId}"] Coluna[id="${col.id}"]`);
            const ehRelacaoEditavel = Boolean(col.relacaoEditavel);
            const ehExterno = Boolean((!ehRelacaoEditavel && col.relacao) || col.calcular || col.virtual);
            return {
              ...col,
              nome: col.id,
              titulo: col.label || col.id,
              arvore: Boolean(col.arvore || colXmlNode?.getAttribute('arvore') === 'true'),
              virtual: ehExterno,
              somenteLeitura: telaSomenteLeitura || Boolean(col.somenteLeitura || (!ehRelacaoEditavel && col.relacao) || col.calcular),
            };
          });
        }

        const camposXml = Array.from(tEl.querySelectorAll(':scope > Campo')).map((c) => {
          const nome = c.getAttribute('nome');
          const metaCol = colsCatalog[nome] || {};
          return {
            ...metaCol,
            id: nome,
            nome,
            label: c.getAttribute('titulo') || metaCol.label || nome,
            titulo: c.getAttribute('titulo') || metaCol.label || nome,
            tipo: c.getAttribute('tipo') || mapearTipo(metaCol),
            obrigatorio: c.getAttribute('obrigatorio') === 'true' || Boolean(metaCol.fixa),
            somenteLeitura: telaSomenteLeitura || c.getAttribute('somenteLeitura') === 'true' || Boolean(metaCol.somenteLeitura),
            largura: c.getAttribute('largura') || metaCol.largura || '',
            relacao: c.getAttribute('relacao') || metaCol.relacao || '',
            mascara: metaCol.mascara || '',
            mascaraCondicional: metaCol.mascaraCondicional || null,
            validacao: metaCol.validacao || '',
            valorPadrao: c.getAttribute('valorPadrao') ?? metaCol.valorPadrao ?? '',
            opcoes: (c.getAttribute('opcoes') || '').split(',').map((o) => o.trim()).filter(Boolean)
          };
        });
        if (camposXml.length > 0 || !window.DataCatalog || !entidadeId) return camposXml;
        return window.DataCatalog.obterColunas(entidadeId)
          .filter((col) => modo === 'formulario' || col.visivel !== false)
          .map((col) => {
            const colXmlNode = this.catalogoDoc?.querySelector(`Entidade[id="${entidadeId}"] Coluna[id="${col.id}"]`);
            const maxVisivelAttr = colXmlNode?.getAttribute('lookupMaxVisivel') || col.lookupMaxVisivel || 0;
            const ehRelacaoEditavel = Boolean(col.relacaoEditavel);

            return {
              ...col,
              nome: col.id,
              campoDestino: col.campoDestino || col.id,
              titulo: col.label,
              tipo: mapearTipo(col),
              arvore: Boolean(col.arvore || colXmlNode?.getAttribute('arvore') === 'true'),
              obrigatorio: Boolean(col.fixa),
              somenteLeitura: telaSomenteLeitura || Boolean(col.somenteLeitura || (!ehRelacaoEditavel && col.relacao) || col.calcular),
              virtual: Boolean(col.calcular || (!ehRelacaoEditavel && col.relacao)),
              calcular: typeof col.calcular === 'function' ? col.calcular : null,
              largura: col.largura || '',
              relacao: col.relacao || '',
              relacaoFiltro: col.relacaoFiltro || null,
              mascara: col.mascara || '',
              mascaraCondicional: col.mascaraCondicional || null,
              validacao: col.validacao || '',
              valorPadrao: col.valorPadrao ?? '',
              lookupMaxVisivel: Number(maxVisivelAttr) || 0,
              opcoes: col.tipo === 'boolean' ? ['Sim', 'Não'] : (col.opcoes || [])
            };
          });
      };

      this.catalogoDoc.querySelectorAll('Catalogo > Tela').forEach((tEl) => {
        const id = tEl.getAttribute('id');
        if (!id) return;
        const entidadeId = tEl.getAttribute('entidade') || id;
        const entMeta = window.DataCatalog?.obterEntidade(entidadeId);
        const modo = (tEl.getAttribute('modo') || 'lista').toLowerCase().trim();
        const comportamento = (tEl.getAttribute('comportamento') || entMeta?.comportamento || 'inline').toLowerCase().trim();
        const templateCardEl = tEl.querySelector(':scope > TemplateCard');
        const templateEl = tEl.querySelector(':scope > Template');
        this.telasMap[id] = {
          id,
          entidadeId,
          selectJoin: entMeta?.selectJoin || '*',
          mestreId: tEl.getAttribute('mestre') || null,
          acoplamento: (tEl.getAttribute('acoplamento') || 'tabs').toLowerCase().trim(),
          proporcao: tEl.getAttribute('proporcao') || '50%',
          titulo: tEl.getAttribute('titulo') || entMeta?.label || id,
          tabela: tEl.getAttribute('tabela') || entMeta?.tabelaSupabase || '',
          chavePrimaria: tEl.getAttribute('chavePrimaria') || entMeta?.chavePrimaria || 'id',
          chaveEstrangeira: tEl.getAttribute('chaveEstrangeira') || entMeta?.chaveEstrangeira || '',
          carregamento: (tEl.getAttribute('carregamento') || 'imediato').toLowerCase().trim(),
          modo,
          colunaArvore: (tEl.getAttribute('colunaArvore') || entMeta?.colunaArvore || '').trim(),
          comportamento,
          somenteLeitura: tEl.getAttribute('somenteLeitura') === 'true',
          toolbar: tEl.getAttribute('toolbar') !== 'false',
          templateUrl: tEl.getAttribute('templateUrl') || '',
          templateInline: templateEl ? templateEl.textContent : '',
          templateCard: templateCardEl ? templateCardEl.textContent.trim() : (entMeta?.templateCard || null),
          renderCard: typeof entMeta?.renderCard === 'function' ? entMeta.renderCard : null,
          filtros: tEl.getAttribute('filtros') === 'true',
          filtrosAberto: tEl.getAttribute('filtrosAberto') === 'true',
          campos: resolverCampos(tEl, entidadeId, modo),
          contextMenu: window.ContextMenuBridge?.lerConfigXML(tEl) || null,
          filhas: [],
          limite: tEl.getAttribute('limite') ? Number(tEl.getAttribute('limite')) : entMeta?.limite,
          filtroContexto: tEl.getAttribute('filtroContexto') || entMeta?.filtroContexto || '',
        };
      });
      Object.values(this.telasMap).forEach((tela) => {
        if (tela.mestreId && this.telasMap[tela.mestreId]) {
          this.telasMap[tela.mestreId].filhas.push(tela);
        }
      });

      if (window.DataCatalog?.ENTIDADES && Object.keys(window.DataCatalog.ENTIDADES).length > 0) {
        for (const tela of Object.values(this.telasMap)) {
          if (!window.DataCatalog.obterEntidade(tela.entidadeId)) {
            window.XmlErrorOverlay?.exibir({
              arquivo: 'Catalogo.xml',
              tipo: 'Erro de Configuração Semântica',
              mensagem: `A <Tela id="${tela.id}"> referencia entidade="${tela.entidadeId}", mas nenhuma <Entidade id="${tela.entidadeId}"> foi encontrada.`,
              xmlBruto: this.catalogoRawText || ''
            });
            break;
          }
        }
      }
    },

    _parseMenuXML(xmlString) {
      const doc = this._parseDocXML(xmlString, 'Menu.xml');
      const root = doc.querySelector('Menu');
      const layoutAttr = (root.getAttribute('layout') || 'sidebar').toLowerCase();
      const estrutura = {
        telaPadrao: root.getAttribute('telaPadrao') || '',
        layout: (layoutAttr === 'horizontal' || layoutAttr === 'topbar') ? 'topbar' : 'sidebar',
        modulos: [],
        itensMap: {}
      };

      const lerFilhos = (paiEl) => Array.from(paiEl.children).map((el) => {
        if (el.tagName === 'Separador') return { tipo: 'separador' };
        if (el.tagName !== 'Item') return null;
        const iconeTag = el.querySelector(':scope > Icone');
        const subitens = lerFilhos(el).filter(Boolean);
        const item = {
          tipo: 'item',
          id: el.getAttribute('id'),
          rota: el.getAttribute('rota') || (el.getAttribute('id') ? `#${el.getAttribute('id')}` : ''),
          titulo: el.getAttribute('titulo') || '',
          subtitulo: el.getAttribute('subtitulo') || '',
          icone: iconeTag ? iconeTag.textContent.trim() : (el.getAttribute('icone') || '').trim(),
          badge: el.getAttribute('badge') || '',
          subitens
        };
        if (item.id && !subitens.length) {
          estrutura.itensMap[item.id] = item;
          estrutura.itensMap[item.rota] = item;
        }
        return item;
      }).filter(Boolean);

      root.querySelectorAll('Modulo').forEach((modEl) => {
        estrutura.modulos.push({
          id: modEl.getAttribute('id'),
          titulo: (modEl.getAttribute('titulo') || '').trim(),
          posicao: (modEl.getAttribute('posicao') || 'top').toLowerCase(),
          itens: lerFilhos(modEl)
        });
      });
      return estrutura;
    },

    async navegarParaRotaAtual() {
      if (!this.menuConfig || !this.catalogoDoc) return;
      const hashAtual = window.location.hash;
      const itemMenu = this.menuConfig.itensMap[hashAtual] || this.menuConfig.itensMap[this.menuConfig.telaPadrao];
      if (!itemMenu) return;

      const schemaRaiz = this.telasMap[itemMenu.id];
      const seletor = this.opcoesGlobais.container || '#app-screen-container';
      const container = document.querySelector(seletor);
      if (!container) return;

      if (!schemaRaiz) {
        container.innerHTML = `<div class="nexus-empty-state">Tela <strong>id="${itemMenu.id}"</strong> não encontrada no <strong>Catalogo.xml</strong>.</div>`;
        return;
      }

      if (typeof this.opcoesGlobais.onAntesDeMontar === 'function') {
        this.opcoesGlobais.onAntesDeMontar(itemMenu);
      }

      this.instancias = {};
      Object.keys(this.telasMap).forEach((telaId) => {
        window.FilterBarManager?.obter(`fb-${telaId}`)?.destruir();
      });

      container.innerHTML = '';
      await this._montarArvoreTela(container, schemaRaiz, null, true);
    },
    async _montarArvoreTela(containerAlvo, schema, chavePaiValor, ehRaiz = true) {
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
    },

    _inserirSplitter(container, direcao, paneAnt, paneSeg) {
      const splitter = document.createElement('div');
      splitter.className = `nexus-splitter is-${direcao}`;
      container.appendChild(splitter);

      splitter.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!paneAnt || !paneSeg) return;

        const isHoriz = direcao === 'horizontal';
        const prop = isHoriz ? 'width' : 'height';
        const minTam = isHoriz ? 180 : 120;
        const todosPaineis = Array.from(container.children).filter((el) => el.classList.contains('nexus-tree-pane'));
        const idxAnt = todosPaineis.indexOf(paneAnt);

        const medidasIni = todosPaineis.map((p) => p.getBoundingClientRect()[prop]);
        todosPaineis.forEach((p, idx) => {
          const isLast = idx === todosPaineis.length - 1;
          p.style.flex = isLast ? '1 1 0px' : `0 0 ${medidasIni[idx]}px`;
          p.style[prop] = isLast ? 'auto' : `${medidasIni[idx]}px`;
        });

        splitter.classList.add('is-dragging');
        document.body.style.cursor = isHoriz ? 'col-resize' : 'row-resize';

        const inicioPos = isHoriz ? e.clientX : e.clientY;
        const tamAntIni = medidasIni[idxAnt];
        const somaAteAqui = medidasIni.slice(0, idxAnt).reduce((a, b) => a + b, 0);
        const totalContainer = medidasIni.reduce((a, b) => a + b, 0);
        const paineisDepois = todosPaineis.length - (idxAnt + 1);
        const maxAnt = totalContainer - somaAteAqui - (paineisDepois * minTam);

        const onPointerMove = (ev) => {
          const delta = (isHoriz ? ev.clientX : ev.clientY) - inicioPos;
          const novoAnt = Math.min(Math.max(minTam, tamAntIni + delta), Math.max(minTam, maxAnt));
          paneAnt.style.flex = `0 0 ${novoAnt}px`;
          paneAnt.style[prop] = `${novoAnt}px`;
        };

        const onPointerUp = () => {
          splitter.classList.remove('is-dragging');
          document.body.style.cursor = '';
          document.removeEventListener('pointermove', onPointerMove);
          document.removeEventListener('pointerup', onPointerUp);
          this.salvarLayoutAtual();
        };

        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', onPointerUp);
      });
    },

    async _montarComTabsMaster(containerPai, schemaMestre, chavePaiValor, filhasTabs, montarConteudoMestre = null) {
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

      // Lazy Loading real: dispara carga das instâncias pendentes somente ao ativar a aba
      // Lazy Loading real: dispara carga das instâncias pendentes somente ao ativar a aba
      tabsWrap.querySelectorAll(':scope > .nexus-slaves-tabs > .nexus-tab-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const alvo = btn.dataset.target;
          tabsWrap.querySelectorAll(':scope > .nexus-slaves-tabs > .nexus-tab-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
          body.querySelectorAll(':scope > .nexus-tab-panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panelId === alvo));

          const panelAtivo = body.querySelector(`:scope > .nexus-tab-panel[data-panel-id="${alvo}"]`);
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

    },

    async _montarGrupoDrawer(containerPai, mestreId, filhasDrawer) {
      if (getComputedStyle(containerPai).position === 'static') {
        containerPai.style.position = 'relative';
      }

      const tituloDrawer = filhasDrawer.length === 1 ? filhasDrawer[0].titulo : 'Detalhes / Vinculados';
      const storageKey = `nexus_drawer_width_${mestreId}`;
      const larguraSalva = Number(localStorage.getItem(storageKey));

      const drawer = document.createElement('div');
      drawer.className = 'nexus-nested-drawer';
      drawer.dataset.drawerFor = mestreId;
      drawer.innerHTML = `
        <div class="nexus-drawer-backdrop" data-close-drawer></div>
        <aside class="nexus-slaves-pane">
          <div class="nexus-drawer-resizer" title="Arraste para redimensionar">
            <span class="nexus-drawer-resizer-handle" aria-hidden="true">‹⋮›</span>
          </div>
          <div class="nexus-drawer-header">
            <div class="nexus-drawer-header-left">
              <div class="nexus-drawer-nav" role="group" aria-label="Navegar entre registros">
                <button type="button" class="nexus-btn-nav-drawer" data-drawer-prev title="Registro Anterior (Alt + ←)" disabled>&lsaquo;</button>
                <span class="nexus-drawer-nav-pos" data-drawer-pos>- / -</span>
                <button type="button" class="nexus-btn-nav-drawer" data-drawer-next title="Próximo Registro (Alt + →)" disabled>&rsaquo;</button>
              </div>
              <div class="nexus-drawer-title-group">
                <strong class="nexus-drawer-title">${tituloDrawer}</strong>
                <span class="nexus-drawer-subtitle" data-drawer-subtitle></span>
              </div>
            </div>
            <div class="nexus-drawer-header-actions">
              <button type="button" class="nexus-btn-expand-drawer" data-toggle-width title="Expandir / Restaurar largura">↔</button>
              <button type="button" class="nexus-btn-close-drawer" data-close-drawer title="Fechar (Esc)">&times;</button>
            </div>
          </div>
          <div class="nexus-drawer-content"></div>
        </aside>
      `;

      containerPai.appendChild(drawer);

      const pane = drawer.querySelector('.nexus-slaves-pane');
      const resizer = drawer.querySelector('.nexus-drawer-resizer');
      const MIN_WIDTH = 380;

      if (larguraSalva >= MIN_WIDTH) {
        pane.style.width = `${Math.min(larguraSalva, Math.round(window.innerWidth * 0.95))}px`;
      }
      resizer.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const startX = e.clientX;
        const startWidth = pane.getBoundingClientRect().width;
        const maxWidth = Math.round(window.innerWidth * 0.95);

        resizer.classList.add('is-dragging');
        pane.style.transition = 'none';
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const onPointerMove = (ev) => {
          const delta = startX - ev.clientX;
          const novaLargura = Math.min(Math.max(MIN_WIDTH, startWidth + delta), maxWidth);
          pane.style.width = `${novaLargura}px`;
        };

        const onPointerUp = () => {
          resizer.classList.remove('is-dragging');
          pane.style.transition = '';
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          document.removeEventListener('pointermove', onPointerMove);
          document.removeEventListener('pointerup', onPointerUp);

          const larguraFinal = Math.round(pane.getBoundingClientRect().width);
          if (larguraFinal >= MIN_WIDTH) {
            localStorage.setItem(storageKey, String(larguraFinal));
          }
        };

        document.addEventListener('pointermove', onPointerMove);
        document.addEventListener('pointerup', onPointerUp);
      });

      const btnExpand = drawer.querySelector('[data-toggle-width]');
      btnExpand?.addEventListener('click', () => {
        const atual = pane.getBoundingClientRect().width;
        const expandido = Math.round(window.innerWidth * 0.85);
        const novaLargura = atual < expandido - 40 ? expandido : 700;
        pane.style.width = `${novaLargura}px`;
        localStorage.setItem(storageKey, String(novaLargura));
      });

      const navegarMestre = async (direcao) => {
        const instMestre = this.instancias[mestreId];
        if (!instMestre || typeof instMestre.selecionarPorIndice !== 'function') return;
        const lista = instMestre.state.registros || [];
        if (lista.length === 0) return;

        const idxAtual = lista.findIndex(
          (r) => r[instMestre.schema.chavePrimaria] === instMestre.state.registroAtivo?.[instMestre.schema.chavePrimaria]
        );
        const novoIdx = idxAtual + direcao;
        if (novoIdx >= 0 && novoIdx < lista.length) {
          await instMestre.selecionarPorIndice(novoIdx, true);
        }
      };

      drawer.querySelector('[data-drawer-prev]')?.addEventListener('click', () => navegarMestre(-1));
      drawer.querySelector('[data-drawer-next]')?.addEventListener('click', () => navegarMestre(1));

      drawer.querySelectorAll('[data-close-drawer]').forEach((el) => {
        el.addEventListener('click', () => drawer.classList.remove('drawer-open'));
      });

      const content = drawer.querySelector('.nexus-drawer-content');
      for (const filha of filhasDrawer) {
        await this._montarArvoreTela(content, filha, null, false);
      }
    },

    async carregarTemplateHTML(schema) {
      if (schema.templateInline && schema.templateInline.trim() !== '') {
        return schema.templateInline;
      }
      const url = schema.templateUrl;
      if (!url) {
        throw new Error(`[ScreenBuilderEngine] Tela "${schema.id}" com modo="template" sem templateUrl ou <Template>.`);
      }
      if (_templateCache.has(url)) return _templateCache.get(url);

      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) {
        throw new Error(`[ScreenBuilderEngine] Falha ao carregar template "${url}" (HTTP ${response.status}).`);
      }
      const html = await response.text();
      _templateCache.set(url, html);
      return html;
    },

    interpolarPlaceholders(html, dados) {
      return html.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, chave) => {
        return _escapeHtml(_getNestedValue(dados, chave));
      });
    },
    _criarInstanciaNo(container, schema, chavePaiInicial) {
      const ehSobDemanda = schema.carregamento === 'sob-demanda' || schema.carregamento === 'sob-demenda';
      const estaEmAbaOculta = () => {
        const panel = container.closest('.nexus-tab-panel');
        return Boolean(panel && !panel.classList.contains('is-active'));
      };

      const state = {
        chavePai: chavePaiInicial,
        registroPai: null,
        registrosOriginais: [],
        registros: [],
        registroAtivo: null,
        filtrosAtivos: {},
        pendenteCarga: ehSobDemanda,
        carregando: false,
        ordenacao: { campo: null, direcao: 'asc' },
        paginaAtual: 1,
        totalRegistros: 0,
        limitePagina: schema.limite !== undefined ? Number(schema.limite) : 500,
        filtroServidorAtivo: false,
      };
      const obterValorCelula = (row, campo) => {
        if (!row || !campo) return '';
        if (typeof campo.calcular === 'function') return campo.calcular(row);
        const chaveFinal = campo.campoDestino || campo.nome;
        if (campo.relacao) {
          const partes = campo.relacao.split('.');
          let alvo = row[partes[0]];
          if (Array.isArray(alvo)) {
            if (campo.relacaoFiltro) {
              const [[k, v]] = Object.entries(campo.relacaoFiltro);
              alvo = alvo.find((item) => String(item[k]).toLowerCase() === String(v).toLowerCase()) || alvo[0];
            } else {
              alvo = alvo[0];
            }
          }
          if (alvo && partes[1]) {
            alvo = Array.isArray(alvo[partes[1]]) ? alvo[partes[1]][0] : alvo[partes[1]];
          }
          return alvo?.[chaveFinal] ?? row[campo.nome] ?? '';
        }
        return row[campo.nome] ?? '';
      };

      const filtrarListaLocal = () => {
        const criterios = Object.entries(state.filtrosAtivos || {}).filter(([, val]) =>
          typeof val === 'boolean' ? val === true : (val !== '' && val !== null && val !== undefined)
        );
        if (criterios.length === 0) {
          state.registros = [...state.registrosOriginais];
          return;
        }
        const entId = schema.entidadeId || schema.id;
        const colsCatalog = window.DataCatalog?.obterEntidade(entId)?.colunas || {};

        state.registros = state.registrosOriginais.filter((row) => criterios.every(([campoId, filtroVal]) => {
          const metaCol = colsCatalog[campoId] || {};
          const rawVal = window.DataCatalog?.extrairValorRegistro
            ? window.DataCatalog.extrairValorRegistro(row, entId, campoId)
            : row[campoId];

          if (typeof filtroVal === 'boolean') return Boolean(rawVal) === filtroVal;

          const strFiltro = String(filtroVal).trim().toLowerCase();
          const ehLookup = metaCol.tipo === 'lookup' || Boolean(metaCol.lookupEntidade);

          if (ehLookup && rawVal !== null && rawVal !== undefined) {
            let dados = rawVal;
            if (typeof dados === 'string' && (dados.trim().startsWith('[') || dados.trim().startsWith('{'))) {
              try { dados = JSON.parse(dados); } catch (_) {}
            }
            const campoLabel = metaCol.lookupCampoExibicao || 'nome';

            if (Array.isArray(dados)) {
              return dados.some((item) => {
                if (typeof item === 'object' && item !== null) {
                  return [item[campoLabel], item.nome, item.id]
                    .filter(Boolean)
                    .some((v) => String(v).trim().toLowerCase().includes(strFiltro));
                }
                return String(item).trim().toLowerCase().includes(strFiltro);
              });
            }

            if (typeof dados === 'object' && dados !== null) {
              return [dados[campoLabel], dados.nome, dados.id]
                .filter(Boolean)
                .some((v) => String(v).trim().toLowerCase().includes(strFiltro));
            }
          }

          const strRow = String(rawVal ?? '').trim().toLowerCase();
          return (ehLookup || (metaCol.filtroTipo === 'text' && !Array.isArray(metaCol.opcoes)))
            ? strRow.includes(strFiltro)
            : strRow === strFiltro;
        }));
      };

      const aplicarOrdenacaoLocal = () => {
        const { campo, direcao } = state.ordenacao;
        if (!campo || state.registros.length < 2) return;
        const fator = direcao === 'asc' ? 1 : -1;
        const ehLookup = campo.tipo === 'lookup' || Boolean(campo.lookupEntidade);

        const extrairComparavel = (row) => {
          const val = obterValorCelula(row, campo);
          if (ehLookup) return extrairTextoLookup(campo, val).join(', ');
          return val;
        };

        state.registros.sort((a, b) => {
          const valA = extrairComparavel(a);
          const valB = extrairComparavel(b);
          if (valA === valB) return 0;
          if (valA === null || valA === undefined || valA === '') return 1;
          if (valB === null || valB === undefined || valB === '') return -1;
          if (campo.tipo === 'number') return (Number(valA) - Number(valB)) * fator;
          return String(valA).localeCompare(String(valB), 'pt-BR', { numeric: true, sensitivity: 'base' }) * fator;
        });
      };

      const formatarCelulaVisual = (c, val) => {
        if (val === null || val === undefined || val === '') return '';
        const str = String(val).trim();
        const lower = str.toLowerCase();
        if (c.tipo === 'imagem' || lower.startsWith('data:image/')) {
          return `<img src="${_escapeHtml(str)}" alt="" style="width:32px;height:32px;border-radius:50%;object-fit:cover;display:block;" />`;
        }
        if (c.tipo === 'date' && /^\d{4}-\d{2}-\d{2}/.test(str)) {
          return str.slice(0, 10).split('-').reverse().join('/');
        }
        if (c.nome === 'principal' || typeof val === 'boolean' || lower === 'true' || lower === 'false') {
          const ehSim = val === true || lower === 'true' || lower === 'sim';
          return `<span class="nexus-pill ${ehSim ? 'nexus-pill--yes' : 'nexus-pill--no'}">${ehSim ? 'Sim' : 'Não'}</span>`;
        }
        if (c.nome === 'status') {
          const label = str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
          return `<span class="nexus-pill ${lower === 'ativo' ? 'nexus-pill--active' : 'nexus-pill--inactive'}">${label}</span>`;
        }
        return str;
      };
      const renderInputFallback = (c, val = '') => {
        const ro = c.somenteLeitura ? 'readonly' : '';
        return `<input type="text" name="${c.nome}" value="${_escapeHtml(val ?? '')}" class="nexus-input" ${ro} />`;
      };
      const renderizarTemplateNoBody = async (bodyEl) => {
        const rawHtml = await ScreenBuilderEngine.carregarTemplateHTML(schema);
        const orig = JSON.parse(JSON.stringify(state.registroAtivo || {}));
        let atual = JSON.parse(JSON.stringify(orig));

        const vincular = () => {
          bodyEl.innerHTML = ScreenBuilderEngine.interpolarPlaceholders(rawHtml, atual);
          bodyEl.querySelectorAll('[data-bind]').forEach((el) => {
            const campo = el.getAttribute('data-bind');
            const val = _getNestedValue(atual, campo);
            if (el.type === 'checkbox') el.checked = Boolean(val);
            else if (el.type !== 'file') el.value = val ?? '';
            el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', (e) => {
              _setNestedValue(atual, campo, el.type === 'checkbox' ? e.target.checked : e.target.value);
              state.registroAtivo = atual;
            });
          });
          bodyEl.querySelectorAll('[data-bind-src]').forEach((el) => {
            const srcVal = _getNestedValue(atual, el.getAttribute('data-bind-src'));
            el.src = srcVal || el.getAttribute('data-fallback-src') || '';
          });
          bodyEl.querySelectorAll('[data-bind-text]').forEach((el) => {
            el.textContent = String(_getNestedValue(atual, el.getAttribute('data-bind-text')) ?? '');
          });
          bodyEl.querySelectorAll('input[type="file"][data-upload-target]').forEach((inp) => {
            const alvo = inp.getAttribute('data-upload-target');
            inp.addEventListener('change', (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = (ev) => {
                _setNestedValue(atual, alvo, ev.target.result);
                state.registroAtivo = atual;
                bodyEl.querySelectorAll(`[data-bind-src="${alvo}"]`).forEach((img) => { img.src = ev.target.result; });
              };
              reader.readAsDataURL(file);
            });
          });
          bodyEl.querySelectorAll('[data-action]').forEach((btn) => {
            btn.addEventListener('click', async (e) => {
              e.preventDefault();
              const acao = btn.getAttribute('data-action');
              if (acao === 'restaurar') {
                atual = JSON.parse(JSON.stringify(orig));
                state.registroAtivo = atual;
                vincular();
              } else if (acao === 'remover_foto') {
                _setNestedValue(atual, 'foto', '');
                state.registroAtivo = atual;
                vincular();
              } else if (acao === 'salvar' && typeof ScreenBuilderEngine.opcoesGlobais.onSalvar === 'function') {
                await ScreenBuilderEngine.opcoesGlobais.onSalvar(schema, atual, state.chavePai);
              }
            });
          });
        };
        vincular();
      };

      const extrairTextoLookup = (campo, val) => {
        if (val === null || val === undefined || val === '') return [];
        let dados = val;

        if (typeof dados === 'string' && (dados.trim().startsWith('[') || dados.trim().startsWith('{'))) {
          try { dados = JSON.parse(dados); } catch (_) {}
        }

        const campoLabel = campo.lookupCampoExibicao || 'nome';

        if (Array.isArray(dados)) {
          return dados
            .map((item) => (typeof item === 'object' && item !== null ? (item[campoLabel] || item.nome || item.id) : item))
            .filter(Boolean)
            .map(String);
        }

        if (typeof dados === 'object' && dados !== null) {
          const texto = dados[campoLabel] || dados.nome || dados.id;
          return texto ? [String(texto)] : [];
        }

        return [String(dados)];
      };

      const renderTabelaLista = (mensagemVazio) => {
        let linhasHtml = '';

        if (state.registros.length > 0) {
          linhasHtml = state.registros.map((row, idx) => {
            const sel = state.registroAtivo && row[schema.chavePrimaria] === state.registroAtivo[schema.chavePrimaria];
            const colunasHtml = schema.campos.map((c) => {
              const rawVal = obterValorCelula(row, c);
              const estilo = c.largura ? ` style="width: ${c.largura}; min-width: ${c.largura};"` : '';
              const ehExterno = Boolean(c.virtual || c.relacao || typeof c.calcular === 'function' || c.somenteLeitura);
              const ehNumerico = c.tipo === 'number' || c.nome === schema.chavePrimaria;
              const ehBooleano = c.tipo === 'boolean' || c.nome === 'principal' || c.nome === 'status';

              const ehColunaId = c.nome === 'id' || c.nome === schema.chavePrimaria;

              const classes = [
                ehColunaId ? 'nexus-cell-id' : '',
                ehExterno ? 'nexus-cell-external' : '',
                ehNumerico ? 'nexus-cell-num' : '',
                ehBooleano ? 'nexus-cell-bool' : ''
              ].filter(Boolean).join(' ');

              const clsAttr = classes ? ` class="${classes}"` : '';

              const ehLookup = c.tipo === 'lookup' || Boolean(c.lookupEntidade);

              if (ehLookup) {
                const itens = extrairTextoLookup(c, rawVal);
                const tooltipTexto = itens.join(', ').replace(/"/g, '&quot;');
                const maxVisivel = Number(c.lookupMaxVisivel) || 0;

                const visiveis = (maxVisivel > 0 && itens.length > maxVisivel)
                  ? itens.slice(0, maxVisivel)
                  : itens;
                const restante = itens.length - visiveis.length;

                let chipsHtml = visiveis
                  .map((nome) => `<span class="nexus-lookup-chip" style="margin-right:4px;">${_escapeHtml(nome)}</span>`)
                  .join('');

                if (restante > 0) {
                  chipsHtml += `<span class="nexus-lookup-chip nexus-lookup-chip--more">+${restante}</span>`;
                }

                return `<td${clsAttr}${estilo} title="${tooltipTexto}">${chipsHtml}</td>`;
              }

              return `<td${clsAttr}${estilo} title="${String(rawVal ?? '').replace(/"/g, '&quot;')}">${formatarCelulaVisual(c, rawVal)}</td>`;
            }).join('');

            return `<tr data-idx="${idx}" class="${sel ? 'is-selected' : ''}"><td class="nexus-row-header" aria-hidden="true"></td>${colunasHtml}</tr>`;
          }).join('');
        }
        const storageColsKey = `nexus_grid_cols_${schema.id}`;
        let largurasSalvas = {};
        try {
          largurasSalvas = JSON.parse(localStorage.getItem(storageColsKey) || '{}') || {};
        } catch (_) {}

        const theadHtml = schema.campos.map((c) => {
          const ativo = state.ordenacao.campo?.nome === c.nome;
          const seta = ativo ? (state.ordenacao.direcao === 'asc' ? ' ▲' : ' ▼') : '';
          const larguraFinal = largurasSalvas[c.nome] || c.largura || '140px';
          const estilo = ` style="width: ${larguraFinal}; min-width: ${larguraFinal};"`;
          return `
            <th${estilo} data-sort-col="${c.nome}" class="is-sortable ${ativo ? 'is-sorted' : ''}">
              <span class="nexus-th-label">${c.titulo}<span class="nexus-sort-indicator">${seta}</span></span>
              <span class="nexus-col-resizer" data-resize-col="${c.nome}" title="Arraste para redimensionar"></span>
            </th>
          `;
        }).join('');
        const totalExibido = state.registros.length;
        const totalBase = state.registrosOriginais.length;
        const infoStatus = totalExibido === totalBase
          ? `${totalExibido} registro(s)`
          : `${totalExibido} de ${totalBase} registro(s)`;

        const dicaAtalho = schema.mestreId
          ? ''
          : '<span class="nexus-statusbar-hint">Duplo clique para editar • Setas ↑↓ para navegar</span>';

        return `
          <div class="nexus-table-wrap">
            <table class="nexus-table">
              <thead>
                <tr>
                  <th class="nexus-row-header" aria-hidden="true"></th>
                  ${theadHtml}
                </tr>
              </thead>
              <tbody>${linhasHtml}</tbody>
            </table>
          </div>
          <div class="nexus-grid-statusbar">
            <span>${infoStatus}</span>
            ${dicaAtalho}
          </div>
        `;
      };

      const renderListaCards = (mensagemVazio) => {
        if (state.registros.length === 0) return `<div class="nexus-empty-state">${mensagemVazio || ''}</div>`;
        const camposMap = new Map(schema.campos.map((c) => [c.nome, c]));
        const cardsHtml = state.registros.map((row, idx) => {
          const sel = state.registroAtivo && row[schema.chavePrimaria] === state.registroAtivo[schema.chavePrimaria];
          let conteudo = '';
          if (typeof schema.renderCard === 'function') {
            conteudo = schema.renderCard(row, { obterValorCelula, formatarCelulaVisual, schema });
          } else if (schema.templateCard) {
            conteudo = schema.templateCard.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => {
              const cObj = camposMap.get(k) || { nome: k };
              const fmt = formatarCelulaVisual(cObj, obterValorCelula(row, cObj));
              return fmt !== '' && fmt !== null && fmt !== undefined ? fmt : '—';
            });
          } else {
            const [principal, ...resto] = schema.campos;
            const tit = principal ? `<div class="nexus-card-title">${formatarCelulaVisual(principal, obterValorCelula(row, principal)) || '—'}</div>` : '';
            const corpo = resto.map((c) => `<div class="nexus-card-field"><span class="nexus-card-label">${c.titulo}:</span><span class="nexus-card-value">${formatarCelulaVisual(c, obterValorCelula(row, c)) || '—'}</span></div>`).join('');
            conteudo = `<header class="nexus-card-header">${tit}</header><div class="nexus-card-body">${corpo}</div>`;
          }
          return `<article data-idx="${idx}" class="nexus-record-card ${sel ? 'is-selected' : ''}">${conteudo}</article>`;
        }).join('');
        return `<div class="nexus-cards-grid">${cardsHtml}</div>`;
      };

      return {
        schema,
        state,
        podeExecutarAcao(acao) {
          return window.DataCatalog?.verificarPermissao ? window.DataCatalog.verificarPermissao(schema.entidadeId || schema.id, acao, state.registroAtivo, state.registroPai) : true;
        },
        novoRegistro(dadosBaseOverride = null) {
          if (!this.podeExecutarAcao('incluir')) return null;
          if (schema.comportamento === 'modal' && window.FormModalEngine) return window.FormModalEngine.abrir(this, null, dadosBaseOverride);
          if ((schema.modo === 'lista' || schema.modo === 'arvore') && window.ScreenInlineCrud) {
            return window.ScreenInlineCrud.iniciarNovo(this, container, dadosBaseOverride);
          }
          const novo = dadosBaseOverride ? { ...dadosBaseOverride } : {};
          schema.campos.forEach((c) => { if (novo[c.nome] === undefined) novo[c.nome] = ''; });
          if (schema.chaveEstrangeira && state.chavePai) novo[schema.chaveEstrangeira] = state.chavePai;
          state.registroAtivo = novo;
          this.renderizar();
          return novo;
        },
        duplicarRegistro() {
          if (!this.podeExecutarAcao('incluir') || !state.registroAtivo) return null;
          const copia = {};
          schema.campos.forEach((c) => {
            if (c.nome !== schema.chavePrimaria && !c.virtual && !c.relacao && typeof c.calcular !== 'function') copia[c.nome] = state.registroAtivo[c.nome] ?? '';
          });
          if (schema.chaveEstrangeira && state.chavePai) copia[schema.chaveEstrangeira] = state.chavePai;
          if (schema.comportamento === 'modal' && window.FormModalEngine) return window.FormModalEngine.abrir(this, null, copia);
          if ((schema.modo === 'lista' || schema.modo === 'arvore') && window.ScreenInlineCrud) {
            return window.ScreenInlineCrud.iniciarNovo(this, container, copia);
          }
          state.registroAtivo = copia;
          this.renderizar();
          return copia;
        },
        editarRegistro() {
          if (!this.podeExecutarAcao('editar') || !state.registroAtivo) return null;
          if (schema.comportamento === 'modal' && window.FormModalEngine) return window.FormModalEngine.abrir(this, state.registroAtivo);
          if (schema.modo === 'arvore' && window.ScreenInlineCrud) {
            const rowSel = container.querySelector('.nexus-tree-row.is-selected');
            return rowSel ? window.ScreenInlineCrud.editarLinha(this, rowSel, state.registroAtivo) : null;
          }
          const trSel = container.querySelector('.nexus-table tbody tr.is-selected');
          return (schema.modo === 'lista' && window.ScreenInlineCrud && trSel) ? window.ScreenInlineCrud.editarLinha(this, trSel, state.registroAtivo) : null;
        },
        cancelarEdicao() {
          if (window.FormModalEngine?.estaAberto()) return window.FormModalEngine.fechar();
          if (window.ScreenInlineCrud?.sessoesAtivas.has(schema.id)) {
            return window.ScreenInlineCrud.sessoesAtivas.get(schema.id)?.cancelar();
          }
          if (schema.modo === 'arvore' && window.TreeMenuRenderer?.temAlteracoesPendentes?.(schema.id)) {
            return window.TreeMenuRenderer.cancelarOrdenacaoPendente(this);
          }
        },
        deselecionarRegistro() {
          if ((schema.filhas && schema.filhas.length > 0) || !state.registroAtivo || window.ScreenInlineCrud?.estaEditando(schema.id) || window.FormModalEngine?.estaAberto()) return;
          state.registroAtivo = null;
          container.querySelectorAll('.nexus-table tbody tr.is-selected, .nexus-record-card.is-selected, .nexus-tree-row.is-selected').forEach((el) => el.classList.remove('is-selected'));
          this._notificarRender(container);
        },
        _atualizarCabecalhoDrawer() {
          const drawer = document.querySelector(`[data-drawer-for="${schema.id}"]`);
          if (!drawer) return;

          const lista = state.registros || [];
          const idxAtual = state.registroAtivo
            ? lista.findIndex((r) => r[schema.chavePrimaria] === state.registroAtivo[schema.chavePrimaria])
            : -1;

          const btnPrev = drawer.querySelector('[data-drawer-prev]');
          const btnNext = drawer.querySelector('[data-drawer-next]');
          const posEl = drawer.querySelector('[data-drawer-pos]');
          const subEl = drawer.querySelector('[data-drawer-subtitle]');

          if (btnPrev) btnPrev.disabled = idxAtual <= 0;
          if (btnNext) btnNext.disabled = idxAtual < 0 || idxAtual >= lista.length - 1;
          if (posEl) posEl.textContent = idxAtual >= 0 ? `${idxAtual + 1} / ${lista.length}` : `- / ${lista.length}`;

          if (subEl) {
            const labelRegistro = state.registroAtivo
              ? (state.registroAtivo.nome || state.registroAtivo.titulo || state.registroAtivo.descricao || '')
              : '';
            subEl.textContent = labelRegistro;
            subEl.title = labelRegistro;
          }
        },
        async selecionarPorIndice(idx, abrirDrawer = true) {
          if (window.ScreenInlineCrud?.estaEditando(schema.id)) return;
          const novoReg = state.registros[idx] || null;
          if (!novoReg) return;

          state.registroAtivo = novoReg;

          const selItem = (schema.modo === 'card' || schema.modo === 'cards') ? '.nexus-record-card[data-idx]' : 'tr[data-idx]';
          container.querySelectorAll(selItem).forEach((el) => {
            const ativo = Number(el.dataset.idx) === idx;
            el.classList.toggle('is-selected', ativo);
            if (ativo) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          });

          this._atualizarCabecalhoDrawer();
          this._notificarRender(container);

          schema.filhas
            .filter((f) => f.acoplamento === 'drawer')
            .forEach((f) => {
              const instDrawer = ScreenBuilderEngine.instancias[f.id];
              if (instDrawer) {
                instDrawer.state.registrosOriginais = [];
                instDrawer.state.registros = [];
                instDrawer.state.registroAtivo = null;
                instDrawer.state.carregando = true;
                instDrawer.renderizar();
              }
            });

          if (abrirDrawer) {
            document.querySelector(`[data-drawer-for="${schema.id}"]`)?.classList.add('drawer-open');
          }

          await this.notificarFilhas(state.registroAtivo[schema.chavePrimaria], !schema.mestreId, false);
        },
        obterDadosFormulario() {
          const form = container.querySelector('form');
          if (!form) return state.registroAtivo || {};
          return window.FieldRendererEngine
            ? window.FieldRendererEngine.coletarPayload(form, state.registroAtivo || {})
            : Object.fromEntries(new FormData(form).entries());
        },
        async salvarFormulario() {
          const sessao = window.ScreenInlineCrud?.sessoesAtivas.get(schema.id);
          if (sessao) return await sessao.salvar();

          if (schema.modo === 'arvore' && window.TreeMenuRenderer?.temAlteracoesPendentes?.(schema.id)) {
            return await window.TreeMenuRenderer.salvarOrdenacaoPendente(this);
          }

          const form = container.querySelector('form');
          if (form && !form.reportValidity()) return null;

          const payload = this.obterDadosFormulario();
          if (typeof ScreenBuilderEngine.opcoesGlobais.onSalvar === 'function') {
            const res = await ScreenBuilderEngine.opcoesGlobais.onSalvar(schema, payload, state.chavePai);
            (window.DataCatalog?.obterAlvosRefresh?.(schema.entidadeId || schema.id) || []).forEach((recurso) => {
              document.dispatchEvent(new CustomEvent('nexus:grid-refresh', { detail: { recurso, manterSelecao: true } }));
            });
            return res;
          }
          return payload;
        },
        async carregarDados(novoValorPai = state.chavePai, propagarParaIrmas = false, forcarCarga = true) {
          if (state._promessaCargaAtual && state._chaveEmCarga === novoValorPai && !forcarCarga) {
            return state._promessaCargaAtual;
          }

          state.chavePai = novoValorPai;
          const instMestre = schema.mestreId ? ScreenBuilderEngine.instancias[schema.mestreId] : null;
          state.registroPai = instMestre?.state?.registroAtivo || null;

          if (schema.modo === 'formulario' && instMestre && instMestre.schema.entidadeId === schema.entidadeId) {
            state.carregando = false;
            state.registrosOriginais = state.registroPai ? [state.registroPai] : [];
            state.registros = [...state.registrosOriginais];
            state.registroAtivo = state.registroPai;
            state.pendenteCarga = false;
            await this.renderizar();
            return await this.notificarFilhas(state.registroAtivo ? state.registroAtivo[schema.chavePrimaria] : null, propagarParaIrmas, false);
          }

          if (schema.mestreId && (state.chavePai === null || state.chavePai === undefined || state.chavePai === '')) {
            state.carregando = false;
            state.registrosOriginais = [];
            state.registros = [];
            state.registroAtivo = null;
            state.pendenteCarga = false;
            await this.renderizar();
            window.NexusPaneLoading?.ocultar?.(schema.id);
            return await this.notificarFilhas(null, propagarParaIrmas, forcarCarga);
          }

          const diferirCarga = ehSobDemanda && !forcarCarga && (!schema.mestreId || estaEmAbaOculta());
          if (diferirCarga) {
            state.carregando = false;
            state.registrosOriginais = [];
            state.registros = [];
            state.registroAtivo = null;
            state.pendenteCarga = true;
            await this.renderizar();
            window.NexusPaneLoading?.ocultar?.(schema.id);
            return await this.notificarFilhas(null, propagarParaIrmas, false);
          }
          const tokenCarga = Symbol('carga');
          state._tokenCargaAtivo = tokenCarga;
          state._chaveEmCarga = novoValorPai;

          state._promessaCargaAtual = (async () => {
            try {
              state.pendenteCarga = false;
              state.carregando = true;
              state.registrosOriginais = [];
              state.registros = [];
              await this.renderizar();
              const usarFiltroServidor = Boolean(
                state.filtroServidorAtivo ||
                (state.limitePagina > 0 && state.totalRegistros > state.limitePagina)
              );

              if (typeof ScreenBuilderEngine.opcoesGlobais.dadosIniciais === 'function') {
                const res = await ScreenBuilderEngine.opcoesGlobais.dadosIniciais(schema, state.chavePai, {
                  filtros: state.filtrosAtivos,
                  pagina: state.paginaAtual || 1,
                  limite: schema.limite,
                  filtrarNoServidor: usarFiltroServidor
                });
                if (state._tokenCargaAtivo !== tokenCarga) return;
                const lista = Array.isArray(res) ? res : (res?.mestre || []);
                state.registrosOriginais = lista;
                state.totalRegistros = typeof lista._totalRegistros === 'number' ? lista._totalRegistros : lista.length;
                state.paginaAtual = lista._paginaAtual || state.paginaAtual || 1;
                state.limitePagina = lista._limitePagina ?? state.limitePagina;
              }

              state.carregando = false;
              filtrarListaLocal();
              aplicarOrdenacaoLocal();
              state.registroAtivo = state.registros[0] || null;
              await this.renderizar();
              await this.notificarFilhas(state.registroAtivo ? state.registroAtivo[schema.chavePrimaria] : null, propagarParaIrmas, false);
            } catch (err) {
              console.error(`[ScreenBuilderEngine] Erro ao carregar "${schema.id}":`, err);
              state.carregando = false;
              state.registrosOriginais = [];
              state.registros = [];
              state.registroAtivo = null;
              await this.renderizar();
            } finally {
              if (state._tokenCargaAtivo === tokenCarga) {
                state.carregando = false;
                state._promessaCargaAtual = null;
                state._chaveEmCarga = null;
                window.NexusPaneLoading?.ocultar?.(schema.id);
              }
            }
          })();

          return state._promessaCargaAtual;
        },
        marcarLinhaAtualizando(ativo = true, idRegistro = null) {
          const alvoId = idRegistro ?? state.registroAtivo?.[schema.chavePrimaria];

          if (schema.modo === 'arvore') {
            const trArvore = (alvoId !== null && alvoId !== undefined && alvoId !== '')
              ? container.querySelector(`tr.nexus-tree-row[data-node-id="${alvoId}"]`)
              : container.querySelector('tr.nexus-tree-row.is-selected');
            trArvore?.classList.toggle('is-row-updating', Boolean(ativo));
            return trArvore;
          }

          const idxVisivel = (alvoId !== null && alvoId !== undefined && alvoId !== '')
            ? state.registros.findIndex((r) => String(r[schema.chavePrimaria]) === String(alvoId))
            : -1;

          const trAlvo = idxVisivel >= 0
            ? container.querySelector(`.nexus-table tbody tr[data-idx="${idxVisivel}"]`)
            : container.querySelector('.nexus-table tbody tr.is-selected');

          trAlvo?.classList.toggle('is-row-updating', Boolean(ativo));
          return trAlvo;
        },
        async atualizarRegistroUnico(idRegistro) {
          if (idRegistro === null || idRegistro === undefined || idRegistro === '') return null;

          const trAlvo = this.marcarLinhaAtualizando(true, idRegistro);
          trAlvo?.classList.add('is-row-updating');

          try {
            let registroAtualizado = null;
            if (typeof window.SupabaseDataService?.buscarPorId === 'function') {
              registroAtualizado = await window.SupabaseDataService.buscarPorId(schema, idRegistro);
            } else if (typeof ScreenBuilderEngine.opcoesGlobais.dadosIniciais === 'function') {
              const res = await ScreenBuilderEngine.opcoesGlobais.dadosIniciais(schema, state.chavePai);
              const lista = Array.isArray(res) ? res : (res?.mestre || []);
              registroAtualizado = lista.find((r) => r[schema.chavePrimaria] === idRegistro) || null;
            }

            if (!registroAtualizado) {
              trAlvo?.classList.remove('is-row-updating');
              return null;
            }

            const substituirNaLista = (arr) => {
              const idx = arr.findIndex((r) => r[schema.chavePrimaria] === idRegistro);
              if (idx >= 0) arr[idx] = registroAtualizado;
            };

            substituirNaLista(state.registrosOriginais);
            substituirNaLista(state.registros);

            if (state.registroAtivo?.[schema.chavePrimaria] === idRegistro) {
              state.registroAtivo = registroAtualizado;
            }

            const wrapAntes = container.querySelector('.nexus-table-wrap');
            const scrollTopSalvo = wrapAntes?.scrollTop || 0;
            const scrollLeftSalvo = wrapAntes?.scrollLeft || 0;

            await this.renderizar();

            const wrapDepois = container.querySelector('.nexus-table-wrap');
            if (wrapDepois) {
              wrapDepois.scrollTop = scrollTopSalvo;
              wrapDepois.scrollLeft = scrollLeftSalvo;
            }

            return registroAtualizado;
          } catch (err) {
            trAlvo?.classList.remove('is-row-updating');
            throw err;
          }
        },
        async recarregarPreservandoSelecao(ignorarOrigem = null, apenasMestre = false) {
          const idSel = state.registroAtivo ? state.registroAtivo[schema.chavePrimaria] : null;
          if (!idSel && state.pendenteCarga) return;
          state.pendenteCarga = false;
          if (typeof ScreenBuilderEngine.opcoesGlobais.dadosIniciais === 'function') {
            const res = await ScreenBuilderEngine.opcoesGlobais.dadosIniciais(schema, state.chavePai);
            state.registrosOriginais = Array.isArray(res) ? res : (res?.mestre || []);
          }
          filtrarListaLocal();
          aplicarOrdenacaoLocal();
          state.registroAtivo = state.registros.find((r) => r[schema.chavePrimaria] === idSel) || state.registros[0] || null;
          await this.renderizar();

          if (!apenasMestre) {
            await this.notificarFilhas(
              state.registroAtivo ? state.registroAtivo[schema.chavePrimaria] : null,
              false,
              false,
              ignorarOrigem
            );
          }
        },
        async notificarFilhas(valorChave, propagarParaIrmas = false, forcarFilhas = false, ignorarOrigem = null) {
          const fkAtual = schema.chaveEstrangeira || window.DataCatalog?.obterEntidade(schema.entidadeId)?.chaveEstrangeira || '';

          const filhasPriorizadas = [...schema.filhas].sort((a, b) =>
            (a.acoplamento === 'drawer' ? -1 : 1) - (b.acoplamento === 'drawer' ? -1 : 1)
          );

          await Promise.all(filhasPriorizadas.map(async (filha) => {
            if (ignorarOrigem && (filha.id === ignorarOrigem || filha.entidadeId === ignorarOrigem)) {
              return;
            }
            const instFilha = ScreenBuilderEngine.instancias[filha.id];
            if (!instFilha) return;

            instFilha.state.registroPai = state.registroAtivo;
            const fkFilha = filha.chaveEstrangeira || window.DataCatalog?.obterEntidade(filha.entidadeId)?.chaveEstrangeira || '';

            if (schema.mestreId && fkAtual && fkFilha === fkAtual && filha.modo !== 'formulario') {
              if (propagarParaIrmas) {
                await instFilha.carregarDados(state.chavePai, true, forcarFilhas);
              }
              return;
            }

            await instFilha.carregarDados(valorChave, true, forcarFilhas);
          }));
        },
        async renderizar() {
          const bloqueado = schema.mestreId && !state.chavePai;
          const badgeHtml = state.registros.length > 0 ? `<span class="nexus-tab-count">${state.registros.length}</span>` : '';
          const tbAntes = schema.toolbar ? container.querySelector(`[data-toolbar-for="${schema.id}"]`) : null;
          const fbAntes = schema.filtros ? window.FilterBarManager?.obter(`fb-${schema.id}`) : null;
          const ehModoCard = schema.modo === 'card' || schema.modo === 'cards';
          const jaEstaEmAba = Boolean(container.closest('.nexus-tab-panel') || container.closest('.nexus-nested-drawer'));

          container.innerHTML = `
            <section class="nexus-master-pane ${jaEstaEmAba ? '' : 'has-self-tab'}" data-screen-id="${schema.id}">
              ${jaEstaEmAba ? '' : `<div class="nexus-slaves-tabs nexus-self-tab-bar"><button type="button" class="nexus-tab-btn is-active">${schema.titulo}${badgeHtml}</button></div>`}
              ${schema.toolbar ? `<div class="nexus-pane-header"><div class="nexus-pane-toolbar" data-toolbar-for="${schema.id}"></div></div>` : ''}
              ${schema.filtros ? `<div class="nexus-pane-filterbar" data-filterbar-for="${schema.id}"></div>` : ''}
              <div class="nexus-pane-body"></div>
            </section>
          `;

          if (tbAntes && tbAntes.children.length > 0) {
            container.querySelector(`[data-toolbar-for="${schema.id}"]`)?.replaceWith(tbAntes);
          }
          if (fbAntes?.el) {
            container.querySelector(`[data-filterbar-for="${schema.id}"]`)?.replaceWith(fbAntes.el);
          }

          const body = container.querySelector('.nexus-pane-body');
          if (schema.modo === 'template') {
            try { await renderizarTemplateNoBody(body); } catch (err) { body.innerHTML = `<div class="nexus-empty-state">${_escapeHtml(err.message)}</div>`; }
            this._atualizarContadorAba();
            return this._notificarRender(container);
          }
          if (schema.modo === 'formulario') {
            if (bloqueado) {
              body.innerHTML = `<div class="nexus-empty-state">Selecione um registro superior para visualizar <strong>${schema.titulo}</strong>.</div>`;
              this._atualizarContadorAba();
              return this._notificarRender(container);
            }
            const reg = state.registroAtivo || {};
            const optsRender = { somenteLeitura: schema.somenteLeitura, contexto: 'formulario', registro: reg };
            const camposHtml = window.FieldRendererEngine
              ? schema.campos.map((c) => window.FieldRendererEngine.renderizarCampo(c, reg[c.nome], optsRender)).join('')
              : schema.campos.map((c) => `<label class="nexus-field"><span>${c.titulo}</span>${renderInputFallback(c, reg[c.nome])}</label>`).join('');
            body.innerHTML = `<form class="nexus-form-grid" data-form-for="${schema.id}">${camposHtml}</form>`;
            const formEl = body.querySelector('form');
            window.FieldRendererEngine?.vincularInteracoes(formEl, schema.campos, optsRender);
            formEl?.addEventListener('submit', (e) => { e.preventDefault(); this.salvarFormulario(); });
            this._atualizarContadorAba();
            return this._notificarRender(container);
          }
          if (schema.modo === 'arvore') {
            if (bloqueado) {
              body.innerHTML = `<div class="nexus-empty-state">Selecione um registro superior para visualizar <strong>${schema.titulo}</strong>.</div>`;
            } else if (state.carregando) {
              body.innerHTML = `<div class="nexus-empty-state">Carregando estrutura de <strong>${schema.titulo}</strong>...</div>`;
            } else if (window.TreeMenuRenderer && typeof window.TreeMenuRenderer.renderizar === 'function') {
              window.TreeMenuRenderer.renderizar(this);
            } else {
              body.innerHTML = `<div class="nexus-empty-state">Renderizador de árvore não carregado para <strong>${schema.titulo}</strong>.</div>`;
            }
            this._atualizarContadorAba();
            this._atualizarCabecalhoDrawer();
            this._notificarRender(container);
            if (window.NexusPaneLoading) {
              if (state.carregando) window.NexusPaneLoading.mostrar(schema.id, `Sincronizando ${schema.titulo}...`);
              else window.NexusPaneLoading.ocultar(schema.id);
            }
            return;
          }

          const msgVazio = state.carregando
            ? `Carregando registros de <strong>${schema.titulo}</strong>...`
            : (bloqueado
                ? `Selecione um registro superior para visualizar <strong>${schema.titulo}</strong>.`
                : (state.pendenteCarga ? '' : `Nenhum registro encontrado em <strong>${schema.titulo}</strong>.`));

          body.innerHTML = ehModoCard ? renderListaCards(msgVazio) : renderTabelaLista(msgVazio);
          if (!ehModoCard) {
            const theadEl = body.querySelector('thead');
            const tableEl = body.querySelector('.nexus-table');
            let ignorarProximoClickSort = false;

            theadEl?.addEventListener('click', async (e) => {
              if (ignorarProximoClickSort || e.target.closest('.nexus-col-resizer')) {
                ignorarProximoClickSort = false;
                e.stopImmediatePropagation();
                return;
              }
              if (window.ScreenInlineCrud?.estaEditando(schema.id)) return;

              const th = e.target.closest('th[data-sort-col]');
              if (!th) return;

              const colNome = th.dataset.sortCol;
              const campoObj = schema.campos.find((c) => c.nome === colNome);
              if (!campoObj) return;

              if (state.ordenacao.campo?.nome === colNome) {
                state.ordenacao.direcao = state.ordenacao.direcao === 'asc' ? 'desc' : 'asc';
              } else {
                state.ordenacao.campo = campoObj;
                state.ordenacao.direcao = 'asc';
              }

              aplicarOrdenacaoLocal();
              await this.renderizar();
            });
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

                ignorarProximoClickSort = true;
                setTimeout(() => { ignorarProximoClickSort = false; }, 120);

                const larguraSalva = th.style.width;
                const campoSchema = schema.campos.find((c) => c.nome === colNome);
                if (campoSchema) campoSchema.largura = larguraSalva;

                try {
                  const key = `nexus_grid_cols_${schema.id}`;
                  const atual = JSON.parse(localStorage.getItem(key) || '{}') || {};
                  atual[colNome] = larguraSalva;
                  localStorage.setItem(key, JSON.stringify(atual));
                } catch (_) {}
              };

              document.addEventListener('pointermove', onPointerMove);
              document.addEventListener('pointerup', onPointerUp);
            });
          }
          if (state.registros.length > 0) {
            const selItem = ehModoCard ? '.nexus-record-card[data-idx]' : 'tr[data-idx]';
            const listaEl = body.querySelector(ehModoCard ? '.nexus-cards-grid' : 'tbody');
            listaEl?.addEventListener('click', async (e) => {
              const itemEl = e.target.closest(selItem);
              if (!itemEl || window.ScreenInlineCrud?.estaEditando(schema.id)) return;
              const novoReg = state.registros[Number(itemEl.dataset.idx)] || null;
              if (!novoReg) return;

              const mesmoRegistro = state.registroAtivo && novoReg[schema.chavePrimaria] === state.registroAtivo[schema.chavePrimaria];

              if (mesmoRegistro && itemEl.classList.contains('is-selected')) {
                return document.querySelector(`[data-drawer-for="${schema.id}"]`)?.classList.add('drawer-open');
              }

              state.registroAtivo = novoReg;
              listaEl.querySelectorAll(selItem).forEach((el) => el.classList.remove('is-selected'));
              itemEl.classList.add('is-selected');
              this._notificarRender(container);

              schema.filhas
                .filter((f) => f.acoplamento === 'drawer')
                .forEach((f) => {
                  const instDrawer = ScreenBuilderEngine.instancias[f.id];
                  if (instDrawer) {
                    instDrawer.state.registrosOriginais = [];
                    instDrawer.state.registros = [];
                    instDrawer.state.registroAtivo = null;
                    instDrawer.state.carregando = true;
                    instDrawer.renderizar();
                  }
                });

              document.querySelector(`[data-drawer-for="${schema.id}"]`)?.classList.add('drawer-open');
              await this.notificarFilhas(state.registroAtivo[schema.chavePrimaria], !schema.mestreId, false);
            });

            listaEl?.addEventListener('dblclick', (e) => {
              const itemEl = e.target.closest(selItem);
              if (!itemEl || window.ScreenInlineCrud?.estaEditando(schema.id)) return;
              const reg = state.registros[Number(itemEl.dataset.idx)];
              if (!reg) return;
              if (schema.comportamento === 'modal' && window.FormModalEngine) return window.FormModalEngine.abrir(this, reg);
              if (window.ScreenInlineCrud && !ehModoCard) window.ScreenInlineCrud.editarLinha(this, itemEl, reg);
            });

            const tableWrap = body.querySelector('.nexus-table-wrap');
            if (tableWrap && !ehModoCard) {
              tableWrap.setAttribute('tabindex', '0');

              let alvoScrollLeft = tableWrap.scrollLeft;
              let animandoScrollH = false;

              const animarScrollHorizontal = () => {
                const diff = alvoScrollLeft - tableWrap.scrollLeft;
                if (Math.abs(diff) <= 1) {
                  tableWrap.scrollLeft = alvoScrollLeft;
                  animandoScrollH = false;
                  return;
                }
                tableWrap.scrollLeft += diff * 0.35;
                requestAnimationFrame(animarScrollHorizontal);
              };

              tableWrap.addEventListener('scroll', () => {
                if (!animandoScrollH) {
                  alvoScrollLeft = tableWrap.scrollLeft;
                }
              }, { passive: true });

              tableWrap.addEventListener('wheel', (e) => {
                if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) {
                  animandoScrollH = false;
                  alvoScrollLeft = tableWrap.scrollLeft;
                  return;
                }

                const maxScrollLeft = tableWrap.scrollWidth - tableWrap.clientWidth;
                if (maxScrollLeft <= 1) return;

                let delta = e.deltaY;
                if (e.deltaMode === 1) delta *= 24;
                else if (e.deltaMode === 2) delta *= tableWrap.clientHeight;
                delta = Math.max(-120, Math.min(120, delta));

                const noFundo = Math.ceil(tableWrap.scrollTop + tableWrap.clientHeight) >= tableWrap.scrollHeight - 1;
                const semScrollV = tableWrap.scrollHeight <= tableWrap.clientHeight + 1;

                if (delta > 0 && (noFundo || semScrollV)) {
                  if (tableWrap.scrollLeft < maxScrollLeft - 1) {
                    e.preventDefault();
                    if (!animandoScrollH) alvoScrollLeft = tableWrap.scrollLeft;
                    alvoScrollLeft = Math.min(maxScrollLeft, alvoScrollLeft + delta);
                    if (!animandoScrollH) {
                      animandoScrollH = true;
                      requestAnimationFrame(animarScrollHorizontal);
                    }
                  }
                  return;
                }

                if (delta < 0) {
                  if (tableWrap.scrollLeft > 1) {
                    e.preventDefault();
                    if (!animandoScrollH) alvoScrollLeft = tableWrap.scrollLeft;
                    alvoScrollLeft = Math.max(0, alvoScrollLeft + delta);
                    if (!animandoScrollH) {
                      animandoScrollH = true;
                      requestAnimationFrame(animarScrollHorizontal);
                    }
                  } else {
                    animandoScrollH = false;
                    alvoScrollLeft = 0;
                    tableWrap.scrollLeft = 0;
                    if (tableWrap.scrollTop > 0) {
                      e.preventDefault();
                      tableWrap.scrollTop = Math.max(0, tableWrap.scrollTop + delta);
                    }
                  }
                }
              }, { passive: false });
            }
          }
          this._atualizarContadorAba();
          this._atualizarCabecalhoDrawer();
          this._notificarRender(container);
          if (state.carregando && window.NexusPaneLoading) {
            window.NexusPaneLoading.mostrar(schema.id, `Sincronizando ${schema.titulo}...`);
          } else if (window.NexusPaneLoading) {
            window.NexusPaneLoading.ocultar(schema.id);
          }
        },

        _atualizarContadorAba() {
          const btnAba = document.querySelector(`.nexus-tab-btn[data-target="${schema.id}"]`);
          if (!btnAba) return;
          const badge = btnAba.querySelector('.nexus-tab-count');
          if (state.registros.length <= 0) return badge?.remove();
          if (badge) badge.textContent = String(state.registros.length);
          else { const b = document.createElement('span'); b.className = 'nexus-tab-count'; b.textContent = String(state.registros.length); btnAba.appendChild(b); }
        },

        _notificarRender(el) {
          if (schema.filtros && window.FilterBarManager && window.DataCatalog) {
            const slotFb = el.querySelector(`[data-filterbar-for="${schema.id}"]`);
            const fbExistente = window.FilterBarManager.obter(`fb-${schema.id}`);

            const temFiltrosAplicados = Object.values(state.filtrosAtivos || {}).some(
              (v) => (typeof v === 'boolean' ? v === true : v !== '' && v !== null && v !== undefined)
            );

            const thsRenderizados = Array.from(el.querySelectorAll('.nexus-table thead th[data-sort-col]'));
            const ordemColunas = thsRenderizados.length > 0
              ? thsRenderizados.map((th) => th.dataset.sortCol)
              : schema.campos.map((c) => c.nome);

            if (slotFb && !fbExistente) {
              const todas = window.DataCatalog.obterColunas(schema.entidadeId || schema.id);
              const map = new Map(todas.map((col) => [col.id, col]));
              const add = new Set();
              const entCatalogo = window.DataCatalog.obterEntidade(schema.entidadeId || schema.id);
              const colsRaw = entCatalogo?.colunas || {};
              const fmt = (col) => {
                const rawMeta = colsRaw[col.id] || col;
                const lookupEnt = rawMeta.lookupEntidade || col.lookupEntidade || '';
                const ehDate = rawMeta.tipo === 'date' || col.tipo === 'date' || col.filtroTipo === 'date';
                return {
                  id: col.id,
                  label: col.label,
                  tipo: (rawMeta.tipo === 'lookup' || col.tipo === 'lookup' || lookupEnt)
                    ? 'lookup'
                    : (ehDate
                        ? 'date'
                        : (col.filtroTipo || (col.tipo === 'boolean' ? 'boolean' : (Array.isArray(col.opcoes) && col.opcoes.length ? 'select' : 'text')))),
                  opcoes: col.opcoes || [],
                  lookupEntidade: lookupEnt,
                  lookupCampoExibicao: rawMeta.lookupCampoExibicao || col.lookupCampoExibicao || 'nome'
                };
              };

              const filtraveis = ordemColunas
                .map((colId) => map.get(colId))
                .filter((col) => col && col.filtravel && !add.has(col.id) && add.add(col.id))
                .map(fmt);
              todas.forEach((col) => {
                if (col.filtravel && !add.has(col.id)) {
                  add.add(col.id);
                  filtraveis.push(fmt(col));
                }
              });

              const novaFb = window.FilterBarManager.criar(slotFb, {
                id: `fb-${schema.id}`,
                recolhivel: true,
                abertoInicial: schema.filtrosAberto || temFiltrosAplicados,
                valoresIniciais: state.filtrosAtivos || {},
                aplicarManual: false,
                campos: filtraveis,
                onChange: async (valores) => {
                  state.filtrosAtivos = valores;
                  const temAlgumFiltro = Object.values(valores || {}).some(
                    (v) => (typeof v === 'boolean' ? v === true : v !== '' && v !== null && v !== undefined)
                  );
                  const ehPaginadoServidor = Boolean(
                    state.filtroServidorAtivo ||
                    (state.limitePagina > 0 && state.totalRegistros > state.limitePagina)
                  );

                  if (state.pendenteCarga || ehPaginadoServidor) {
                    state.filtroServidorAtivo = temAlgumFiltro;
                    state.paginaAtual = 1;
                    await this.carregarDados(state.chavePai, !schema.mestreId, true);
                    return;
                  }

                  filtrarListaLocal();
                  aplicarOrdenacaoLocal();
                  state.registroAtivo = state.registros[0] || null;
                  await this.renderizar();
                  await this.notificarFilhas(state.registroAtivo ? state.registroAtivo[schema.chavePrimaria] : null, !schema.mestreId, false);
                }
              });

              novaFb?.sincronizarOrdem?.(ordemColunas);
            } else if (fbExistente) {
              fbExistente.sincronizarOrdem?.(ordemColunas);
              if (temFiltrosAplicados && typeof fbExistente.abrir === 'function') {
                fbExistente.abrir();
              }
            }
          }

          if (typeof ScreenBuilderEngine.opcoesGlobais.onTelaRenderizada === 'function') {
            ScreenBuilderEngine.opcoesGlobais.onTelaRenderizada(this, el.querySelector(`[data-toolbar-for="${schema.id}"]`));
          }
        }
      };
    }
  };
  window.ScreenBuilderEngine = ScreenBuilderEngine;
})(window);
