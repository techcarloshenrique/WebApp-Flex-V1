# Nexus ERP — Arquitetura v5.2

Sistema de gestão escolar **100% guiado por metadados (Metadata-Driven)**, construído com **HTML5, CSS3 e JavaScript Vanilla (padrão IIFE)** no front-end e **Supabase / Google Apps Script** no back-end. Toda a estrutura de entidades, telas, relacionamentos mestre-detalhe, validações e filtros é configurada declarativamente via arquivos XML modulares.

---

## 1. Estrutura de Arquivos e Módulos

```text
nexus-erp/
├── index.html                  # Estrutura base e carregamento dos motores
├── Menu.xml                    # Configuração de navegação (sidebar / topbar) e rotas
├── Toolbar.xml                 # Definição global dos botões e ações das barras de ferramentas
├── Catalogo.xml                # Ponto de entrada do catálogo (importa os módulos XML)
├── catalogos/
│   ├── alunos.xml              # Entidades e telas de Alunos, Enturmação, Endereços e Contatos
│   ├── ocorrencias.xml         # Entidade e telas de Registro e Detalhe de Ocorrências
│   └── administracao.xml       # Configurações do sistema, domínios dinâmicos e usuários
├── assets/
│   └── css/
│       ├── styles.css          # Estilos globais, splits, drawers, chips e edição inline
│       └── nexus-filterbar.css # Estilos da barra de filtros e carrossel horizontal
└── core/
    ├── AppBootstrap.js         # Orquestrador de inicialização, CRUD Supabase e hooks globais
    ├── DataCatalog.js          # Parser de entidades, colunas, joins, permissões e domínios
    ├── ScreenBuilderEngine.js  # Motor de montagem de telas, splits, tabs, drawers e templates
    ├── FieldRendererEngine.js  # Renderizador e coletor unificado de campos de formulário
    ├── FormModalEngine.js      # Motor de modais dinâmicos de edição e inclusão
    ├── ScreenInlineCrud.js     # Edição e inclusão direta nas linhas das tabelas
    ├── LookupPickerModal.js    # Modal global de busca relacional (seleção única e múltipla)
    ├── FilterBarManager.js     # Barra de filtros tipada com autocomplete lookup e persistência
    ├── ToolbarBridge.js        # Ponte entre Toolbar.xml e as instâncias de tela ativas
    ├── ContextMenuBridge.js    # Menus de contexto dinâmicos por linha/registro
    └── XmlErrorOverlay.js      # Diagnóstico visual de erros de sintaxe ou semântica XML
```

---

## 2. Catálogo Modular XML (`Catalogo.xml`)

O arquivo raiz `Catalogo.xml` utiliza a tag `<Importar src="..." />` para dividir o domínio do sistema em arquivos independentes, mesclados em tempo de execução pelo `ScreenBuilderEngine.js`:

```xml
<Catalogo>
  <Importar src="catalogos/alunos.xml" />
  <Importar src="catalogos/ocorrencias.xml" />
  <Importar src="catalogos/administracao.xml" />
</Catalogo>
```

### Principais Atributos de `<Entidade>` e `<Coluna>`
* **`selectJoin`:** Define joins relacionais na consulta (ex: `*,alunos(id,matricula,nome,enturmacao(*))`).
* **`aoSalvar`:** Lista de telas/entidades que devem sofrer *refresh* automático após salvar ou excluir um registro (ex: `aoSalvar="alunos"`).
* **`tipo="lookup"`:** Configura campos relacionais com `lookupEntidade`, `lookupCampoExibicao`, `lookupColunas`, `lookupMultiplo="true"` (persistido como array JSONB) e `lookupMaxVisivel="N"` (exibe `N` chips na grade + contador `+X`).
* **`<Calcular>`:** Expressão JavaScript avaliada dinamicamente para colunas virtuais na grade.

---

## 3. Motor de Renderização e Acoplamentos (`ScreenBuilderEngine.js`)

### Ordenação Determinística de Layout
Independentemente da ordem em que as tags `<Tela>` são declaradas no XML, o motor organiza os filhos de um mesmo mestre na seguinte ordem de prioridade estrutural:
1. `split-vertical`
2. `split-horizontal`
3. `tabs`
4. `drawer`

Isso garante que divisões de painel (splitters) nunca tenham cabeçalhos desalinhados ou ocultos por agrupamentos de abas.

### Gaveta Lateral (`acoplamento="drawer"`)
* **Carregamento Paralelo:** As notificações de telas filhas (`notificarFilhas`) rodam em paralelo via `Promise.all`, priorizando requisições de *drawers* para abertura imediata.
* **Limpeza Instantânea:** Ao selecionar um novo registro mestre, os dados anteriores da gaveta são limpos imediatamente com feedback de carregamento, evitando exibição de registros fantasmas.
* **Redimensionamento e Persistência:** Possui puxador lateral (`‹⋮›`) com largura mínima travada em `380px`, botão de alternância rápida de largura (`↔`) e persistência automática no `localStorage`.
* **Interface Otimizada:** Suprime abas internas redundantes quando a tela é renderizada dentro de um *drawer*.

### Prevenção de Ciclos de Atualização (`nexus:grid-refresh`)
* O recarregamento da tela mestre ocorre **apenas** quando declarado explicitamente via `aoSalvar` no XML.
* O evento `nexus:grid-refresh` propaga a propriedade `origem`, impedindo que a tela filha que iniciou o salvamento ou exclusão seja notificada novamente em cascata pela tela mestre.

---

## 4. Campos Relacionais, Edição Inline e Filtros

### Edição Inline (`ScreenInlineCrud.js`)
* Campos `tipo="lookup"` delegam sua renderização e coleta ao `FieldRendererEngine`.
* Suporta **busca rápida direta na célula**: o usuário pode digitar parte do termo na linha em edição e pressionar **`Enter`** (ou clicar na lupa) para abrir o `LookupPickerModal` já filtrado.

### Barra de Filtros Avançada (`FilterBarManager.js`)
* **Tipagem Automática:** Reconhece colunas `date` (*datepicker* nativo), `select`, `boolean` e `lookup`.
* **Autocomplete Sob Demanda (`tipo="lookup"`):** Ao pressionar **`Enter`** em um campo relacional na barra de filtros, consulta a entidade vinculada (`lookupEntidade`) e exibe um *dropdown* sobreposto no `body` com os resultados filtrados.
* **Filtragem em Arrays JSONB:** A filtragem local (`filtrarListaLocal`) inspeciona arrays de objetos JSONB (como `alunos_envolvidos`), comparando tanto o campo de exibição quanto o ID do registro.
* **Persistência:** Salva o estado dos filtros no `localStorage` e mantém a barra aberta automaticamente quando há filtros aplicados.

---

## 5. Templates Customizados (`modo="template"`)
Permite criar telas de detalhe ou perfil em HTML puro utilizando:
* **`{{campo}}`:** Interpolação segura com escape automático contra XSS.
* **`data-bind="campo"`:** Sincronização bidirecional entre inputs e o registro ativo.
* **`data-upload-target="foto"`:** Leitura de arquivos locais em Base64 com pré-visualização via `data-bind-src`.
* **`data-action="salvar|restaurar|remover_foto"`:** Disparo declarativo de ações.
