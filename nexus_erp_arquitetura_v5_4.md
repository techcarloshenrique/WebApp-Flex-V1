# Nexus ERP — Documentação de Evolução Visual, Arquitetura de Temas e Planejamento Escolar (v5.4)

## 1. Diretriz Operacional de Entrega de Arquivos
* **Regra Obrigatória de Entrega:** Sempre que houver geração ou alteração de arquivos de código (`.css`, `.js`, `.xml`, `.html`, `.md`), disponibilizar **links diretos para download** via ferramenta de geração de arquivos.
* **Plano de Contingência (Fallback):** Caso não seja possível gerar o link para download em algum contexto específico, disponibilizar o código completo dividido em **blocos de no máximo 180 linhas cada** para facilitar a cópia integral sem cortes.

---

## 2. Resumo das Alterações Realizadas

### 2.1. Arquitetura Multi-Tema e Esquema de Cores Independentes
Foi implementada uma separação ortogonal entre **layout estrutural** (`data-ui-theme`) e **esquema de cores** (`data-color-scheme`) aplicados diretamente na tag `<html>` antes da primeira pintura da página (*zero flicker*):
* **`ThemeManager.js`**: Gerencia `data-ui-theme="classico | moderno"` e `data-color-scheme="light | dark"`, persistindo ambas as escolhas no `localStorage` (`nexus_ui_theme` e `nexus_color_scheme`) e sincronizando automaticamente os botões da interface.
* **Controles na UI (`index.html`)**:
  * **Topbar (`.nexus-topbar-right`)**: Botão `#btn-toggle-color-scheme` para alternar instantaneamente entre **Light** (`🌙 Dark`) e **Dark** (`☀️ Light`).
  * **Rodapé (`.nexus-footer-right`)**: Botão `#btn-toggle-ui-theme` para alternar entre **Visual: Clássico (.NET)** e **Visual: Moderno**.

