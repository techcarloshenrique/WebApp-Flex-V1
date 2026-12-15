# Nexus ERP — Documentação de Arquitetura, Evoluções e Banco de Dados

Este documento consolida todas as evoluções técnicas, correções de interface, regras declarativas e scripts SQL aplicados ao **Nexus ERP (Gestão Escolar)**.

---

## 1. Arquitetura e Padrões do Projeto
* **Stack Front-end:** HTML5, CSS3 e Vanilla JavaScript (padrão IIFE, zero frameworks).
* **Back-end / Banco:** Supabase (PostgreSQL + PostgREST).
* **Orientação por Metadados:**
  * `Menu.xml`: Estrutura de navegação e rotas.
  * `Catalogo.xml`: Composição visual das telas, acoplamentos (`tabs`, `split-vertical`, `split-horizontal`, `drawer`) e modos (`lista`, `formulario`).
  * `Toolbar.xml`: Barras de ferramentas contextuais.
  * `DataCatalog.js`: Dicionário central de entidades, colunas, máscaras, validações, relações aninhadas e campos calculados.
* **Padrão Visual:** Layout reto (`100dvh`), cabeçalhos de tabela com `30px`, linhas com `28px` e painéis com altura mínima de `120px`.

---

## 2. Melhorias de Interface e Layout (`nexus-menu-layout-v9.css`)
* **Tabelas Adaptativas (`100%` altura no container):**
  * `.nexus-pane-body` configurado com `display: flex; flex-direction: column; flex: 1 1 auto; height: 100%; min-height: 0; overflow: auto;`, ancorando a barra de rolagem horizontal na base do painel.
  * `table` com `width: max-content; min-width: 100%; height: auto;` para preencher 100% da largura quando vazia e expandir apenas quando o conteúdo ultrapassar o painel, evitando esticamento vertical do `<thead>`.
* **Propagação de Altura no Drawer (`acoplamento="drawer"`):**
  * `.nexus-nested-drawer .nexus-slaves-pane` e `.nexus-drawer-content` configurados com `display: flex; flex-direction: column; flex: 1 1 auto; height: 100%; min-height: 0;`, permitindo que splits verticais internos ocupem 100% da altura da janela.

---

## 3. Motores Front-end (`ScreenBuilderEngine.js`, `ScreenInlineCrud.js` e `FeedbackManager.js`)
* **Preservação de Seleção Master-Detail:**
  * `ScreenInlineCrud.js` guarda `registroAnterior` antes de abrir inclusão ou edição inline e o restaura ao cancelar (`Escape` ou botão Cancelar).
  * `deselecionarRegistro()` bloqueia a perda de seleção em tabelas mestres que possuem telas filhas vinculadas.
  * Após salvar uma edição inline, `ScreenInlineCrud.js` chama `recarregarPreservandoSelecao()` para encerrar o modo de edição imediatamente.
* **Máscaras, Valores Padrão e Validações Declarativas:**
  * Suporte nativo a `mascara` (`cpf`, `cep`, `telefone`, `uf`), `mascaraCondicional` (ex.: telefone vs. e-mail em `formas_contato`), `validacao` (`cpf`, `cep`), `valorPadrao` (estático ou função) e `somenteLeitura`.
* **Relações Aninhadas e Campos Calculados:**
  * `obterValorCelula` resolve caminhos pontilhados (`alunos_enderecos.enderecos`) com filtro (`relacaoFiltro`) e executa funções `calcular(row)` em colunas virtuais.
* **Loading Moderno (`FeedbackManager.js` + `nexus-feedback.css`):**
  * Barra de progresso superior instantânea combinada com overlay glassmorphism e anti-flicker de `180ms` controlado por contador de requisições simultâneas.

---

## 4. Modelagem e Scripts SQL (Supabase)

### 4.1. Atualização da Tabela `public.alunos`
Substituição da coluna `nee` por `sexo` e `raca_etnia` (o `status` passou a ser calculado dinamicamente no front-end):

```sql
ALTER TABLE public.alunos
  DROP COLUMN IF EXISTS nee,
  ADD COLUMN IF NOT EXISTS sexo text NULL,
  ADD COLUMN IF NOT EXISTS raca_etnia text NULL;

NOTIFY pgrst, 'reload schema';
```

### 4.2. Criação da Tabela `public.transferencias`
```sql
CREATE TABLE IF NOT EXISTS public.transferencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  id_aluno uuid NOT NULL REFERENCES public.alunos(id) ON DELETE CASCADE,
  data date NOT NULL DEFAULT CURRENT_DATE,
  tipo text NOT NULL DEFAULT 'Saída',
  escola_destino text NOT NULL,
  codigo_inep_destino text,
  cidade_uf_destino text,
  motivo text,
  responsavel_solicitante text,
  observacoes text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transferencias_id_aluno ON public.transferencias(id_aluno);

NOTIFY pgrst, 'reload schema';
```

### 4.3. Remoção de Trigger Obsoleta em `public.enturmacao`
```sql
DROP TRIGGER IF EXISTS trg_sincronizar_enturmacao_aluno ON public.enturmacao;
DROP FUNCTION IF EXISTS public.trg_sincronizar_matricula_aluno();
```

### 4.4. Importação em Lote de Enturmação via CSV
```sql
CREATE TABLE IF NOT EXISTS public.temp_import_enturmacao (
  matricula text,
  ano_vigencia integer,
  curso text,
  serie text,
  turma text,
  turno text,
  data_matricula date,
  observacoes text
);

-- Após importar o CSV na tabela temporária pelo Table Editor:
INSERT INTO public.enturmacao (
  aluno_id, ano_vigencia, curso, serie, turma, turno, data_matricula, observacoes
)
SELECT
  a.id,
  COALESCE(t.ano_vigencia, 2026),
  COALESCE(NULLIF(TRIM(t.curso), ''), 'Genérico'),
  t.serie,
  t.turma,
  COALESCE(NULLIF(TRIM(t.turno), ''), 'Manhã'),
  COALESCE(t.data_matricula, CURRENT_DATE),
  t.observacoes
FROM public.temp_import_enturmacao t
INNER JOIN public.alunos a ON TRIM(a.matricula) = TRIM(t.matricula)
ON CONFLICT (aluno_id, ano_vigencia) DO UPDATE SET
  curso = EXCLUDED.curso,
  serie = EXCLUDED.serie,
  turma = EXCLUDED.turma,
  turno = EXCLUDED.turno,
  data_matricula = EXCLUDED.data_matricula,
  observacoes = EXCLUDED.observacoes,
  atualizado_em = now();

DROP TABLE IF EXISTS public.temp_import_enturmacao;
```

---

## 5. Regras de Negócio Aplicadas no `DataCatalog.js`
* **Status Dinâmico do Aluno (`alunos.colunas.status`):**
  1. **Transferido:** Se houver registro em `transferencias` com `tipo = 'Saída'`.
  2. **Ativo:** Se não houver saída e existir enturmação no ano vigente (`ano_vigencia === anoAtual`).
  3. **Inativo:** Caso contrário.
* **Novos Módulos Mapeados:** `frequencias`, `ocorrencias`, `atendimentos` (Diário de Classe) e `auditoria_logs` (`somenteLeitura: true`).
