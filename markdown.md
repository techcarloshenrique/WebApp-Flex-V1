(() => {
  const md = `# Documentação de Arquitetura — Nexus ERP (v5.3)
## 1. Visão Geral da Evolução (v5.0 → v5.3)
O **Nexus ERP** é um sistema de gestão escolar **100% guiado por metadados (Metadata-Driven)**, construído em **HTML5, CSS3 e JavaScript Vanilla (IIFE)** no front-end e **Supabase (PostgREST)** no back-end. Toda a estrutura de entidades, relacionamentos, validações, máscaras, formulários, buscas globais e layouts de tela é declarada em arquivos XML modulares.

### Principais Pilares da Arquitetura (v5.3)
*   **Unificação Declarativa (\`DataCatalog.js\` + \`Catalogo.xml\`):** O \`DataCatalog.js\` atua como um interpretador puro de metadados (\`carregarDoXML\`), suportando fragmentação via \`<Importar src="..." />\` com mesclagem recursiva em memória e proteção contra loops.
*   **Motor Único de Campos (\`FieldRendererEngine.js\`):** Padroniza a renderização e coleta de valores (\`text\`, \`date\`, \`time\`, \`select\`, \`boolean\`, \`textarea\`, \`json\`, \`imagem\` e \`lookup\`) entre modais (\`FormModalEngine\`), painéis laterais (\`modo="formulario"\`) e edição na linha (\`ScreenInlineCrud\`).
*   **Renderização Progressiva e Paginação Híbrida (\`ScreenBuilderEngine.js\` + \`SupabaseDataService.js\`):** Elimina o limite padrão de 1.000 registros do PostgREST e evita travamentos de DOM por meio de carregamento paginado (\`.range()\` com \`{ count: 'exact' }\`) e injeção progressiva em lotes (\`loteRenderizacao\`) via \`IntersectionObserver\` e \`DocumentFragment\`.
*   **Filtragem Híbrida (Local & Servidor):** Filtra instantaneamente em memória quando a base completa está carregada ou dispara consultas diretas ao Supabase (com conversão automática para \`!inner\` em joins filtrados e \`.ilike()\` para opções *case-insensitive*) quando a tabela está paginada.
*   **Cache Inteligente e Invalidação Reativa:** Armazena páginas e seleções em memória (\`_dadosCache\`) para troca instantânea de telas sem novas requisições HTTP, invalidando automaticamente o cache via eventos (\`nexus:grid-refresh\`) após operações de gravação ou exclusão.
*   **Resiliência de Rede e Lazy Loading:** Cancela requisições concorrentes em trocas rápidas usando \`AbortController\` (\`query.abortSignal()\`) e adia o carregamento de abas inativas (\`state.dirty = true\`) até o momento em que o usuário clica na aba.
*   **Deep Linking e Navegação por Teclado:** Sincroniza tela ativa, registro selecionado, aba e estado do *drawer* na URL (\`#alunos?id=142&aba=ocorrencias&drawer=1\`) e permite navegar pelas grades via teclas \`↑\` e \`↓\`.

---

## 2. Estrutura de Diretórios e Ordem de Carregamento
### Organização de Arquivos
\`\`\`text
/
├── index.html
├── Menu.xml
├── Toolbar.xml
├── Catalogo.xml                  # Raiz: ContextMenuGlobal + <Importar>
├── assets/
│   └── css/
│       └── styles.css            # Estilos, Smart Sticky Header e componentes
├── catalogos/
│   ├── alunos.xml                # Entidades e Telas: Alunos, Enturmação, Endereços, Contatos, Transferências
│   ├── ocorrencias.xml           # Entidades e Telas: Ocorrências e Relato/Providências
│   └── administracao.xml         # Entidades e Telas: Usuários, Meu Perfil, Auditoria e Configurações
├── templates/
│   └── meu-perfil.html           # Template HTML customizado (modo="template")
└── js/ (ou raiz)
    ├── DataCatalog.js            # Motor leitor de <Entidades>, permissões e expressões
    ├── XmlErrorOverlay.js        # Diagnóstico visual de erros XML
    ├── LookupPickerModal.js      # Modal global de seleção única e múltipla
    ├── FieldRendererEngine.js    # Renderizador e coletor unificado de campos
    ├── FormModalEngine.js        # Gerenciador de modais de inclusão/edição
    ├── FilterBarManager.js       # Barra de filtros retrátil com autocomplete lookup
    ├── ScreenInlineCrud.js       # Inclusão e edição inline diretamente na grade
    ├── ScreenBuilderEngine.js    # Orquestrador de rotas, splits, abas, drawers, lotes e cache
    ├── SupabaseDataService.js    # Camada de persistência, paginação e filtros no Supabase
    └── AppBootstrap.js           # Inicialização da aplicação e hooks globais
\`\`\`

### Ordem Obrigatória de \`<script>\` no \`index.html\`
1.  \`DataCatalog.js\`
2.  \`XmlErrorOverlay.js\`
3.  \`LookupPickerModal.js\`
4.  \`FieldRendererEngine.js\`
5.  \`FormModalEngine.js\`
6.  \`ScreenBuilderEngine.js\`
7.  \`SupabaseDataService.js\`
8.  \`AppBootstrap.js\`

---

## 3. Guia Rápido de Recursos Declarativos (XML)
### A. Importação Modular (\`Catalogo.xml\`)
\`\`\`xml
<Catalogo sistema="Nexus ERP" versao="5.3">
  <ContextMenuGlobal titulo="Nexus ERP">...</ContextMenuGlobal>
  <Importar src="catalogos/alunos.xml" />
  <Importar src="catalogos/ocorrencias.xml" />
  <Importar src="catalogos/administracao.xml" />
</Catalogo>
\`\`\`

### B. Configuração de Grade com Lotes e Filtros
O atributo \`loteRenderizacao\` define quantas linhas são inseridas no DOM por vez durante a rolagem (padrão: \`60\`):

\`\`\`xml
<Tela id="alunos"
      entidade="alunos"
      titulo="Cadastro de Alunos"
      filtros="true"
      filtrosAberto="false"
      loteRenderizacao="60" />
\`\`\`

### C. Lookup Global (Seleção Única e Múltipla)
\`\`\`xml
<!-- Seleção Única -->
<Coluna id="aluno_id" label="Aluno Principal" tipo="lookup"
        lookupEntidade="alunos" lookupCampoExibicao="nome"
        lookupColunas="matricula,nome,serie,turma" fixa="true" />

<!-- Seleção Múltipla (armazena array JSONB) -->
<Coluna id="alunos_envolvidos" label="Alunos Envolvidos" tipo="lookup"
        lookupEntidade="alunos" lookupCampoExibicao="nome"
        lookupColunas="matricula,nome,serie,turma" lookupMultiplo="true" />
\`\`\`

### D. Acoplamentos de Layout e Painéis de Detalhe
A ordem de acoplamento é determinística (\`split-vertical\` → \`split-horizontal\` → \`tabs\` → \`drawer\`). Abas filhas (\`acoplamento="tabs"\`) utilizam **Lazy Loading** automático:

\`\`\`xml
<Tela id="ocorrencias_detalhe"
      entidade="ocorrencias"
      mestre="ocorrencias"
      acoplamento="split-horizontal"
      proporcao="62%"
      titulo="Relato e Providências"
      toolbar="false"
      somenteLeitura="true"
      campos="alunos_envolvidos,descricao,providencias"
      modo="formulario" />
\`\`\`

### E. Telas HTML Customizadas (\`modo="template"\`)
*   \`{{campo}}\` ou \`data-bind-text="campo"\`: Interpolação segura contra XSS.
*   \`data-bind="campo"\`: *Two-way data binding* para \`<input>\`, \`<select>\` e \`<textarea>\`.
*   \`data-bind-src="campo"\`: Vinculação de imagens com suporte a \`data-fallback-src\`.
*   \`data-upload-target="campo"\`: Conversão de arquivo para Base64.
*   \`data-action="salvar|restaurar|remover_foto"\`: Disparo declarativo de ações.

---

## 4. Fluxos Críticos do Motor (v5.3)

| **Mecanismo** | **Comportamento Técnico** | **Benefício** |
|---|---|---|
| **Paginação + Lotes** | Busca inicial de \`180\` registros via \`.range(0, 179)\` e renderiza \`60\` no DOM. Ao rolar, injeta lotes de \`60\` e busca páginas de \`200\` no Supabase com spinner no rodapé. | Suporta bases acima de 1.000 registros sem travar a interface. |
| **Filtragem Híbrida** | Se \`registrosOriginais.length >= totalRegistrosBanco\`, filtra em memória. Caso contrário, aplica filtros no Supabase convertendo joins filtrados para \`!inner\`. | Garante precisão em buscas mesmo quando os registros ainda não foram paginados. |
| **Cache (\`_dadosCache\`)** | Preserva registros, total e linha ativa ao navegar entre rotas. Invalidado via \`nexus:grid-refresh\` ou clique em **Atualizar** (\`ignorarCache = true\`). | Retorno instantâneo às telas já visitadas sem consumo extra de banda. |
| **AbortController** | Cada chamada a \`carregarDados()\` aborta a requisição anterior em voo via \`query.abortSignal(signal)\`. | Evita *race conditions* ao navegar rapidamente com as setas \`↑\` / \`↓\`. |
| **URL State** | Atualiza \`rota?id=...&aba=...&drawer=1\` via \`history.replaceState\` e restaura a seleção/aba ao abrir links diretos. | Permite compartilhar links diretos de registros entre setores. |

---

## 5. Próximas Evoluções Recomendadas
1.  **Aba de Histórico no Cadastro de Alunos:** Acoplar \`<Tela id="aluno-ocorrencias" entidade="ocorrencias" mestre="aluno-contatos" acoplamento="tabs" ... />\` em \`catalogos/alunos.xml\`.
2.  **Otimização de Imagens:** Redimensionar avatares via \`<canvas>\` antes do upload ou migrar para o Supabase Storage para reduzir o tamanho dos payloads JSON.
3.  **Autenticação Unificada:** Conectar \`obterNomeUsuarioLogado()\` no \`AppBootstrap.js\` diretamente ao módulo de sessão para preencher automaticamente \`registrado_por\` e filtrar o registro ativo em \`meu_perfil\`.
`;

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: 'ARQUITETURA_NEXUS_ERP_v5.3.md'
  });
  a.click();
  URL.revokeObjectURL(a.href);
})();
# Documentação Técnica — Implementação do `modo="arvore"` (Nexus ERP v5.4)

