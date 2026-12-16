(function (window) {
  'use strict';

  const STORAGE_UI_KEY = 'nexus_ui_theme';
  const STORAGE_COLOR_KEY = 'nexus_color_scheme';
  const UI_TEMAS_VALIDOS = ['classico', 'moderno'];
  const COLOR_SCHEMES_VALIDOS = ['light', 'dark'];

  const ThemeManager = {
    iniciar() {
      const uiSalvo = localStorage.getItem(STORAGE_UI_KEY);
      const colorSalvo = localStorage.getItem(STORAGE_COLOR_KEY);

      const uiInicial = UI_TEMAS_VALIDOS.includes(uiSalvo) ? uiSalvo : 'classico';
      const colorInicial = COLOR_SCHEMES_VALIDOS.includes(colorSalvo) ? colorSalvo : 'light';

      this.aplicarLayout(uiInicial, false);
      this.aplicarEsquemaCor(colorInicial, false);
    },

    obterLayoutAtual() {
      return document.documentElement.getAttribute('data-ui-theme') || 'classico';
    },

    obterEsquemaCorAtual() {
      return document.documentElement.getAttribute('data-color-scheme') || 'light';
    },

    aplicarLayout(tema, persistir = true) {
      if (!UI_TEMAS_VALIDOS.includes(tema)) return;
      document.documentElement.setAttribute('data-ui-theme', tema);
      if (persistir) localStorage.setItem(STORAGE_UI_KEY, tema);
      this._emitirEvento();
    },

    alternarLayout() {
      const proximo = this.obterLayoutAtual() === 'classico' ? 'moderno' : 'classico';
      this.aplicarLayout(proximo, true);
      return proximo;
    },

    aplicarEsquemaCor(esquema, persistir = true) {
      if (!COLOR_SCHEMES_VALIDOS.includes(esquema)) return;
      document.documentElement.setAttribute('data-color-scheme', esquema);
      if (persistir) localStorage.setItem(STORAGE_COLOR_KEY, esquema);
      this._emitirEvento();
    },

    alternarEsquemaCor() {
      const proximo = this.obterEsquemaCorAtual() === 'light' ? 'dark' : 'light';
      this.aplicarEsquemaCor(proximo, true);
      return proximo;
    },

    _emitirEvento() {
      const layout = this.obterLayoutAtual();
      const esquema = this.obterEsquemaCorAtual();
      atualizarControlesUI(layout, esquema);
      document.dispatchEvent(new CustomEvent('nexus:theme-changed', {
        detail: { tema: layout, layout, esquema }
      }));
    }
  };

  function atualizarControlesUI(layout, esquema) {
    const btnLayout = document.getElementById('btn-toggle-ui-theme');
    if (btnLayout) {
      btnLayout.textContent = layout === 'classico'
        ? 'Visual: Clássico (.NET)'
        : 'Visual: Moderno';
    }

    const btnColor = document.getElementById('btn-toggle-color-scheme');
    if (btnColor) {
      const isDark = esquema === 'dark';
      btnColor.setAttribute('aria-pressed', String(isDark));
      btnColor.title = isDark ? 'Alternar para Modo Claro (Light)' : 'Alternar para Modo Escuro (Dark)';
      btnColor.innerHTML = isDark
        ? '<span class="nexus-scheme-icon" aria-hidden="true">☀</span><span class="nexus-scheme-label">Light</span>'
        : '<span class="nexus-scheme-icon" aria-hidden="true">☾</span><span class="nexus-scheme-label">Dark</span>';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    atualizarControlesUI(ThemeManager.obterLayoutAtual(), ThemeManager.obterEsquemaCorAtual());

    document.getElementById('btn-toggle-ui-theme')?.addEventListener('click', () => {
      ThemeManager.alternarLayout();
    });

    document.getElementById('btn-toggle-color-scheme')?.addEventListener('click', () => {
      ThemeManager.alternarEsquemaCor();
    });
  });

  ThemeManager.iniciar();
  window.ThemeManager = ThemeManager;
})(window);
