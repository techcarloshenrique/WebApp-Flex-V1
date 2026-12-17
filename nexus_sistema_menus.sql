-- ============================================================================
-- NEXUS ERP - MIGRAÇÃO DO MENU.XML PARA BANCO DE DADOS (SUPABASE / POSTGRESQL)
-- Arquivo: nexus_sistema_menus.sql
-- Descrição: Cria a tabela hierárquica sistema_menus, índices, triggers de
--            proteção para registros SISTEMA e carga inicial do Menu.xml.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. TABELA HIERÁRQUICA DE MENUS
CREATE TABLE IF NOT EXISTS public.sistema_menus (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave text NOT NULL,
  pai_id uuid NULL REFERENCES public.sistema_menus(id) ON DELETE CASCADE,
  tipo_no text NOT NULL DEFAULT 'item',
  origem text NOT NULL DEFAULT 'USUARIO',
  posicao text NOT NULL DEFAULT 'top',
  titulo text NULL,
  subtitulo text NULL,
  rota text NULL,
  icone_svg text NULL,
  ordem integer NOT NULL DEFAULT 0,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_sistema_menus_chave UNIQUE (chave),
  CONSTRAINT ck_sistema_menus_tipo_no CHECK (tipo_no IN ('modulo', 'item', 'separador')),
  CONSTRAINT ck_sistema_menus_origem CHECK (origem IN ('SISTEMA', 'USUARIO')),
  CONSTRAINT ck_sistema_menus_posicao CHECK (posicao IN ('top', 'bottom')),
  CONSTRAINT ck_sistema_menus_titulo_obrigatorio CHECK (
    tipo_no = 'separador' OR (titulo IS NOT NULL AND btrim(titulo) <> '')
  ),
  CONSTRAINT ck_sistema_menus_separador_sem_rota CHECK (
    tipo_no <> 'separador' OR rota IS NULL
  )
);

COMMENT ON TABLE public.sistema_menus IS 'Estrutura hierárquica de menus do Nexus ERP (módulos, grupos, itens, subitens e separadores).';
COMMENT ON COLUMN public.sistema_menus.chave IS 'Identificador único funcional (ex: alunos, grupo_academico).';
COMMENT ON COLUMN public.sistema_menus.pai_id IS 'Auto-referência para hierarquia (NULL para módulos raiz).';
COMMENT ON COLUMN public.sistema_menus.tipo_no IS 'Tipo do nó: modulo, item ou separador.';
COMMENT ON COLUMN public.sistema_menus.origem IS 'SISTEMA (protegido contra exclusão) ou USUARIO (editável/excluível).';
COMMENT ON COLUMN public.sistema_menus.posicao IS 'Posicionamento no layout sidebar: top ou bottom.';

-- 2. ÍNDICES DE PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_sistema_menus_pai_id
  ON public.sistema_menus (pai_id);

CREATE INDEX IF NOT EXISTS idx_sistema_menus_ativo_posicao_ordem
  ON public.sistema_menus (ativo, posicao, ordem);

-- 3. TRIGGER DE ATUALIZAÇÃO DE TIMESTAMP
CREATE OR REPLACE FUNCTION public.fn_sistema_menus_atualizado_em()
RETURNS TRIGGER AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sistema_menus_atualizado_em ON public.sistema_menus;
CREATE TRIGGER trg_sistema_menus_atualizado_em
BEFORE UPDATE ON public.sistema_menus
FOR EACH ROW EXECUTE FUNCTION public.fn_sistema_menus_atualizado_em();

-- 4. TRIGGER DE PROTEÇÃO CONTRA EXCLUSÃO OU ALTERAÇÃO ESTRUTURAL DE ITENS SISTEMA
CREATE OR REPLACE FUNCTION public.fn_proteger_menu_sistema()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.origem = 'SISTEMA' THEN
      RAISE EXCEPTION 'Operação bloqueada: itens de menu com origem SISTEMA (%) não podem ser excluídos.', OLD.chave;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.origem = 'SISTEMA' THEN
      IF NEW.chave IS DISTINCT FROM OLD.chave THEN
        RAISE EXCEPTION 'Operação bloqueada: a chave de um item SISTEMA (%) não pode ser alterada.', OLD.chave;
      END IF;
      IF NEW.origem IS DISTINCT FROM OLD.origem THEN
        RAISE EXCEPTION 'Operação bloqueada: a origem de um item SISTEMA (%) não pode ser alterada.', OLD.chave;
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_proteger_menu_sistema ON public.sistema_menus;
CREATE TRIGGER trg_proteger_menu_sistema
BEFORE UPDATE OR DELETE ON public.sistema_menus
FOR EACH ROW EXECUTE FUNCTION public.fn_proteger_menu_sistema();