## 1. Visão Geral da Arquitetura
O **`modo="arvore"`** estende o motor declarativo do **Nexus ERP** para exibir estruturas hierárquicas em formato tabular (`<table class="nexus-table nexus-tree-table">`), preservando integralmente o funcionamento dos modos existentes (`lista`, `card`, `formulario` e `template`).

Principais recursos implementados:
* **Identificadores Numéricos (`bigint`):** Chaves primárias e auto-relacionamento (`id` e `grupo_superior`) padronizados como `bigint`, permitindo nós raiz soltos (`grupo_superior = NULL`) ou aninhados em múltiplos níveis.
* **Nomenclatura Unificada:** Substituição de `tipo_no`/`tipo_arvore` por `nivel_arvore` (`'grupo'`, `'item'`, `'separador'`) e de `titulo` por `nome_arvore`.
* **Coluna de Árvore Declarativa:** Suporte ao atributo `colunaArvore="..."` na tag `<Tela>` (ou `arvore="true"` na `<Coluna>`) para definir qual coluna recebe as guias laterais (`├`, `└`), o botão de expansão/recolhimento e o ícone SVG.
* **Largura Automática e Redimensionável:** Colunas ajustadas dinamicamente ao tamanho do conteúdo (`table-layout: auto`), com suporte a redimensionamento manual por arraste (`nexus-col-resizer`) e persistência no `localStorage`.
* **Grupo Retrátil na Toolbar:** Botão inicial `somenteIcone` tipo *toggle* (**Árvore**) posicionado sempre na extrema esquerda da barra, expandindo horizontalmente as ferramentas: *Adicionar Subitem*, *Expandir Tudo (+)*, *Recolher Tudo (-)*, *Mover para Esquerda (Promover)*, *Mover para Direita (Recuar)*, *Mover Acima (↑)* e *Mover Abaixo (↓)*.
* **Edição Inline e Persistência em Lote:** Movimentações na árvore ocorrem em memória com marcação visual de pendência e são gravadas no banco somente ao acionar **Salvar** ou **`Ctrl+S`**, disparando imediatamente o *skeleton shimmer* (`.is-row-updating`) nas linhas afetadas.
* **Sincronização Reativa da Sidebar:** Após qualquer operação de CRUD ou reordenação em `sistema_menus`, o cache local é invalidado e a barra lateral/superior é redesenhada em tempo real preservando os grupos abertos.
* **Diagnóstico Global de Erros:** Sucessos exibem *toast* discreto, enquanto falhas abrem um modal técnico detalhado com código do erro, tabela, operação, diagnóstico provável, payload e botão **Copiar Diagnóstico**.

