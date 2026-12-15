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
                background: rgba(255, 255, 255, 0.88);
                backdrop-filter: blur(1.5px);
                -webkit-backdrop-filter: blur(1.5px);
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 8px;
                pointer-events: all;
            }
            .nexus-pane-spinner {
                width: 22px;
                height: 22px;
                border: 2.5px solid #cbd5e1;
                border-top-color: #2563eb;
                border-radius: 50%;
                animation: nexus-spin 0.7s linear infinite;
            }
            .nexus-pane-loader-text {
                font-size: 0.78rem;
                font-weight: 600;
                color: #334155;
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

        if (alvo instanceof HTMLElement && alvo.id !== 'app-screen-container') {
            painel = alvo.closest('.nexus-master-pane, .nexus-slaves-pane, .nexus-node-block') || alvo;
        } else if (registroPaineis.has(alvo)) {
            const salvo = registroPaineis.get(alvo);
            if (salvo && document.body.contains(salvo)) painel = salvo;
        }

        if (!painel && typeof alvo === 'string') {
            painel = document.querySelector(`[data-screen-id="${alvo}"]`);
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
            const body = resolverCorpoDaTela(alvo);
            if (!body) return;

            const chave = typeof alvo === 'string' ? alvo : 'local';
            const loader = body.querySelector(`:scope > .nexus-pane-loader[data-for="${chave}"]`)
                || body.querySelector(':scope > .nexus-pane-loader');

            if (loader) loader.remove();
        }
    };

    global.NexusPaneLoading = PaneLoading;
})(window);