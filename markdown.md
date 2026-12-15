# Documentação de Arquitetura — Nexus ERP (v5.2)

## 1. Visão Geral da Evolução (v5.0 → v5.2)
O **Nexus ERP** consolidou a transição para uma arquitetura **100% guiada por metadados (Metadata-Driven)**. Toda a estrutura de entidades, joins, regras de negócio, validações, máscaras, formulários, modais de busca e layouts de tela passa a ser declarada em arquivos XML modulares, eliminando a necessidade de alterar código JavaScript para criar novas telas.

### Principais Marcos Implementados
* **Unificação Declarativa (`DataCatalog.js` + `Catalogo.xml`):** O `DataCatalog.js` deixou de armazenar entidades fixas em JavaScript e tornou-se um motor interpretador puro (`carregarDoXML`).
* **Modularização de Catálogos (`<Importar src="..." />`):** Suporte nativo para dividir o catálogo raiz em sub-módulos independentes por domínio (`catalogos/alunos.xml`, `catalogos/ocorrencias.xml`, `catalogos/administracao.xml`).
* **Motor Único de Campos (`FieldRendererEngine.js`):** Unificação da renderização de inputs (`text`, `date`, `time`, `select`, `boolean`, `textarea`, `json` e `lookup`) entre modais (`FormModalEngine`) e painéis laterais (`modo="formulario"`).
* **Busca Pontual Global (`LookupPickerModal.js`):** Componente genérico de pesquisa e seleção (única ou múltipla com chips) aplicável a qualquer entidade declarada no XML.
* **Telas Customizadas (`modo="template"`):** Suporte nativo para templates HTML externos (`templateUrl`) ou embutidos (`<Template>`) com two-way binding (`data-bind`), upload de imagens (`data-upload-target`) e ações (`data-action`).
* **Diagnóstico Visual de XML (`XmlErrorOverlay.js`):** Tela amigável de erro que captura falhas de sintaxe ou configuração semântica, indicando arquivo, linha, coluna, trecho de código e causa provável.

---

## 2. Estrutura de Diretórios e Ordem de Carregamento

### Organização de Arquivos
```text
/
├── index.html
├── styles.css
├── Menu.xml
├── Catalogo.xml                  # Raiz: ContextMenuGlobal + <Importar>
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
    ├── ScreenBuilderEngine.js    # Orquestrador de rotas, splits, abas, grades e templates
    ├── SupabaseDataService.js    # Camada de persistência e sincronia com Supabase
    └── AppBootstrap.js           # Inicialização da aplicação e hooks globais
```

### Ordem Obrigatória de `<script>` no `index.html`
1. `DataCatalog.js`
2. `XmlErrorOverlay.js`
3. `LookupPickerModal.js`
4. `FieldRendererEngine.js`
5. `FormModalEngine.js`
6. `ScreenBuilderEngine.js`
7. `SupabaseDataService.js`
8. `AppBootstrap.js`

---

## 3. Guia Rápido de Recursos Declarativos (XML)

### A. Importação Modular (`Catalogo.xml`)
Permite fragmentar catálogos extensos mantendo mesclagem recursiva em memória e proteção contra loops:
```xml
<Catalogo sistema="Nexus ERP" versao="5.2">
  <ContextMenuGlobal titulo="Nexus ERP">...</ContextMenuGlobal>
  <Importar src="catalogos/alunos.xml" />
  <Importar src="catalogos/ocorrencias.xml" />
  <Importar src="catalogos/administracao.xml" />
</Catalogo>
```

### B. Lookup Global (Seleção Única e Múltipla)
Qualquer coluna pode abrir o modal de busca apontando para outra entidade do catálogo:
```xml
<!-- Seleção Única -->
<Coluna id="aluno_id" label="Aluno Principal" tipo="lookup"
        lookupEntidade="alunos" lookupCampoExibicao="nome"
        lookupColunas="matricula,nome,serie,turma" fixa="true" />

<!-- Seleção Múltipla (armazena array JSONB) -->
<Coluna id="alunos_envolvidos" label="Alunos Envolvidos" tipo="lookup"
        lookupEntidade="alunos" lookupCampoExibicao="nome"
        lookupColunas="matricula,nome,serie,turma" lookupMultiplo="true" />
```

### C. Painéis de Detalhe (`modo="formulario"`)
Permite exibir um subconjunto específico de campos do registro selecionado no mestre, herdando tipos, labels e chips automaticamente da entidade:
```xml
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
```

### D. Telas HTML Customizadas (`modo="template"`)
Utiliza HTML puro com atributos reativos leves e sanitização automática contra XSS:
* `{{campo}}` ou `data-bind-text="campo"`: Interpolação segura de texto.
* `data-bind="campo"`: Two-way binding para `<input>`, `<select>` e `<textarea>`.
* `data-bind-src="campo"`: Vinculação de imagens/avatares com suporte a `data-fallback-src`.
* `data-upload-target="campo"`: Conversão automática de arquivo selecionado para Base64.
* `data-action="salvar|restaurar|remover_foto"`: Disparo declarativo de ações.

---

## 4. Próximas Evoluções Recomendadas
1. **Aba de Histórico no Cadastro de Alunos:** Acoplar `<Tela id="aluno-ocorrencias" entidade="ocorrencias" mestre="aluno-contatos" acoplamento="tabs" ... />` em `catalogos/alunos.xml`.
2. **Otimização de Imagens:** Redimensionar avatares via `<canvas>` antes do upload ou migrar para o Supabase Storage para reduzir o tamanho dos payloads JSON.
3. **Autenticação Unificada:** Conectar `obterNomeUsuarioLogado()` no `AppBootstrap.js` diretamente ao módulo de sessão para preencher automaticamente `registrado_por` e filtrar o registro ativo em `meu_perfil`.
