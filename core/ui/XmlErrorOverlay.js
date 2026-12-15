/**
 * Nexus ERP - XmlErrorOverlay.js (v1.0)
 * Tela amigável de diagnóstico para erros de sintaxe e integridade no Catalogo.xml / Menu.xml
 */
(function (window) {
  'use strict';

  function _esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function extrairPosicaoErro(mensagemParser) {
    const matchLinha = mensagemParser.match(/line\s+(\d+)/i) || mensagemParser.match(/linha\s+(\d+)/i);
    const matchColuna = mensagemParser.match(/column\s+(\d+)/i) || mensagemParser.match(/coluna\s+(\d+)/i);
    return {
      linha: matchLinha ? Number(matchLinha[1]) : null,
      coluna: matchColuna ? Number(matchColuna[1]) : null
    };
  }

  function diagnosticarCausaProvavel(mensagem, trechoLinha = '') {
    const msg = mensagem.toLowerCase();
    if (msg.includes('unexpected closing tag') || msg.includes('mismatched tag')) {
      return 'Uma tag de fechamento (ex: </Tela>) não corresponde à tag aberta. Verifique se há um </Tela> sobrando após uma tag que já fecha com "/>".';
    }
    if (msg.includes('unexpected token: <') || msg.includes('extra content at the end')) {
      return 'Existem dois elementos raiz no mesmo arquivo ou conteúdo solto fora da tag principal <Catalogo>...</Catalogo>.';
    }
    if (msg.includes('entity') || (trechoLinha.includes('&') && !trechoLinha.includes('&amp;') && !trechoLinha.includes('CDATA'))) {
      return 'Caractere "&" comercial usado diretamente em um atributo ou expressão. Substitua "&" por "&amp;" ou envolva a expressão em <![CDATA[ ... ]]>.';
    }
    if (msg.includes('attribute') || msg.includes('attvalue')) {
      return 'Falta aspas de abertura/fechamento em algum atributo (ex: titulo="Meu Título) ou há espaço faltando entre dois atributos.';
    }
    if (msg.includes('not well-formed') || msg.includes('unclosed token')) {
      return 'Uma tag foi aberta com "<" e não foi fechada com ">" ou "/>".';
    }
    return 'Verifique a indentação e o fechamento das tags próximas à linha destacada abaixo.';
  }

  function gerarVisualizacaoCodigo(xmlBruto, linhaErro, colunaErro) {
    if (!xmlBruto) return '';
    const linhas = xmlBruto.split(/\r?\n/);
    const alvo = linhaErro || 1;
    const inicio = Math.max(0, alvo - 6);
    const fim = Math.min(linhas.length, alvo + 5);

    const htmlLinhas = [];
    for (let i = inicio; i < fim; i++) {
      const num = i + 1;
      const ehErro = num === alvo;
      let conteudo = _esc(linhas[i]);

      if (ehErro && colunaErro && colunaErro > 0 && colunaErro <= linhas[i].length + 1) {
        const idx = colunaErro - 1;
        const antes = _esc(linhas[i].slice(0, idx));
        const charErro = _esc(linhas[i].slice(idx, idx + 1) || ' ');
        const depois = _esc(linhas[i].slice(idx + 1));
        conteudo = `${antes}<mark class="nexus-xml-err-char">${charErro}</mark>${depois}`;
      }

      htmlLinhas.push(`
        <div class="nexus-xml-code-line ${ehErro ? 'is-error-line' : ''}">
          <span class="nexus-xml-line-num">${num}</span>
          <pre class="nexus-xml-line-text">${conteudo || ' '}</pre>
        </div>
      `);
    }
    return htmlLinhas.join('');
  }
  const XmlErrorOverlay = {
    exibir({ arquivo = 'Catalogo.xml', mensagem = '', xmlBruto = '', tipo = 'Sintaxe XML' }) {
      this.fechar();

      const { linha, coluna } = extrairPosicaoErro(mensagem);
      const linhas = xmlBruto ? xmlBruto.split(/\r?\n/) : [];
      const trechoLinha = linha && linhas[linha - 1] ? linhas[linha - 1] : '';
      const dica = diagnosticarCausaProvavel(mensagem, trechoLinha);
      const codeHtml = gerarVisualizacaoCodigo(xmlBruto, linha, coluna);

      const overlay = document.createElement('div');
      overlay.id = 'nexus-xml-error-overlay';
      overlay.innerHTML = `
        <div class="nexus-xml-err-card">
          <header class="nexus-xml-err-header">
            <div class="nexus-xml-err-badge">${_esc(tipo)}</div>
            <h2>Falha ao processar ${_esc(arquivo)}</h2>
            <p>A inicialização foi interrompida para evitar falhas na interface. Corrija o trecho indicado abaixo e recarregue.</p>
          </header>

          <div class="nexus-xml-err-body">
            <div class="nexus-xml-err-meta">
              <div><strong>Arquivo:</strong> ${_esc(arquivo)}</div>
              <div><strong>Localização:</strong> ${linha ? `Linha ${linha}` : 'Não identificada'}${coluna ? `, Coluna ${coluna}` : ''}</div>
            </div>

            <div class="nexus-xml-err-box is-danger">
              <strong>Mensagem Técnica do Parser:</strong>
              <div>${_esc(mensagem)}</div>
            </div>

            <div class="nexus-xml-err-box is-hint">
              <strong>💡 Diagnóstico Provável:</strong>
              <div>${_esc(dica)}</div>
            </div>

            ${codeHtml ? `
              <div class="nexus-xml-code-viewer">
                <div class="nexus-xml-code-title">Trecho do arquivo (${_esc(arquivo)})</div>
                <div class="nexus-xml-code-scroll">${codeHtml}</div>
              </div>
            ` : ''}
          </div>

          <footer class="nexus-xml-err-footer">
            <button type="button" class="nexus-btn nexus-btn-secondary" id="btn-xml-copiar">Copiar Diagnóstico</button>
            <button type="button" class="nexus-btn nexus-btn-primary" onclick="window.location.reload()">Recarregar Sistema (F5)</button>
          </footer>
        </div>
      `;

      document.body.appendChild(overlay);

      // Oculta a tela de boot caso esteja travada na frente
      const bootEl = document.getElementById('nexus-boot-screen');
      if (bootEl) bootEl.style.display = 'none';

      overlay.querySelector('#btn-xml-copiar')?.addEventListener('click', () => {
        const relatorio = `[Nexus ERP - Erro XML]\nArquivo: ${arquivo}\nLinha: ${linha || '?'} | Coluna: ${coluna || '?'}\nErro: ${mensagem}\nDiagnóstico: ${dica}\nTrecho:\n${trechoLinha}`;
        navigator.clipboard?.writeText(relatorio);
        const btn = overlay.querySelector('#btn-xml-copiar');
        if (btn) btn.textContent = 'Diagnóstico Copiado!';
      });
    },

    fechar() {
      document.getElementById('nexus-xml-error-overlay')?.remove();
    }
  };

  window.XmlErrorOverlay = XmlErrorOverlay;
})(window);
