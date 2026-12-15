# Documentação de Arquitetura e Estado Atual: Nexus ERP (Gestão Escolar)

## 1. Visão Geral e Stack Tecnológica
- **Front-end:** HTML5, CSS3 e Vanilla JavaScript (padrão IIFE, zero frameworks externos).
- **Back-end:** **Supabase** (PostgreSQL + PostgREST) integrado via SDK local (`supabase.min.js`) e `SupabaseDataService.js`.
- **Arquitetura Declarativa (XML-Driven + DataCatalog):**
  - `Menu.xml`: Define rotas, ícones SVG, módulos (`top` / `bottom`) e layout global (`sidebar` ou `topbar`).
  - `Catalogo.xml`: Define hierarquia recursiva de telas (`<Tela>`), acoplamentos (`tabs`, `split-horizontal`, `split-vertical`, `drawer`), proporções (`proporcao`), modos (`lista`, `formulario`, `cards`), carregamento (`imediato` ou `sob-demanda`), vínculo relacional (`entidade`, `mestre`, `chaveEstrangeira`) e menus de contexto (`<ContextMenu>` e `<ContextMenuGlobal>`).
  - `DataCatalog.js`: Dicionário central de entidades, colunas, tipos, larguras (`largura`), opções de select, joins (`selectJoin`), chaves estrangeiras e relações.
  - `Toolbar.xml` + `ToolbarBridge.js` + `ToolbarManager.js` (v1.2): Toolbars contextuais no modo **apenas ícones**, densidades persistentes (`xs` Mínimo, `sm`, `md`, `lg`), rolagem horizontal com *drag-to-scroll* e setas flutuantes, seletor dinâmico de colunas visíveis (`localStorage`) e micro-interações sutis.
  - `ContextMenuManager.js` + `ContextMenuBridge.js`: Menu de contexto com cantos retos (`border-radius: 0`), suporte a ações nativas, handlers globais/por tela e persistência de layout (`nexus_layout_splits_v1`).
  - `ScreenBuilderEngine.js`: Motor recursivo dividido em 5 blocos modulares que gerencia roteamento via hash, divisórias redimensionáveis com trava mínima (`180px` horizontal / `120px` vertical), ordenação local no `<thead>`, contadores nas abas, pílulas de status/booleanos e recarga em cascata preservando seleção.
  - `ScreenInlineCrud.js`: Controlador de inclusão e edição inline diretamente nas linhas das tabelas (`Enter` para salvar, `Escape` para cancelar).
  - `NexusFeedback.js`: Sistema de notificações flutuantes (*Toast*) e modal de confirmação customizado no padrão reto do ERP.
  - `BootFeedback.js` & `PaneLoading.js`: Tela de boot inicial e spinner isolado por painel.

---

## 2. Regras e Padrões Obrigatórios
1. **Limite de Blocos de Código:** Entregar arquivos ou trechos divididos em blocos de **no máximo 180 linhas** cada.
2. **Controle Declarativo:** Nenhuma opção estrutural fixa em código; tudo é configurado via `Menu.xml`, `Catalogo.xml`, `Toolbar.xml` e `DataCatalog.js`.
3. **Padrão Visual Consolidado (`nexus-menu-layout-v9.css`):**
   - Viewport travada em `100dvh` / `100vw` (`overflow: hidden` no body), com rolagem isolada dentro de `.nexus-pane-body`.
   - Sidebar *Menu de Vidro* escuro (`backdrop-filter: blur(18px)`), cantos retos (`border-radius: 0`) em painéis, menus, botões e modais, ícones arredondados (`8px`) com destaque neon lima (`#d4ff00`) no item ativo.
   - Abas empilhadas neutras integradas ao painel (sem borda azul inferior), com pílula de contagem de registros.
   - Tabelas compactas (`thead` `30px` / `tr` `28px`) com cabeçalhos fixos (`sticky`), ordenação local por coluna e pílulas visuais para `status` e booleanos (`Sim`/`Não`).

---

## 3. Arquivos Atuais do Projeto
1. `index.html` (ordem de carga: `supabase.min.js`, `BootFeedback.js`, `PaneLoading.js`, `NexusFeedback.js`, `SupabaseDataService.js`, `DataCatalog.js`, `ToolbarManager.js`, `ToolbarBridge.js`, `ContextMenuManager.js`, `ContextMenuBridge.js`, `ScreenInlineCrud.js` e `ScreenBuilderEngine.js`).
2. `nexus-menu-layout-v9.css`
3. `Menu.xml`, `Catalogo.xml` e `Toolbar.xml`
4. `BootFeedback.js`, `PaneLoading.js`, `NexusFeedback.js`
5. `DataCatalog.js` & `SupabaseDataService.js`
6. `ToolbarManager.js` & `ToolbarBridge.js`
7. `ContextMenuManager.js` & `ContextMenuBridge.js`
8. `ScreenInlineCrud.js` & `ScreenBuilderEngine.js`

---

## 4. Schema Atual no Supabase (`public`)
- `alunos`: `id`, `matricula`, `nome`, `cpf`, `data_nascimento`, `filiacao1`, `filiacao2`, `curso`, `serie`, `turma`, `turno`, `nee`, `status`.
- `enturmacao`: `id`, `aluno_id`, `ano_vigencia`, `curso`, `serie`, `turma`, `turno`, `data_matricula`, `status`, `observacoes`.
- `alunos_enderecos`: `id`, `aluno_id`, `endereco_id`, `tipo`, `principal` vinculada a `enderecos` (`id`, `logradouro`, `numero`, `bairro`, `cidade`, `uf`, `cep`, `zona`).
- `formas_contato`: `id`, `aluno_id`, `tipo_contato`, `contato`, `responsavel`, `principal`.

---

## 5. Próximos Passos / Pendências Atuais
- [ ] **Ajuste de Rodapé e Sincronia Enturmação → Alunos:** Corrigir sobreposição de texto no canto inferior esquerdo do rodapé e sincronizar `serie`, `turma` e `turno` na tabela `alunos` ao salvar uma enturmação ativa.
- [ ] **Validação e Máscaras no `ScreenInlineCrud.js`:** Adicionar suporte declarativo a campos obrigatórios (`fixa: true`) e máscaras de entrada (`cpf`, `cep`, `telefone`) na edição inline com feedback via `NexusFeedback`.
- [ ] **Expansão dos Demais Módulos:** Estruturar `DataCatalog.js`, `Catalogo.xml` e `Toolbar.xml` para **Ficha Individual**, **Diário de Classe** (Frequências, Ocorrências, Atendimentos), **Usuários** e **Auditoria**.