-- 5. CARGA INICIAL IDEMPOTENTE (MIGRAÇÃO INTEGRAL DO MENU.XML ATUAL)
DO $$
DECLARE
  v_mod_principal uuid;
  v_mod_sistema uuid;
  v_grp_academico uuid;
  v_grp_acesso uuid;
BEGIN
  -- Módulo Principal (Top)
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES ('principal', NULL, 'modulo', 'SISTEMA', 'top', 'Menu Principal', NULL, NULL, NULL, 10, true)
  ON CONFLICT (chave) DO UPDATE SET
    tipo_no = EXCLUDED.tipo_no,
    posicao = EXCLUDED.posicao,
    titulo = EXCLUDED.titulo,
    ordem = EXCLUDED.ordem,
    ativo = EXCLUDED.ativo
  RETURNING id INTO v_mod_principal;

  -- Grupo Acadêmico
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'grupo_academico',
    v_mod_principal,
    'item',
    'SISTEMA',
    'top',
    'Acadêmico',
    NULL,
    NULL,
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>',
    10,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    titulo = EXCLUDED.titulo,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem
  RETURNING id INTO v_grp_academico;

  -- Subitem: Alunos
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'alunos',
    v_grp_academico,
    'item',
    'SISTEMA',
    'top',
    'Alunos',
    'Cadastro e matrícula de estudantes',
    '#alunos',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    10,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    titulo = EXCLUDED.titulo,
    subtitulo = EXCLUDED.subtitulo,
    rota = EXCLUDED.rota,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem;

  -- Subitem: Ocorrências
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'ocorrencias',
    v_grp_academico,
    'item',
    'SISTEMA',
    'top',
    'Ocorrências',
    'Registro disciplinar e pedagógico',
    '#ocorrencias',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    20,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    titulo = EXCLUDED.titulo,
    subtitulo = EXCLUDED.subtitulo,
    rota = EXCLUDED.rota,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem;

  -- Grupo Controle de Acesso
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'grupo_controle_acesso',
    v_mod_principal,
    'item',
    'SISTEMA',
    'top',
    'Controle de Acesso',
    NULL,
    NULL,
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    20,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    titulo = EXCLUDED.titulo,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem
  RETURNING id INTO v_grp_acesso;

  -- Subitem: Meu Perfil
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'meu_perfil',
    v_grp_acesso,
    'item',
    'SISTEMA',
    'top',
    'Meu Perfil',
    'Foto de perfil e alteração de senha',
    '#meu_perfil',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    10,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    titulo = EXCLUDED.titulo,
    subtitulo = EXCLUDED.subtitulo,
    rota = EXCLUDED.rota,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem;

  -- Subitem: Usuários
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'usuarios',
    v_grp_acesso,
    'item',
    'SISTEMA',
    'top',
    'Usuários',
    'Gerenciamento de acessos e permissões',
    '#usuarios',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>',
    20,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    titulo = EXCLUDED.titulo,
    subtitulo = EXCLUDED.subtitulo,
    rota = EXCLUDED.rota,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem;

  -- Subitem: Logs de Auditoria
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'auditoria_logs',
    v_grp_acesso,
    'item',
    'SISTEMA',
    'top',
    'Logs de Auditoria',
    'Histórico de alterações e acessos',
    '#auditoria_logs',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>',
    30,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    titulo = EXCLUDED.titulo,
    subtitulo = EXCLUDED.subtitulo,
    rota = EXCLUDED.rota,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem;

  -- Módulo Sistema (Bottom / Rodapé Fixo)
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES ('sistema', NULL, 'modulo', 'SISTEMA', 'bottom', 'Sistema', NULL, NULL, NULL, 90, true)
  ON CONFLICT (chave) DO UPDATE SET
    tipo_no = EXCLUDED.tipo_no,
    posicao = EXCLUDED.posicao,
    titulo = EXCLUDED.titulo,
    ordem = EXCLUDED.ordem,
    ativo = EXCLUDED.ativo
  RETURNING id INTO v_mod_sistema;

  -- Item: Configurações
  INSERT INTO public.sistema_menus (chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo)
  VALUES (
    'configuracoes_sistema',
    v_mod_sistema,
    'item',
    'SISTEMA',
    'bottom',
    'Configurações',
    'Parâmetros e domínios do sistema',
    '#configuracoes_sistema',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    10,
    true
  )
  ON CONFLICT (chave) DO UPDATE SET
    pai_id = EXCLUDED.pai_id,
    posicao = EXCLUDED.posicao,
    titulo = EXCLUDED.titulo,
    subtitulo = EXCLUDED.subtitulo,
    rota = EXCLUDED.rota,
    icone_svg = EXCLUDED.icone_svg,
    ordem = EXCLUDED.ordem;
END $$;