---

## 2. Banco de Dados (PostgreSQL / Supabase)

Tabela `public.sistema_menus`:
* `id` (`bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY`)
* `chave` (`text NOT NULL UNIQUE`)
* `grupo_superior` (`bigint NULL REFERENCES public.sistema_menus(id) ON DELETE CASCADE`)
* `nivel_arvore` (`text NOT NULL DEFAULT 'item' CHECK (nivel_arvore IN ('grupo', 'item', 'separador'))`)
* `origem` (`text NOT NULL DEFAULT 'USUARIO' CHECK (origem IN ('SISTEMA', 'USUARIO'))`)
* `posicao` (`text NOT NULL DEFAULT 'top' CHECK (posicao IN ('top', 'bottom'))`)
* `nome_arvore` (`text NULL`)
* `subtitulo`, `rota`, `icone_svg`, `badge` (`text NULL`)
* `ordem` (`integer NOT NULL DEFAULT 0`)
* `ativo` (`boolean NOT NULL DEFAULT true`)

Regras de integridade:
* **Constraints:** Exige `nome_arvore` preenchido para itens/grupos e proíbe `rota` em separadores.
* **Trigger `trg_proteger_menu_sistema`:** Impede a exclusão ou alteração de `chave` e `origem` de registros nativos (`origem = 'SISTEMA'`).

