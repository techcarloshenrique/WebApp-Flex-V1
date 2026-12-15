/**
 * Nexus ERP - UserProfileManager v2.1
 * Auto-vincula a tela #meu_perfil mesmo sem chamada explícita no AppBootstrap.js,
 * renderizando o layout em dois cartões (Resumo/Avatar + Dados Pessoais/Senha).
 */
window.UserProfileManager = window.UserProfileManager || (() => {
  const AVATAR_PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="1.5"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>'
  );

  function injetarEstilos() {
    if (document.getElementById('nexus-user-profile-css')) return;
    const style = document.createElement('style');
    style.id = 'nexus-user-profile-css';
    style.textContent = `
      .nexus-profile-layout {
        display: grid;
        grid-template-columns: 300px 1fr;
        gap: 20px;
        padding: 16px;
        align-items: start;
      }
      @media (max-width: 860px) {
        .nexus-profile-layout {
          grid-template-columns: 1fr;
        }
      }
      .nexus-profile-card {
        background: var(--erp-surface, #ffffff);
        border: 1px solid var(--erp-border, #e2e8f0);
        border-radius: 10px;
        padding: 24px;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
      }
      .nexus-profile-aside {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
      }
      .nexus-profile-avatar-btn {
        position: relative;
        width: 112px;
        height: 112px;
        border-radius: 50%;
        padding: 3px;
        border: 3px solid var(--erp-primary, #2563eb);
        background: var(--erp-surface, #ffffff);
        cursor: pointer;
        overflow: hidden;
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      .nexus-profile-avatar-btn:hover {
        transform: scale(1.03);
        box-shadow: 0 6px 16px rgba(37, 99, 235, 0.22);
      }
      .nexus-profile-avatar-img {
        width: 100%;
        height: 100%;
        border-radius: 50%;
        object-fit: cover;
        display: block;
      }
      .nexus-profile-name {
        margin: 14px 0 6px;
        font-size: 17px;
        font-weight: 700;
        color: var(--erp-text, #0f172a);
      }
      .nexus-profile-role-pill {
        display: inline-block;
        padding: 3px 10px;
        border-radius: 6px;
        font-size: 11.5px;
        font-weight: 600;
        background: #dcfce7;
        color: #15803d;
      }
      .nexus-profile-photo-actions {
        display: flex;
        gap: 8px;
        margin-top: 16px;
      }
      .nexus-profile-btn {
        height: 34px;
        padding: 0 14px;
        border-radius: 6px;
        font-size: 12.5px;
        font-weight: 600;
        border: 1px solid var(--erp-border, #cbd5e1);
        background: var(--erp-surface, #ffffff);
        color: var(--erp-text, #1e293b);
        cursor: pointer;
        transition: background-color 0.15s ease, border-color 0.15s ease;
      }
      .nexus-profile-btn:hover {
        background: var(--erp-surface-alt, #f1f5f9);
      }
      .nexus-profile-btn--danger {
        background: #ef4444;
        border-color: #dc2626;
        color: #ffffff;
      }
      .nexus-profile-btn--danger:hover {
        background: #dc2626;
      }
      .nexus-profile-btn--primary {
        background: var(--erp-primary, #2563eb);
        border-color: var(--erp-primary, #2563eb);
        color: #ffffff;
        height: 38px;
        padding: 0 18px;
      }
      .nexus-profile-btn--primary:hover {
        background: #1d4ed8;
      }
      .nexus-profile-btn--secondary {
        height: 38px;
        padding: 0 16px;
      }
      .nexus-profile-meta {
        width: 100%;
        margin-top: 18px;
        padding-top: 16px;
        border-top: 1px solid var(--erp-border, #e2e8f0);
        text-align: left;
        font-size: 13px;
        color: var(--erp-text, #334155);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .nexus-profile-section-title {
        margin: 0 0 16px;
        font-size: 15px;
        font-weight: 700;
        color: var(--erp-text, #0f172a);
      }
      .nexus-profile-grid-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 14px;
      }
      @media (max-width: 640px) {
        .nexus-profile-grid-2 {
          grid-template-columns: 1fr;
        }
      }
      .nexus-profile-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-bottom: 14px;
      }
      .nexus-profile-field label {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--erp-muted, #475569);
      }
      .nexus-profile-field input {
        height: 38px;
        padding: 0 12px;
        border-radius: 6px;
        border: 1px solid var(--erp-border, #cbd5e1);
        background: var(--erp-surface, #ffffff);
        color: var(--erp-text, #0f172a);
        font-size: 13.5px;
        font-family: inherit;
        outline: none;
      }
      .nexus-profile-field input[readonly] {
        background: var(--erp-surface-alt, #f1f5f9);
        color: var(--erp-muted, #64748b);
        cursor: not-allowed;
      }
      .nexus-profile-field input:focus:not([readonly]) {
        border-color: var(--erp-primary, #2563eb);
        box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
      }
      .nexus-profile-divider {
        border: 0;
        border-top: 1px solid var(--erp-border, #e2e8f0);
        margin: 8px 0 18px;
      }
      .nexus-profile-footer {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
        margin-top: 10px;
      }
    `;
    document.head.appendChild(style);
  }

  function redimensionarImagemBase64(file, maxSize = 256, quality = 0.84) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let w = img.width;
          let h = img.height;

          if (w > h && w > maxSize) {
            h = Math.round((h * maxSize) / w);
            w = maxSize;
          } else if (h >= w && h > maxSize) {
            w = Math.round((w * maxSize) / h);
            h = maxSize;
          }

          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => reject(new Error('Falha ao processar a imagem selecionada.'));
        img.src = ev.target.result;
      };
      reader.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
      reader.readAsDataURL(file);
    });
  }

  function obterUsuarioBase(instancia, paneBody) {
    if (instancia?.state?.registroAtivo) return instancia.state.registroAtivo;
    if (window.USUARIO_ATUAL) return window.USUARIO_ATUAL;

    const formPadrao = paneBody?.querySelector('form[data-form-for="meu_perfil"]');
    if (formPadrao) {
      return Object.fromEntries(new FormData(formPadrao).entries());
    }
    return { login: '', nome: '', nivel_acesso: 'usuario', status: 'ativo', foto: '' };
  }

  function escaparHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function validarPayloadPerfil(payload) {
    const novaSenha = String(payload.nova_senha || '').trim();
    const confirmarSenha = String(payload.confirmar_senha || '').trim();

    if (!String(payload.nome || '').trim()) {
      return { valido: false, mensagem: 'O campo Nome Completo é obrigatório.' };
    }

    if (novaSenha || confirmarSenha) {
      if (novaSenha.length < 4) {
        return { valido: false, mensagem: 'A nova senha deve ter pelo menos 4 caracteres.' };
      }
      if (novaSenha !== confirmarSenha) {
        return { valido: false, mensagem: 'A confirmação da nova senha não confere.' };
      }
    }

    const limpo = {
      login: payload.login,
      nome: String(payload.nome).trim(),
      foto: String(payload.foto || '').trim()
    };

    if (novaSenha) {
      limpo.nova_senha = novaSenha;
    }

    return { valido: true, payload: limpo };
  }

  function renderizarCartoes(instancia, paneBody) {
    injetarEstilos();
    const dados = obterUsuarioBase(instancia, paneBody);
    const nivel = dados.nivel_acesso || dados.nivelAcesso || 'usuario';
    const status = dados.status || 'ativo';
    const fotoAtual = dados.foto || '';

    paneBody.innerHTML = `
      <form class="nexus-profile-layout" data-form-for="meu_perfil" data-profile-custom="1">
        <aside class="nexus-profile-card nexus-profile-aside">
          <button type="button" class="nexus-profile-avatar-btn" data-pick-photo title="Clique para alterar a foto">
            <img src="${escaparHtml(fotoAtual || AVATAR_PLACEHOLDER)}" alt="Foto de Perfil" class="nexus-profile-avatar-img" data-avatar-preview />
          </button>
          <div class="nexus-profile-name" data-aside-nome>${escaparHtml(dados.nome || dados.login || 'Usuário')}</div>
          <span class="nexus-profile-role-pill">${escaparHtml(nivel)}</span>

          <div class="nexus-profile-photo-actions">
            <button type="button" class="nexus-profile-btn" data-pick-photo>Escolher Foto</button>
            <button type="button" class="nexus-profile-btn nexus-profile-btn--danger" data-remove-photo>Remover</button>
          </div>
          <input type="file" accept="image/png,image/jpeg,image/webp" data-file-input hidden />

          <div class="nexus-profile-meta">
            <div><strong>Login:</strong> ${escaparHtml(dados.login)}</div>
            <div><strong>Status:</strong> ${escaparHtml(status)}</div>
          </div>
        </aside>

        <div class="nexus-profile-card">
          <h3 class="nexus-profile-section-title">Dados Pessoais</h3>
          <div class="nexus-profile-grid-2">
            <div class="nexus-profile-field">
              <label>Login (não editável)</label>
              <input type="text" name="login" value="${escaparHtml(dados.login)}" readonly />
            </div>
            <div class="nexus-profile-field">
              <label>Nome Completo *</label>
              <input type="text" name="nome" value="${escaparHtml(dados.nome)}" required />
            </div>
          </div>

          <div class="nexus-profile-field">
            <label>URL da Foto de Perfil (ou clique na imagem ao lado)</label>
            <input type="text" name="foto" value="${escaparHtml(fotoAtual)}" placeholder="https://... ou selecione uma imagem" />
          </div>

          <hr class="nexus-profile-divider" />

          <h3 class="nexus-profile-section-title">Alterar Senha (opcional)</h3>
          <div class="nexus-profile-grid-2">
            <div class="nexus-profile-field">
              <label>Nova Senha</label>
              <input type="password" name="nova_senha" placeholder="Deixe em branco para manter" autocomplete="new-password" />
            </div>
            <div class="nexus-profile-field">
              <label>Confirmar Nova Senha</label>
              <input type="password" name="confirmar_senha" placeholder="Repita a nova senha" autocomplete="new-password" />
            </div>
          </div>

          <div class="nexus-profile-footer">
            <button type="button" class="nexus-profile-btn nexus-profile-btn--secondary" data-restore-profile>Restaurar Dados</button>
            <button type="submit" class="nexus-profile-btn nexus-profile-btn--primary">Salvar Alterações</button>
          </div>
        </div>
      </form>
    `;

    const form = paneBody.querySelector('form');
    const previewImg = form.querySelector('[data-avatar-preview]');
    const inputFoto = form.querySelector('input[name="foto"]');
    const inputNome = form.querySelector('input[name="nome"]');
    const asideNome = form.querySelector('[data-aside-nome]');
    const fileInput = form.querySelector('[data-file-input]');

    previewImg.addEventListener('error', () => {
      previewImg.src = AVATAR_PLACEHOLDER;
    });

    inputNome.addEventListener('input', () => {
      asideNome.textContent = inputNome.value.trim() || dados.login || 'Usuário';
    });

    inputFoto.addEventListener('input', () => {
      const val = inputFoto.value.trim();
      previewImg.src = val || AVATAR_PLACEHOLDER;
    });

    form.querySelectorAll('[data-pick-photo]').forEach((btn) => {
      btn.addEventListener('click', () => fileInput.click());
    });

    form.querySelector('[data-remove-photo]').addEventListener('click', () => {
      inputFoto.value = '';
      previewImg.src = AVATAR_PLACEHOLDER;
    });

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const base64 = await redimensionarImagemBase64(file, 256, 0.84);
        inputFoto.value = base64;
        previewImg.src = base64;
      } catch (err) {
        alert(err.message);
      } finally {
        fileInput.value = '';
      }
    });

    form.querySelector('[data-restore-profile]').addEventListener('click', () => {
      renderizarCartoes(instancia, paneBody);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const bruto = Object.fromEntries(new FormData(form).entries());
      const validacao = validarPayloadPerfil(bruto);
      if (!validacao.valido) {
        alert(validacao.mensagem);
        return;
      }

      if (typeof window.ScreenBuilderEngine?.opcoesGlobais?.onSalvar === 'function') {
        await window.ScreenBuilderEngine.opcoesGlobais.onSalvar(
          instancia?.schema || { id: 'meu_perfil', entidadeId: 'meu_perfil', tabela: 'usuarios', chavePrimaria: 'login' },
          validacao.payload,
          null
        );
      }

      const atualizado = { ...dados, nome: validacao.payload.nome, foto: validacao.payload.foto };
      if (instancia?.state) {
        instancia.state.registroAtivo = atualizado;
      }
      if (window.USUARIO_ATUAL) {
        Object.assign(window.USUARIO_ATUAL, atualizado);
      }
      renderizarCartoes(instancia, paneBody);
    });
  }

  function vincularNaTela(instancia, container) {
    const inst = instancia || window.ScreenBuilderEngine?.instancias?.meu_perfil;
    const raiz = container?.closest?.('[data-screen-id="meu_perfil"]')
      || document.querySelector('[data-screen-id="meu_perfil"]');
    if (!raiz) return;

    const paneBody = raiz.querySelector('.nexus-pane-body');
    if (!paneBody || paneBody.querySelector('[data-profile-custom="1"]')) return;

    renderizarCartoes(inst, paneBody);
  }

  function iniciarAutoObserver() {
    const tentarVincular = () => {
      const raiz = document.querySelector('[data-screen-id="meu_perfil"]');
      if (raiz && !raiz.querySelector('[data-profile-custom="1"]')) {
        vincularNaTela(window.ScreenBuilderEngine?.instancias?.meu_perfil, raiz);
      }
    };

    if (document.body) {
      const obs = new MutationObserver(tentarVincular);
      obs.observe(document.body, { childList: true, subtree: true });
      tentarVincular();
    } else {
      document.addEventListener('DOMContentLoaded', iniciarAutoObserver, { once: true });
    }
  }

  iniciarAutoObserver();

  return {
    vincularNaTela,
    validarPayloadPerfil,
    redimensionarImagemBase64
  };
})();