### 2.2. Evoluções no Motor de Telas e Grades (`ScreenBuilderEngine.js` & `ScreenInlineCrud.js`)
* **Comportamento estilo `DataGridView` (.NET / C#):**
  * Adição da coluna lateral fixa `RowHeader` (`<th class="nexus-row-header">` e `<td class="nexus-row-header">`) exibindo `▶` na linha selecionada, `✎` em edição inline e `*` na inserção de nova linha.
  * Navegação por teclado (`ArrowUp`, `ArrowDown` e `Enter` para abrir edição) e duplo clique (`dblclick`) na linha.
  * Alinhamento automático de células numéricas à direita (`nexus-cell-num` com `tabular-nums`) e booleanas centralizadas (`nexus-cell-bool`).
  * Barra de status inferior (`nexus-grid-statusbar`) exibindo o contador de registros e atalhos contextuais.
* **Redimensionamento de Colunas:**
  * Implementação da alça `.nexus-col-resizer` na divisória direita dos cabeçalhos (`pointerdown` / `pointermove`), bloqueando o disparo acidental da ordenação ao soltar e salvando as larguras personalizadas no `localStorage` (`nexus_grid_cols_<id>`).
* **Remoção de Mensagens Vazias no Corpo da Tabela:**
  * Omissão das linhas falsas de aviso (*"Nenhum registro encontrado..."*) para manter o corpo da grade vazio no padrão desktop, delegando a contagem ao `StatusStrip`.
* **Correção de Duplo Disparo em Abas Filhas:**
  * Remoção de chamadas duplicadas em `carregarDados` e `_notificarRender` no `ScreenBuilderEngine.js` e inclusão de trava de deduplicação (`_promessaCargaAtual` / `_chaveEmCarga`), garantindo apenas 1 requisição por seleção de registro mestre.
* **Correção da Edição Inline (`ScreenInlineCrud.js`):**
  * Ignorada a coluna `.nexus-row-header` no mapeamento de `<th>` dentro de `_ativarLinha` para não gerar inputs vazios na coluna indicadora nem deslocar colunas.

### 2.3. Separação Limpa dos Arquivos CSS
1. **`assets/css/styles.css` (Base Estrutural Limpa):**
   * Removidas regras conflitantes e duplicadas de temas antigos.
   * Estruturado o cabeçalho flexível (`.nexus-topbar-left` / `.nexus-topbar-right`) e adaptados todos os componentes auxiliares (Sidebar, Modais de Lookup, Autocomplete, Cards de Configuração, Tela de Perfil e Overlay de Erros) às variáveis CSS do modo **Dark**.
2. **`assets/css/nexus-filterbar.css` (Barra de Filtros Base + Densidades):**
   * Removidas travas fixas de altura e regras hardcoded do tema clássico.
   * Sincronizadas as 4 densidades do `ToolbarManager.js` (`.nexus-tb--xs` `24px`, `.nexus-tb--sm` `28px`, `.nexus-tb--md` `32px`, `.nexus-tb--lg` `38px`) tanto diretamente na `.nexus-filterbar` quanto via contêiner pai `.nexus-master-pane:has(...)`.
3. **`assets/css/theme-classico.css` (Tema Clássico — MDI / C# .NET):**
   * Cascata de altura total (`Dock = Fill`) preenchendo 100% da altura disponível com fundo cinza sólido (`#e6eaef` no Light / `#1e1e1e` no Dark) mesmo quando a grade está vazia.
   * Moldura contínua de `1px solid` ao redor de `Toolbar`, `FilterBar`, `DataGridView` e `StatusStrip`, com abas estilo `TabControl` sobre fundo transparente e workspace `#dce2eb`.
   * *Drawer* lateral com fundo alinhado ao workspace e margens internas zeradas.
   * Suporte completo ao modo escuro (`:root[data-ui-theme="classico"][data-color-scheme="dark"]`) e scrollbars estilizadas.
4. **`assets/css/theme-moderno.css` (Tema Moderno — SaaS Folder Tabs):**
   * Abas superiores no formato *Card Folder* sobre faixa transparente, conectadas diretamente ao cartão branco (`#ffffff` / `#111827`) da grade.
   * *Toolbar* alinhada à direita com contorno sutil nos botões (inclusive em `:disabled`), sem lacuna entre `Toolbar` e `thead` quando a `FilterBar` está recolhida (`gap: 0`).
   * Ocultação automática da coluna `.nexus-row-header` do WinForms e adaptação completa para Light e Dark Mode.

---

## 3. Ordem Recomendada de Importação no `index.html`

```html
<head>
  <!-- 1. Inicializa tema e esquema de cores antes da renderização (evita flicker) -->
  <script src="assets/js/ThemeManager.js"></script>

  <!-- 2. CSS Base e Componentes -->
  <link rel="stylesheet" href="assets/css/styles.css">
  <link rel="stylesheet" href="assets/css/nexus-filterbar.css">

  <!-- 3. Folhas de Tema Escopadas (carregadas simultaneamente) -->
  <link rel="stylesheet" href="assets/css/theme-classico.css">
  <link rel="stylesheet" href="assets/css/theme-moderno.css">
</head>
```

---

## 4. Arquitetura Mapeada do Módulo Escolar (Supabase + XML)

Com base na auditoria dos arquivos centrais (`ScreenBuilderEngine.js`, `DataCatalog.js`, `SupabaseDataService.js`, `Menu.xml` e `Catalogo.xml`), o sistema já opera sobre metadados XML modulares conectados ao **Supabase (PostgreSQL)**. A expansão escolar foi estruturada em **4 pilares** alinhados ao motor Master-Detail:

### 4.1. Pilares e Tabelas Relacionais
* **Pilar A — Núcleo de Pessoas:** `alunos`, `responsaveis`, `alunos_responsaveis` (vínculo N:N com flags de responsável financeiro/pedagógico) e `funcionarios` (professores, coordenação, secretaria).
* **Pilar B — Estrutura Acadêmica e Turmas:** `anos_letivos`, `cursos_series`, `disciplinas`, `matriz_curricular`, `turmas` e `turma_disciplinas` (grade docente).
* **Pilar C — Vida Escolar (Movimentação):** `matriculas` (enturmação), `avaliacoes_notas` (lançamento estilo `DataGridView` inline) e `diario_frequencia` (chamada e conteúdo ministrado).
* **Pilar D — Financeiro Escolar:** `contratos` (gerados a partir da matrícula) e `mensalidades` (contas a receber, descontos, encargos e status).

### 4.2. Organização Modular no `Catalogo.xml`
```xml
<!-- Módulos Existentes -->
<Importar src="modules/usuario/usuario.xml" />
<Importar src="modules/aluno/aluno.xml" />
<Importar src="modules/ocorrencia/ocorrencia.xml" />

<!-- Novos Módulos Escolares Planejados -->
<Importar src="modules/academico/estrutura_escolar.xml" /> <!-- Anos Letivos, Séries, Disciplinas, Matriz -->
<Importar src="modules/academico/turmas.xml" />            <!-- Turmas, Grade Docente, Enturmação -->
<Importar src="modules/pedagogico/diario.xml" />          <!-- Chamada e Lançamento de Notas -->
<Importar src="modules/financeiro/financeiro.xml" />      <!-- Contratos e Mensalidades -->

<Importar src="modules/sistema/sistema.xml" />
```

---

## 5. Pendências e Próximos Passos Mapeados
* **Lazy Loading Real em Abas Filhas (`ScreenBuilderEngine.js`):** Vincular o carregamento sob demanda ao clique das abas inativas em `_montarComTabsMaster` e respeitar `carregamento="sob-demanda"` em `notificarFilhas`, evitando consultas simultâneas em abas pesadas (Notas, Frequência, Financeiro) até que o usuário clique na aba.
* **Generalização de Relações Editáveis e Persistência Composta (`DataCatalog.js` & `SupabaseDataService.js`):** Substituir o tratamento específico de `alunos_enderecos` por atributos declarativos no XML (`relacaoEditavel="true"` e `<SalvarRelacional>`), permitindo reutilizar o mesmo mecanismo para `alunos_responsaveis`.
* **Paginação / Limite de Consulta (`SupabaseDataService.js`):** Adicionar suporte a paginação ou filtros obrigatórios por contexto (`ano_letivo_id` / `turma_id`) em `buscar` para tabelas de alto volume (`diario_frequencia`, `avaliacoes_notas`, `mensalidades`).
* **Ajuste fino no `theme-moderno.css`:** Verificar se algum seletor de maior especificidade residual ainda cria espaçamento visual entre `.nexus-pane-header` e `.nexus-pane-body` no DOM atual.
* **Persistência de Larguras de Coluna:** Adicionar opção no menu de contexto ou botão na toolbar para restaurar larguras padrão das colunas redimensionadas.
