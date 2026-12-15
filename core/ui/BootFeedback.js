(function (global) {
    'use strict';

    const ETAPAS_ERP = [
        { pct: 20, titulo: 'Carregando metadados XML...', sub: 'Menu.xml • Catalogo.xml • Toolbar.xml' },
        { pct: 45, titulo: 'Mapeando dicionário de dados...', sub: 'DataCatalog & relações mestre-detalhe' },
        { pct: 75, titulo: 'Sincronizando base Supabase...', sub: 'Verificando sessão e esquemas ativos' },
        { pct: 100, titulo: 'Ambiente operacional pronto', sub: 'Nexus ERP • Gestão Escolar' }
    ];

    const BootFeedback = {
        elOverlay: null,
        elBar: null,
        elTitulo: null,
        elSub: null,

        iniciar() {
            if (document.getElementById('nexus-boot-overlay')) return;

            const style = document.createElement('style');
            style.textContent = `
                #nexus-boot-overlay {
                    position: fixed; inset: 0; z-index: 99999;
                    background: #0f1115; color: #e2e8f0;
                    display: flex; flex-direction: column;
                    align-items: center; justify-content: center;
                    font-family: system-ui, -apple-system, sans-serif;
                    transition: opacity 0.25s ease;
                }
                .nexus-boot-box { width: 340px; border: 1px solid #262a33; background: #161920; padding: 24px; }
                .nexus-boot-brand { font-size: 13px; font-weight: 700; letter-spacing: 1.5px; color: #d4ff00; text-transform: uppercase; margin-bottom: 14px; }
                .nexus-boot-title { font-size: 14px; font-weight: 500; color: #f8fafc; margin-bottom: 4px; }
                .nexus-boot-sub { font-size: 11px; color: #94a3b8; margin-bottom: 16px; min-height: 15px; }
                .nexus-boot-track { width: 100%; height: 3px; background: #262a33; overflow: hidden; }
                .nexus-boot-fill { height: 100%; width: 5%; background: #d4ff00; transition: width 0.25s ease; }
            `;
            document.head.appendChild(style);

            const div = document.createElement('div');
            div.id = 'nexus-boot-overlay';
            div.innerHTML = `
                <div class="nexus-boot-box">
                    <div class="nexus-boot-brand">NEXUS ERP</div>
                    <div class="nexus-boot-title" id="nb-title">Preparando workspace...</div>
                    <div class="nexus-boot-sub" id="nb-sub">Iniciando motores declarativos</div>
                    <div class="nexus-boot-track"><div class="nexus-boot-fill" id="nb-fill"></div></div>
                </div>
            `;
            document.body.appendChild(div);

            this.elOverlay = div;
            this.elBar = div.querySelector('#nb-fill');
            this.elTitulo = div.querySelector('#nb-title');
            this.elSub = div.querySelector('#nb-sub');
        },

        avancar(indiceEtapa, textoCustom) {
            if (!this.elOverlay) this.iniciar();
            const etapa = ETAPAS_ERP[indiceEtapa] || ETAPAS_ERP[0];
            this.elBar.style.width = etapa.pct + '%';
            this.elTitulo.textContent = textoCustom || etapa.titulo;
            this.elSub.textContent = etapa.sub;
            this.atualizarFooter(textoCustom || etapa.titulo);
        },

        atualizarFooter(msg) {
            const footerStatus = document.querySelector('.nexus-footer-status, #footer-status, footer span');
            if (footerStatus) footerStatus.textContent = msg;
        },

        concluir() {
            this.avancar(3);
            setTimeout(() => {
                if (this.elOverlay) {
                    this.elOverlay.style.opacity = '0';
                    setTimeout(() => this.elOverlay && this.elOverlay.remove(), 260);
                }
                this.atualizarFooter('Supabase conectado • Pronto');
            }, 220);
        }
    };

    global.NexusBoot = BootFeedback;
})(window);
