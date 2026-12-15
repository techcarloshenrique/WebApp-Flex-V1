(function (window) {
  'use strict';

  let contadorRequisicoes = 0;
  let timerExibicao = null;

  function garantirCssExterno() {
    if (!document.getElementById('nexus-feedback-css')) {
      const link = document.createElement('link');
      link.id = 'nexus-feedback-css';
      link.rel = 'stylesheet';
      link.href = 'assets/css/nexus-feedback.css';
      document.head.appendChild(link);
    }

    if (!document.getElementById('nexus-feedback-modal-css')) {
      const style = document.createElement('style');
      style.id = 'nexus-feedback-modal-css';
      style.textContent = `
        .nexus-fb-modal-backdrop { position:fixed; inset:0; background:rgba(15,23,42,0.55); backdrop-filter:blur(3px); z-index:99999; display:flex; align-items:center; justify-content:center; padding:16px; }
        .nexus-fb-modal-card { background:#fff; color:#1e293b; width:100%; max-width:420px; border-radius:8px; box-shadow:0 20px 25px -5px rgba(0,0,0,0.2); border:1px solid #e2e8f0; overflow:hidden; font-family:inherit; }
        .nexus-fb-modal-header { padding:16px 20px 8px; font-weight:600; font-size:16px; color:#0f172a; }
        .nexus-fb-modal-body { padding:4px 20px 20px; font-size:14px; color:#475569; line-height:1.5; }
        .nexus-fb-modal-footer { padding:12px 20px; background:#f8fafc; border-top:1px solid #e2e8f0; display:flex; justify-content:flex-end; gap:8px; }
        .nexus-fb-btn { padding:8px 14px; border-radius:6px; font-size:13px; font-weight:500; cursor:pointer; border:1px solid #cbd5e1; background:#fff; color:#334155; }
        .nexus-fb-btn:hover { background:#f1f5f9; }
        .nexus-fb-btn--danger { background:#dc2626; border-color:#dc2626; color:#fff; }
        .nexus-fb-btn--danger:hover { background:#b91c1c; }
        .nexus-fb-toast-wrap { position:fixed; top:16px; right:16px; z-index:100000; display:flex; flex-direction:column; gap:8px; pointer-events:none; }
        .nexus-fb-toast { pointer-events:auto; min-width:280px; max-width:380px; background:#fff; border-left:4px solid #2563eb; border-radius:6px; padding:12px 16px; box-shadow:0 10px 15px -3px rgba(0,0,0,0.12); border-top:1px solid #e2e8f0; border-right:1px solid #e2e8f0; border-bottom:1px solid #e2e8f0; }
        .nexus-fb-toast.is-success { border-left-color:#16a34a; }
        .nexus-fb-toast.is-error { border-left-color:#dc2626; }
        .nexus-fb-toast.is-warning { border-left-color:#d97706; }
        .nexus-fb-toast-title { font-weight:600; font-size:13px; color:#0f172a; margin-bottom:2px; }
        .nexus-fb-toast-msg { font-size:12px; color:#475569; }
      `;
      document.head.appendChild(style);
    }
  }

  function garantirElementosDOM() {
    garantirCssExterno();

    if (!document.getElementById('nexus-top-loader')) {
      const topBar = document.createElement('div');
      topBar.id = 'nexus-top-loader';
      topBar.className = 'nexus-top-loader';
      document.body.appendChild(topBar);
    }

    if (!document.getElementById('nexus-loading-backdrop')) {
      const backdrop = document.createElement('div');
      backdrop.id = 'nexus-loading-backdrop';
      backdrop.className = 'nexus-loading-backdrop';
      backdrop.innerHTML = `
        <div class="nexus-loading-card" role="status" aria-live="polite">
          <div class="nexus-modern-spinner"></div>
          <p class="nexus-loading-title" id="nexus-loading-title">Carregando dados...</p>
          <p class="nexus-loading-sub" id="nexus-loading-sub">Aguarde um instante</p>
        </div>
      `;
      document.body.appendChild(backdrop);
    }
  }

  function mostrarLoading(titulo = 'Carregando dados...', subtitulo = 'Sincronizando com o servidor') {
    garantirElementosDOM();
    contadorRequisicoes++;

    const topBar = document.getElementById('nexus-top-loader');
    const backdrop = document.getElementById('nexus-loading-backdrop');
    const titleEl = document.getElementById('nexus-loading-title');
    const subEl = document.getElementById('nexus-loading-sub');

    if (titleEl) titleEl.textContent = titulo;
    if (subEl) subEl.textContent = subtitulo;

    topBar?.classList.add('is-active');

    clearTimeout(timerExibicao);
    timerExibicao = setTimeout(() => {
      if (contadorRequisicoes > 0) {
        backdrop?.classList.add('is-visible');
      }
    }, 180);
  }

  function ocultarLoading(forcar = false) {
    contadorRequisicoes = forcar ? 0 : Math.max(0, contadorRequisicoes - 1);
    if (contadorRequisicoes > 0) return;

    clearTimeout(timerExibicao);
    document.getElementById('nexus-top-loader')?.classList.remove('is-active');
    document.getElementById('nexus-loading-backdrop')?.classList.remove('is-visible');
  }
  function exibirToast(tipo, titulo, mensagem = '') {
    garantirCssExterno();
    let wrap = document.getElementById('nexus-fb-toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'nexus-fb-toast-wrap';
      wrap.className = 'nexus-fb-toast-wrap';
      document.body.appendChild(wrap);
    }

    const toast = document.createElement('div');
    toast.className = `nexus-fb-toast is-${tipo}`;
    toast.innerHTML = `
      <div class="nexus-fb-toast-title">${titulo}</div>
      ${mensagem ? `<div class="nexus-fb-toast-msg">${mensagem}</div>` : ''}
    `;
    wrap.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3500);
  }

  function confirmarModal({ titulo = 'Confirmação', mensagem = 'Deseja continuar?', textoConfirmar = 'Confirmar', textoCancelar = 'Cancelar' } = {}) {
    garantirCssExterno();
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'nexus-fb-modal-backdrop';
      overlay.innerHTML = `
        <div class="nexus-fb-modal-card" role="dialog" aria-modal="true">
          <div class="nexus-fb-modal-header">${titulo}</div>
          <div class="nexus-fb-modal-body">${mensagem}</div>
          <div class="nexus-fb-modal-footer">
            <button type="button" class="nexus-fb-btn" data-action="cancel">${textoCancelar}</button>
            <button type="button" class="nexus-fb-btn nexus-fb-btn--danger" data-action="confirm">${textoConfirmar}</button>
          </div>
        </div>
      `;

      const fechar = (resultado) => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        resolve(resultado);
      };

      const onKeyDown = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); fechar(false); }
        if (e.key === 'Enter') { e.preventDefault(); fechar(true); }
      };

      overlay.addEventListener('click', (e) => {
        if (e.target === overlay || e.target.closest('[data-action="cancel"]')) fechar(false);
        if (e.target.closest('[data-action="confirm"]')) fechar(true);
      });

      document.addEventListener('keydown', onKeyDown);
      document.body.appendChild(overlay);
      overlay.querySelector('[data-action="confirm"]')?.focus();
    });
  }

  window.FeedbackManager = Object.assign(window.FeedbackManager || {}, {
    showLoading: mostrarLoading,
    hideLoading: ocultarLoading,
    loading(ativo, titulo, subtitulo) {
      if (ativo) mostrarLoading(titulo, subtitulo);
      else ocultarLoading();
    },
    confirmar: confirmarModal,
    sucesso: (titulo, mensagem) => exibirToast('success', titulo, mensagem),
    erro: (titulo, mensagem) => exibirToast('error', titulo, mensagem),
    aviso: (titulo, mensagem) => exibirToast('warning', titulo, mensagem)
  });

  window.NexusFeedback = window.NexusFeedback || {
    toast: (msg, tipo = 'info') => exibirToast(tipo, msg)
  };
})(window);
