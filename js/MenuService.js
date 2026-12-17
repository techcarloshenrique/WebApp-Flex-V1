/**
 * Nexus ERP - MenuService.js (v5.4)
 * Gerencia o carregamento hierárquico do menu via Supabase (pai_id + tipo_arvore),
 * cache offline Stale-While-Revalidate no localStorage e fallback no Menu.xml.
 * Padrão: JavaScript Vanilla (IIFE)
 */
(function (window) {
  'use strict';

  const CACHE_KEY = 'nexus_menu_tree_cache_v1';
  const CACHE_HASH_KEY = 'nexus_menu_tree_hash_v1';

  function _gerarHash(obj) {
    try {
      const str = JSON.stringify(obj);
      let hash = 0;
      for (let i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash) + str.charCodeAt(i);
        hash |= 0;
      }
      return String(hash);
    } catch {
      return '';
    }
  }

  function _normalizarRota(rota, chave) {
    const r = (rota || '').trim();
    if (r) return r.startsWith('#') ? r : `#${r}`;
    const c = (chave || '').trim();
    return c ? `#${c}` : '';
  }

  function _lerCacheLocal() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && Array.isArray(parsed.modulos)) ? parsed : null;
    } catch {
      return null;
    }
  }

  function _salvarCacheLocal(arvore) {
    try {
      const hashNovo = _gerarHash(arvore);
      const hashAntigo = localStorage.getItem(CACHE_HASH_KEY) || '';
      localStorage.setItem(CACHE_KEY, JSON.stringify(arvore));
      localStorage.setItem(CACHE_HASH_KEY, hashNovo);
      return hashNovo !== hashAntigo;
    } catch {
      return false;
    }
  }

  function _parseMenuXMLFallback(xmlString, metaPadrao = {}) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('[MenuService] Erro de sintaxe no Menu.xml de fallback.');
    }

    const root = doc.querySelector('Menu');
    const layoutAttr = (root?.getAttribute('layout') || metaPadrao.layout || 'sidebar').toLowerCase();
    const estrutura = {
      sistema: root?.getAttribute('sistema') || 'Nexus ERP',
      versao: root?.getAttribute('versao') || '5.4',
      telaPadrao: root?.getAttribute('telaPadrao') || metaPadrao.telaPadrao || 'alunos',
      layout: (layoutAttr === 'horizontal' || layoutAttr === 'topbar') ? 'topbar' : 'sidebar',
      modulos: [],
      itensMap: {}
    };

    const lerFilhos = (paiEl) => Array.from(paiEl.children).map((el) => {
      if (el.tagName === 'Separador') return { tipo: 'separador' };
      if (el.tagName !== 'Item') return null;

      const iconeTag = el.querySelector(':scope > Icone');
      const subitens = lerFilhos(el).filter(Boolean);
      const id = el.getAttribute('id') || '';
      const tipoArvoreAttr = (el.getAttribute('tipo_arvore') || '').toLowerCase();
      const ehGrupo = tipoArvoreAttr === 'grupo' || subitens.length > 0;
      const rota = ehGrupo ? '' : _normalizarRota(el.getAttribute('rota'), id);

      const item = {
        tipo: 'item',
        tipo_arvore: ehGrupo ? 'grupo' : 'item',
        id,
        rota,
        titulo: el.getAttribute('titulo') || '',
        subtitulo: el.getAttribute('subtitulo') || '',
        icone: iconeTag ? iconeTag.textContent.trim() : (el.getAttribute('icone') || '').trim(),
        badge: el.getAttribute('badge') || '',
        subitens
      };

      if (item.id && !ehGrupo) {
        estrutura.itensMap[item.id] = item;
        if (item.rota) estrutura.itensMap[item.rota] = item;
      }
      return item;
    }).filter(Boolean);

    root?.querySelectorAll('Modulo').forEach((modEl) => {
      const posicao = (modEl.getAttribute('posicao') || 'top').toLowerCase();
      estrutura.modulos.push({
        id: modEl.getAttribute('id') || '',
        titulo: posicao === 'bottom' ? '' : (modEl.getAttribute('titulo') || '').trim(),
        posicao,
        itens: lerFilhos(modEl)
      });
    });

    return estrutura;
  }
  const MenuService = {
    _opcoesAtuais: {},

    limparCache() {
      try {
        localStorage.removeItem(CACHE_KEY);
        localStorage.removeItem(CACHE_HASH_KEY);
      } catch (_) {}
    },

    construirArvoreDeRegistros(registros, meta = {}) {
      const ativos = (registros || []).filter((r) => r && r.ativo !== false);
      const mapa = new Map();
      const raizes = new Array();

      ativos.forEach((reg) => {
        const idNum = Number(reg.id);
        const supNum = reg.grupo_superior ? Number(reg.grupo_superior) : null;
        mapa.set(idNum, { ...reg, id: idNum, grupo_superior: supNum, _filhos: new Array() });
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

      const itensMap = {};

      const converterNo = (no) => {
        const nivelRaw = (no.nivel_arvore || '').toLowerCase().trim();
        if (nivelRaw === 'separador') {
          return { tipo: 'separador', id: no.chave || String(no.id) };
        }

        const subitens = (no._filhos || new Array()).map(converterNo).filter(Boolean);
        const ehGrupo = nivelRaw ? nivelRaw === 'grupo' : (subitens.length > 0 || !no.rota);
        const rota = ehGrupo ? '' : _normalizarRota(no.rota, no.chave);

        const item = {
          tipo: 'item',
          nivel_arvore: ehGrupo ? 'grupo' : 'item',
          id: no.chave || String(no.id),
          dbId: no.id,
          rota,
          titulo: no.nome_arvore || no.titulo || '',
          subtitulo: no.subtitulo || '',
          icone: (no.icone_svg || '').trim(),
          origem: no.origem || 'USUARIO',
          posicao: (no.posicao || 'top').toLowerCase(),
          badge: no.badge || '',
          subitens
        };


        if (item.id && !ehGrupo) {
          itensMap[item.id] = item;
          if (item.rota) itensMap[item.rota] = item;
        }

        return item;
      };

      const itensTop = new Array();
      const itensBottom = new Array();

      raizes.forEach((raiz) => {
        const convertido = converterNo(raiz);
        if (!convertido) return;
        if ((raiz.posicao || 'top').toLowerCase() === 'bottom') {
          itensBottom.push(convertido);
        } else {
          itensTop.push(convertido);
        }
      });

      const modulos = new Array();
      if (itensTop.length > 0) {
        modulos.push({ id: 'principal_top', titulo: 'Menu Principal', posicao: 'top', itens: itensTop });
      }
      if (itensBottom.length > 0) {
        modulos.push({ id: 'principal_bottom', titulo: '', posicao: 'bottom', itens: itensBottom });
      }

      const layoutCfg = (meta.layout || window.DataCatalog?.obterParametro?.('layout_menu') || 'sidebar').toLowerCase();
      const telaPadraoCfg = meta.telaPadrao || window.DataCatalog?.obterParametro?.('tela_padrao') || 'alunos';

      return {
        sistema: 'Nexus ERP',
        versao: '5.4',
        origemDados: 'supabase',
        layout: (layoutCfg === 'horizontal' || layoutCfg === 'topbar') ? 'topbar' : 'sidebar',
        telaPadrao: telaPadraoCfg,
        modulos,
        itensMap
      };
    },


    async _buscarDoSupabase(opcoes = {}) {
      if (!window.SupabaseDataService || typeof window.SupabaseDataService.buscar !== 'function') {
        throw new Error('[MenuService] SupabaseDataService indisponível.');
      }

      const schemaMenu = {
        id: 'sistema_menus',
        entidadeId: 'sistema_menus',
        tabela: 'sistema_menus',
        chavePrimaria: 'id',
        campoBuscaPrincipal: 'ordem',
        selectJoin: '*',
        campos: []
      };

      const registros = await window.SupabaseDataService.buscar(schemaMenu, null);
      if (!Array.isArray(registros) || registros.length === 0) {
        throw new Error('[MenuService] Nenhum registro ativo retornado de sistema_menus.');
      }

      return this.construirArvoreDeRegistros(registros, opcoes);
    },

    async _carregarFallbackXML(opcoes = {}) {
      const url = opcoes.menuUrl || 'Menu.xml';
      const resp = await fetch(url, { cache: 'no-cache' });
      if (!resp.ok) {
        throw new Error(`[MenuService] Falha ao carregar fallback ${url} (HTTP ${resp.status}).`);
      }
      const xml = await resp.text();
      return _parseMenuXMLFallback(xml, opcoes);
    },

    async revalidarAgora(forcarAtualizacao = false) {
      try {
        if (forcarAtualizacao) {
          this.limparCache();
        }
        const arvoreNova = await this._buscarDoSupabase(this._opcoesAtuais);
        const mudou = _salvarCacheLocal(arvoreNova);
        if (mudou || forcarAtualizacao) {
          if (typeof this._opcoesAtuais.onAtualizado === 'function') {
            await this._opcoesAtuais.onAtualizado(arvoreNova);
          }
          document.dispatchEvent(new CustomEvent('nexus:menu-updated', { detail: { menu: arvoreNova } }));
        }
        return arvoreNova;
      } catch (err) {
        console.warn('[MenuService] Falha na revalidação em segundo plano:', err.message || err);
        return null;
      }
    },

    async carregarMenu(opcoes = {}) {
      this._opcoesAtuais = { ...this._opcoesAtuais, ...opcoes };
      const cache = _lerCacheLocal();

      // Camada 1: Cache local imediato + SWR em segundo plano
      if (cache && cache.modulos.length > 0) {
        setTimeout(() => {
          this.revalidarAgora(false);
        }, 50);
        return cache;
      }

      // Camada 2: Consulta direta ao Supabase
      try {
        const arvore = await this._buscarDoSupabase(opcoes);
        _salvarCacheLocal(arvore);
        return arvore;
      } catch (errSupa) {
        console.warn('[MenuService] Usando fallback Menu.xml:', errSupa.message || errSupa);
      }

      // Camada 3: Fallback estático Menu.xml (apenas itens de sistema offline)
      const fallback = await this._carregarFallbackXML(opcoes);
      return fallback;
    }
  };

  window.MenuService = MenuService;
})(window);
