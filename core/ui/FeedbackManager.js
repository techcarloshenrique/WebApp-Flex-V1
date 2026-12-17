(function (window) {
  'use strict';

  let contadorRequisicoes = 0;
  let timerExibicao = null;

  function _esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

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
        .nexus-fb-modal-backdrop { position:fixed; inset:0; background:rgba(15,23,42,0.58); backdrop-filter:blur(3px); z-index:99999; display:flex; align-items:center; justify-content:center; padding:16px; }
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
        .nexus-err-overlay { position:fixed; inset:0; background:rgba(15,23,42,0.65); backdrop-filter:blur(3px); z-index:100001; display:flex; align-items:center; justify-content:center; padding:20px; }
        .nexus-err-card { background:#fff; color:#1e293b; width:100%; max-width:740px; max-height:90vh; display:flex; flex-direction:column; border-radius:10px; box-shadow:0 25px 50px -12px rgba(0,0,0,0.35); border:1px solid #e2e8f0; overflow:hidden; font-family:inherit; }
        .nexus-err-header { padding:20px 24px 16px; border-bottom:1px solid #e2e8f0; background:#fff; }
        .nexus-err-badge { display:inline-block; background:#dc2626; color:#fff; font-size:11px; font-weight:700; letter-spacing:0.04em; text-transform:uppercase; padding:3px 8px; border-radius:4px; margin-bottom:8px; }
        .nexus-err-header h2 { margin:0 0 4px; font-size:20px; font-weight:700; color:#0f172a; }
        .nexus-err-header p { margin:0; font-size:13px; color:#475569; }
        .nexus-err-body { padding:16px 24px; overflow-y:auto; display:flex; flex-direction:column; gap:12px; }
        .nexus-err-meta { display:flex; flex-wrap:wrap; gap:16px; font-size:13px; color:#334155; background:#f8fafc; padding:10px 14px; border-radius:6px; border:1px solid #e2e8f0; }
        .nexus-err-box { padding:12px 14px; border-radius:6px; font-size:13px; line-height:1.5; }
        .nexus-err-box strong { display:block; margin-bottom:4px; font-size:13px; }
        .nexus-err-box.is-danger { background:#fef2f2; border:1px solid #fecaca; color:#7f1d1d; }
        .nexus-err-box.is-hint { background:#eff6ff; border:1px solid #bfdbfe; color:#1e3a8a; }
        .nexus-err-viewer { border:1px solid #1e293b; border-radius:6px; overflow:hidden; background:#0f172a; color:#e2e8f0; }
        .nexus-err-viewer-title { padding:8px 12px; background:#1e293b; font-size:12px; font-weight:600; color:#cbd5e1; }
        .nexus-err-viewer pre { margin:0; padding:12px; font-size:12px; line-height:1.45; font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace; overflow-x:auto; max-height:220px; white-space:pre-wrap; word-break:break-word; }
        .nexus-err-footer { padding:12px 24px; background:#f8fafc; border-top:1px solid #e2e8f0; display:flex; justify-content:flex-end; gap:8px; }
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
      <div class="nexus-fb-toast-title">${_esc(titulo)}</div>
      ${mensagem ? `<div class="nexus-fb-toast-msg">${_esc(mensagem)}</div>` : ''}
    `;
    wrap.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 3500);
  }
  function diagnosticarErroTecnico(info) {
    const code = String(info.codigo || '').toUpperCase();
    const msg = String(info.mensagem || '').toLowerCase();

    if (code === '22P02' || msg.includes('invalid input syntax')) {
      return 'Tipo de dado incompatível enviado ao banco (ex.: texto enviado para um campo numérico/ID ou data mal formatada). Verifique os campos selecionados.';
    }
    if (code === '23505' || msg.includes('duplicate key') || msg.includes('unique constraint')) {
      return 'Já existe um registro cadastrado com este mesmo identificador ou chave única. Altere o valor duplicado e tente novamente.';
    }
    if (code === '23503' || msg.includes('foreign key constraint')) {
      return 'Violação de integridade referencial: o registro está vinculado a outros dados ou referencia um item pai inexistente.';
    }
    if (code === '23502' || msg.includes('null value in column')) {
      return 'Um campo obrigatório no banco de dados foi enviado vazio (NULL). Preencha todos os campos obrigatórios antes de salvar.';
    }
    if (code === '23514' || msg.includes('check constraint')) {
      return 'O valor informado não atende às regras de validação (CHECK) definidas na tabela do banco de dados.';
    }
    if (code === '42501' || msg.includes('row-level security') || msg.includes('permission denied')) {
      return 'Permissão negada pelas políticas de segurança (RLS) do Supabase ou perfil de acesso insuficiente para esta operação.';
    }
    if (code === 'P0001' || msg.includes('operação bloqueada')) {
      return 'Uma regra de proteção (Trigger) do banco de dados bloqueou esta alteração ou exclusão.';
    }
    if (msg.includes('failed to fetch') || msg.includes('networkerror')) {
      return 'Falha de comunicação com o servidor Supabase. Verifique sua conexão com a internet e tente novamente.';
    }
    if (code === 'PGRST200' || msg.includes('could not find a relationship')) {
      return 'Relacionamento (Foreign Key) não encontrado entre as tabelas no Supabase ou cache do PostgREST desatualizado. Verifique as FKs no banco e execute NOTIFY pgrst, \'reload schema\'.';
    }

    return info.hint || 'Verifique os detalhes técnicos e os dados enviados no quadro abaixo para identificar a causa da falha.';
  }

  function extrairInformacoesErro(erroOuMensagem, contextoExtra = {}) {
    const ehObj = erroOuMensagem && typeof erroOuMensagem === 'object';
    const ctx = { ...(ehObj ? erroOuMensagem._nexusContext : {}), ...(contextoExtra || {}) };

    const mensagem = ehObj
      ? (erroOuMensagem.message || erroOuMensagem.error_description || erroOuMensagem.msg || 'Erro inesperado na execução.')
      : String(erroOuMensagem || 'Erro inesperado na execução.');

    const codigo = ehObj ? (erroOuMensagem.code || erroOuMensagem.status || erroOuMensagem.statusCode || '') : '';
    const details = ehObj ? (erroOuMensagem.details || '') : '';
    const hint = ehObj ? (erroOuMensagem.hint || '') : '';
    const stack = ehObj && erroOuMensagem.stack ? String(erroOuMensagem.stack) : '';

    const blocosTecnicos = new Array();
    if (details) blocosTecnicos.push(`Detalhes do Banco:\n${details}`);
    if (hint) blocosTecnicos.push(`Sugestão (Hint):\n${hint}`);
    if (ctx.payload) {
      try {
        blocosTecnicos.push(`Payload Enviado:\n${JSON.stringify(ctx.payload, null, 2)}`);
      } catch (_) {}
    }
    if (ehObj) {
      try {
        const bruto = JSON.stringify(erroOuMensagem, Object.getOwnPropertyNames(erroOuMensagem), 2);
        if (bruto && bruto !== '{}') blocosTecnicos.push(`Objeto de Erro Completo:\n${bruto}`);
      } catch (_) {}
    }
    if (stack && !blocosTecnicos.some((b) => b.includes(stack.slice(0, 40)))) {
      blocosTecnicos.push(`Stack Trace:\n${stack}`);
    }

    return {
      mensagem,
      codigo,
      details,
      hint,
      tela: ctx.tela || document.getElementById('tela-titulo')?.textContent || window.location.hash || 'Sistema',
      tabela: ctx.tabela || '',
      operacao: ctx.operacao || '',
      horario: new Date().toLocaleString('pt-BR'),
      detalhesCompletos: blocosTecnicos.join('\n\n')
    };
  }

  function exibirModalErro(titulo = 'Falha na Operação', erroOuMensagem = '', contextoExtra = {}) {
    garantirCssExterno();
    document.getElementById('nexus-error-detail-overlay')?.remove();

    const info = extrairInformacoesErro(erroOuMensagem, contextoExtra);
    const dica = diagnosticarErroTecnico(info);

    const overlay = document.createElement('div');
    overlay.id = 'nexus-error-detail-overlay';
    overlay.className = 'nexus-err-overlay';
    overlay.innerHTML = `
      <div class="nexus-err-card" role="dialog" aria-modal="true">
        <header class="nexus-err-header">
          <div class="nexus-err-badge">ERRO DE EXECUÇÃO${info.codigo ? ` • CÓDIGO ${_esc(info.codigo)}` : ''}</div>
          <h2>${_esc(titulo)}</h2>
          <p>A operação não pôde ser concluída. Analise o diagnóstico técnico abaixo antes de tentar novamente.</p>
        </header>

        <div class="nexus-err-body">
          <div class="nexus-err-meta">
            <div><strong>Tela / Contexto:</strong> ${_esc(info.tela)}</div>
            ${info.tabela ? `<div><strong>Tabela:</strong> ${_esc(info.tabela)}</div>` : ''}
            ${info.operacao ? `<div><strong>Operação:</strong> ${_esc(info.operacao)}</div>` : ''}
            <div><strong>Horário:</strong> ${_esc(info.horario)}</div>
          </div>

          <div class="nexus-err-box is-danger">
            <strong>Mensagem Técnica do Erro:</strong>
            <div>${_esc(info.mensagem)}</div>
          </div>

          <div class="nexus-err-box is-hint">
            <strong>💡 Diagnóstico Provável:</strong>
            <div>${_esc(dica)}</div>
          </div>

          ${info.detalhesCompletos ? `
            <div class="nexus-err-viewer">
              <div class="nexus-err-viewer-title">Detalhes Técnicos e Payload (${_esc(info.tabela || info.tela)})</div>
              <pre>${_esc(info.detalhesCompletos)}</pre>
            </div>
          ` : ''}
        </div>

        <footer class="nexus-err-footer">
          <button type="button" class="nexus-fb-btn" id="btn-err-copiar">Copiar Diagnóstico</button>
          <button type="button" class="nexus-fb-btn nexus-fb-btn--danger" id="btn-err-fechar">Fechar (Esc)</button>
        </footer>
      </div>
    `;

    const fechar = () => {
      document.removeEventListener('keydown', onKeyDown);
      overlay.remove();
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar();
      }
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest('#btn-err-fechar')) fechar();
    });

    overlay.querySelector('#btn-err-copiar')?.addEventListener('click', () => {
      const relatorio = [
        `[Nexus ERP - Diagnóstico de Erro]`,
        `Título: ${titulo}`,
        `Tela: ${info.tela}`,
        info.tabela ? `Tabela: ${info.tabela}` : null,
        info.operacao ? `Operação: ${info.operacao}` : null,
        info.codigo ? `Código: ${info.codigo}` : null,
        `Horário: ${info.horario}`,
        `Erro: ${info.mensagem}`,
        `Diagnóstico: ${dica}`,
        info.detalhesCompletos ? `\n--- Detalhes Técnicos ---\n${info.detalhesCompletos}` : null
      ].filter(Boolean).join('\n');

      navigator.clipboard?.writeText(relatorio);
      const btn = overlay.querySelector('#btn-err-copiar');
      if (btn) btn.textContent = 'Diagnóstico Copiado!';
    });

    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(overlay);
    overlay.querySelector('#btn-err-fechar')?.focus();
  }

  function confirmarModal({ titulo = 'Confirmação', mensagem = 'Deseja continuar?', textoConfirmar = 'Confirmar', textoCancelar = 'Cancelar' } = {}) {
    garantirCssExterno();
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'nexus-fb-modal-backdrop';
      overlay.innerHTML = `
        <div class="nexus-fb-modal-card" role="dialog" aria-modal="true">
          <div class="nexus-fb-modal-header">${_esc(titulo)}</div>
          <div class="nexus-fb-modal-body">${_esc(mensagem)}</div>
          <div class="nexus-fb-modal-footer">
            <button type="button" class="nexus-fb-btn" data-action="cancel">${_esc(textoCancelar)}</button>
            <button type="button" class="nexus-fb-btn nexus-fb-btn--danger" data-action="confirm">${_esc(textoConfirmar)}</button>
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

    let ignorandoConsoleError = false;

  function formatarArgumentosConsole(args) {
    let objetoErro = null;
    const partesTexto = [];

    for (const arg of args) {
      if (arg instanceof Error) {
        if (!objetoErro) objetoErro = arg;
        partesTexto.push(arg.message || String(arg));
      } else if (arg && typeof arg === 'object') {
        if (!objetoErro && (arg.message || arg.code || arg.details)) {
          objetoErro = arg;
        }
        try {
          partesTexto.push(JSON.stringify(arg, null, 2));
        } catch (_) {
          partesTexto.push(String(arg));
        }
      } else {
        partesTexto.push(String(arg));
      }
    }

    return {
      objetoErro,
      mensagemResumo: partesTexto.join(' ').trim() || 'Erro registrado via console.error().',
      argumentosBrutos: partesTexto.join('\n')
    };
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
    erro: (titulo, erroOuMensagem, contextoExtra) => {
      if (erroOuMensagem && typeof erroOuMensagem === 'object') {
        erroOuMensagem._nexusExibido = true;
      }
      exibirModalErro(titulo, erroOuMensagem, contextoExtra);
    },
    aviso: (titulo, mensagem) => exibirToast('warning', titulo, mensagem)
  });

  window.NexusFeedback = window.NexusFeedback || {
    toast: (msg, tipo = 'info') => (tipo === 'error' ? exibirModalErro('Atenção', msg) : exibirToast(tipo, msg))
  };

  // Intercepta chamadas diretas a console.error()
  const consoleErrorOriginal = console.error;
  console.error = function (...args) {
    consoleErrorOriginal.apply(console, args);

    if (ignorandoConsoleError) return;

    // Evita reabrir o modal se o erro já foi marcado como exibido pelo sistema
    const jaExibido = args.some((a) => a && typeof a === 'object' && a._nexusExibido);
    if (jaExibido) return;

    try {
      ignorandoConsoleError = true;
      const { objetoErro, mensagemResumo, argumentosBrutos } = formatarArgumentosConsole(args);

      if (objetoErro && typeof objetoErro === 'object') {
        objetoErro._nexusExibido = true;
      }

      const alvoErro = objetoErro || new Error(mensagemResumo);
      alvoErro._nexusContext = {
        ...(alvoErro._nexusContext || {}),
        operacao: 'Console (console.error)',
        payload: args.length > 1 ? argumentosBrutos : undefined
      };

      exibirModalErro('Erro Registrado no Console', alvoErro);
    } finally {
      ignorandoConsoleError = false;
    }
  };

  // Captura global de Promises rejeitadas sem catch
  window.addEventListener('unhandledrejection', (event) => {
    const motivo = event.reason;
    if (motivo && typeof motivo === 'object' && motivo._nexusExibido) {
      return;
    }
    if (motivo && typeof motivo === 'object') {
      motivo._nexusExibido = true;
    }

    exibirModalErro('Erro Assíncrono Não Tratado', motivo || 'Promise rejeitada sem detalhes.', {
      operacao: 'Promise (unhandledrejection)'
    });
  });

  // Captura global de exceções síncronas em tempo de execução
  window.addEventListener('error', (event) => {
    if (!event || !event.message) return;
    if (event.error && typeof event.error === 'object' && event.error._nexusExibido) {
      return;
    }
    if (!event.error && event.target && event.target !== window) return;

    if (event.error && typeof event.error === 'object') {
      event.error._nexusExibido = true;
    }

    const localErro = event.filename
      ? `${event.filename.split('/').pop()}:${event.lineno || '?'}:${event.colno || '?'}`
      : 'Script em execução';

    exibirModalErro('Erro de Execução JavaScript', event.error || event.message, {
      operacao: `Runtime (${localErro})`
    });
  });

})(window);
