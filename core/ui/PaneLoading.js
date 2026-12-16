(function (global) {
    'use strict';

    let estiloInjetado = false;
    const registroPaineis = new Map();

    function injetarEstilos() {
        if (estiloInjetado) return;
        estiloInjetado = true;

        const style = document.createElement('style');
        style.textContent = `
            .nexus-pane-loader {
                position: absolute;
                left: 0;
                right: 0;
                bottom: 0;
                top: 0;
                z-index: 25;
                background: rgba(255, 255, 255, 0.85);
                backdrop-filter: blur(2px);
                -webkit-backdrop-filter: blur(2px);
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 8px;
                pointer-events: all;
            }
            :root[data-color-scheme="dark"] .nexus-pane-loader {
                background: rgba(15, 23, 42, 0.82);
            }
            /* No Tema Clássico, mantém o fundo original da grade sem sobrepor cor */
            :root[data-ui-theme="classico"] .nexus-pane-loader,
            :root[data-ui-theme="classico"][data-color-scheme="dark"] .nexus-pane-loader {
                background: transparent !important;
                backdrop-filter: none !important;
                -webkit-backdrop-filter: none !important;
            }
            .nexus-pane-spinner {
                width: 22px;
                height: 22px;
                border: 2.5px solid var(--erp-border, #cbd5e1);
                border-top-color: var(--erp-primary, #2563eb);
                border-radius: 50%;
                animation: nexus-spin 0.7s linear infinite;
            }
            .nexus-pane-loader-text {
                font-size: 0.78rem;
                font-weight: 600;
                color: var(--erp-text-muted, #334155);
                letter-spacing: 0.02em;
                text-align: center;
                padding: 0 12px;
            }
            @keyframes nexus-spin {
                to { transform: rotate(360deg); }
            }
        `;
        document.head.appendChild(style);
    }

    function resolverCorpoDaTela(alvo) {
        let painel = null;

        if (typeof alvo === 'string') {
            painel = document.querySelector(`[data-screen-id="${alvo}"]`);
        }

        if (!painel && alvo instanceof HTMLElement && alvo.id !== 'app-screen-container') {
            painel = alvo.closest('[data-screen-id], .nexus-master-pane, .nexus-slaves-pane, .nexus-node-block') || alvo;
        } else if (!painel && registroPaineis.has(alvo)) {
            const salvo = registroPaineis.get(alvo);
            if (salvo && document.body.contains(salvo)) painel = salvo;
        }

        if (!painel || painel.id === 'app-screen-container') return null;
        if (typeof alvo === 'string') registroPaineis.set(alvo, painel);

        return painel.querySelector(':scope > .nexus-pane-body') || painel;
    }

    const PaneLoading = {
        registrar(schemaId, elemento) {
            if (!schemaId || !(elemento instanceof HTMLElement)) return;
            const painel = elemento.closest('[data-screen-id], .nexus-master-pane, .nexus-slaves-pane') || elemento;
            if (painel.id !== 'app-screen-container') {
                registroPaineis.set(schemaId, painel);
            }
        },

        mostrar(alvo, mensagem = 'Sincronizando dados...') {
            injetarEstilos();
            const body = resolverCorpoDaTela(alvo);
            if (!body) return;

            if (getComputedStyle(body).position === 'static') {
                body.style.position = 'relative';
            }

            const chave = typeof alvo === 'string' ? alvo : 'local';
            let loader = body.querySelector(`:scope > .nexus-pane-loader[data-for="${chave}"]`);

            if (!loader) {
                loader = document.createElement('div');
                loader.className = 'nexus-pane-loader';
                loader.setAttribute('data-for', chave);
                loader.innerHTML = `
                    <div class="nexus-pane-spinner"></div>
                    <span class="nexus-pane-loader-text"></span>
                `;
                body.appendChild(loader);
            }

            const thead = body.querySelector('.nexus-table thead');
            const padTop = parseFloat(getComputedStyle(body).paddingTop) || 0;
            const offsetThead = thead ? (thead.offsetHeight + padTop) : 0;
            loader.style.top = `${offsetThead}px`;

            loader.querySelector('.nexus-pane-loader-text').textContent = mensagem;
        },

        ocultar(alvo) {
            const chave = typeof alvo === 'string' ? alvo : null;
            if (chave) {
                document.querySelectorAll(`.nexus-pane-loader[data-for="${chave}"]`).forEach((el) => el.remove());
            }
            const body = resolverCorpoDaTela(alvo);
            if (body) {
                body.querySelectorAll(':scope > .nexus-pane-loader').forEach((el) => el.remove());
            }
        }
    };

    global.NexusPaneLoading = PaneLoading;
})(window);