---

## 3. Resumo das Alterações por Arquivo

| Arquivo | Responsabilidade e Modificações Aplicadas |
| :--- | :--- |
| **`modules/sistema/menus.xml`** | Definição da entidade `sistema_menus` com `grupo_superior` (`lookup` para `nome_arvore`), `nivel_arvore`, `nome_arvore`, `selectJoin="*, pai:grupo_superior(id, chave, nome_arvore)"` e `<Tela modo="arvore" colunaArvore="nome_arvore" comportamento="inline" />`. |
| **`Menu.xml`** | Fallback estático atualizado com o atributo `nivel_arvore="grupo"` / `"item"`. |
| **`core/ScreenBuilderEngine.js`** | Suporte nativo a `schema.modo === 'arvore'` no `renderizar()`; leitura de `colunaArvore` e `arvore="true"`; integração de `novoRegistro`, `duplicarRegistro`, `editarRegistro`, `salvarFormulario`, `cancelarEdicao` e `marcarLinhaAtualizando` com a árvore. |
| **`assets/js/TreeMenuRenderer.js`** | Renderizador tabular hierárquico; guias laterais contínuas (`is-line`, `is-tee`, `is-elbow`, `is-trunk`); destaque em vermelho para colunas de `id` (`.nexus-cell-id`); largura automática por conteúdo com *resizer*; movimentação (`moverNo`, `moverEsquerda`, `moverDireita`) em memória e salvamento em lote com *skeleton*. |
| **`core/ToolbarBridge.js`** | Herança da toolbar padrão no `modo="arvore"`; injeção do botão toggle `somenteIcone` (**Árvore**) na primeira posição à esquerda com expansão horizontal das 7 ações hierárquicas. |
| **`core/ToolbarManager.js`** | Adição dos presets e ícones WinForms/Moderno para `arvore`, `adicionar_subitem`, `expandir_tudo`, `recolher_tudo`, `mover_esquerda`, `mover_direita`, `mover_cima` e `mover_baixo`. |
| **`core/ScreenInlineCrud.js`** | Suporte a edição e inclusão inline diretamente nas linhas `<tr class="nexus-tree-row">` da `.nexus-tree-table`, preservando o ID numérico em campos `lookup` e acionando `.is-row-updating` ao salvar. |
| **`assets/js/SupabaseDataService.js`** | Correção em `higienizarPayload` para não descartar FKs que possuem `relacao` (como `grupo_superior`), conversão segura de campos `number`/`lookup` para `Number` ou `null`, e anexo de `_nexusContext` nos erros. |
| **`assets/js/MenuService.js`** | Mapeamento de `nome_arvore`, `grupo_superior` e `nivel_arvore`; implementação de `limparCache()` (removendo `CACHE_KEY` e `CACHE_HASH_KEY`) e `revalidarAgora(true)`. |
| **`core/AppBootstrap.js`** | Sincronização reativa da sidebar via evento `nexus:menu-updated` e retorno de `revalidarAgora(true)` preservando grupos abertos; resolução de `regAtivo` pelo ID do payload em `onSalvar`. |
| **`assets/js/FeedbackManager.js`** | Sucessos mantidos como *toast*; erros convertidos em modal técnico detalhado com diagnóstico automático, stack trace e captura global via `unhandledrejection` e `error`. |

---

## 4. Checklist de Validação Rápida

1. **Limpar caches locais antigos (Console `F12`):**
   ```javascript
   localStorage.removeItem('nexus_menu_tree_cache_v1');
   localStorage.removeItem('nexus_menu_tree_hash_v1');
   localStorage.removeItem('nexus_grid_cols_menus_sistema');
   ```
2. **Testar Movimentação e Persistência:**
   * Selecione um item na árvore, clique no ícone **Árvore** (canto superior esquerdo da toolbar) para expandir os controles e utilize `←`, `→`, `↑` ou `↓`.
   * Pressione **`Ctrl+S`** (ou clique em **Salvar**): verifique o efeito *skeleton* nas linhas alteradas, a gravação no Supabase e a atualização imediata da barra lateral.
3. **Testar Edição Inline e Modal de Erro:**
   * Dê duplo clique em uma linha para editar inline e confirme com `Enter`.
   * Caso ocorra violação de regra (ex.: alterar chave de item `SISTEMA` no banco), confirme a abertura do modal técnico com diagnóstico e botão de cópia.
