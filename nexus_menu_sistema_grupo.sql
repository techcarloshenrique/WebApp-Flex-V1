-- ============================================================================
-- Nexus ERP - Grupo "Sistema" como Primeiro Item do Menu Principal (posicao = 'top')
-- Idempotente e compatível com a trigger trg_proteger_menu_sistema
-- ============================================================================

DO $$
DECLARE
  v_mod_principal_id UUID;
  v_grupo_sistema_id UUID;
BEGIN
  -- 1. Garante existência do módulo raiz principal (posicao = 'top')
  INSERT INTO public.sistema_menus (
    chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo
  )
  VALUES (
    'principal', NULL, 'modulo', 'SISTEMA', 'top', 'Menu Principal', NULL, NULL, NULL, 1, true
  )
  ON CONFLICT (chave) DO UPDATE
    SET posicao = 'top',
        origem = 'SISTEMA',
        ativo = true
  RETURNING id INTO v_mod_principal_id;

  -- 2. Reordena os grupos existentes do menu principal para abrir espaço na posição 1
  UPDATE public.sistema_menus
     SET ordem = 2
   WHERE chave = 'grupo_academico';

  UPDATE public.sistema_menus
     SET ordem = 3
   WHERE chave = 'grupo_controle_acesso';

  -- 3. Cria ou move o grupo pai "Sistema" para a 1ª posição do módulo principal (top)
  INSERT INTO public.sistema_menus (
    chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo
  )
  VALUES (
    'grupo_sistema',
    v_mod_principal_id,
    'item',
    'SISTEMA',
    'top',
    'Sistema',
    NULL,
    NULL,
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    1,
    true
  )
  ON CONFLICT (chave) DO UPDATE
    SET pai_id = EXCLUDED.pai_id,
        titulo = EXCLUDED.titulo,
        icone_svg = EXCLUDED.icone_svg,
        posicao = 'top',
        origem = 'SISTEMA',
        ordem = 1,
        ativo = true
  RETURNING id INTO v_grupo_sistema_id;

  -- 4. Vincula "Configurações" dentro do grupo "Sistema" (top, ordem 1)
  INSERT INTO public.sistema_menus (
    chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo
  )
  VALUES (
    'configuracoes_sistema',
    v_grupo_sistema_id,
    'item',
    'SISTEMA',
    'top',
    'Configurações',
    'Parâmetros e domínios do sistema',
    '#configuracoes_sistema',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    1,
    true
  )
  ON CONFLICT (chave) DO UPDATE
    SET pai_id = EXCLUDED.pai_id,
        titulo = EXCLUDED.titulo,
        subtitulo = EXCLUDED.subtitulo,
        rota = EXCLUDED.rota,
        icone_svg = EXCLUDED.icone_svg,
        posicao = 'top',
        origem = 'SISTEMA',
        ordem = 1,
        ativo = true;

  -- 5. Vincula "Menus do Sistema" dentro do grupo "Sistema" (top, ordem 2)
  INSERT INTO public.sistema_menus (
    chave, pai_id, tipo_no, origem, posicao, titulo, subtitulo, rota, icone_svg, ordem, ativo
  )
  VALUES (
    'menus_sistema',
    v_grupo_sistema_id,
    'item',
    'SISTEMA',
    'top',
    'Menus do Sistema',
    'Estrutura de navegação, ícones e separadores',
    '#menus_sistema',
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>',
    2,
    true
  )
  ON CONFLICT (chave) DO UPDATE
    SET pai_id = EXCLUDED.pai_id,
        titulo = EXCLUDED.titulo,
        subtitulo = EXCLUDED.subtitulo,
        rota = EXCLUDED.rota,
        icone_svg = EXCLUDED.icone_svg,
        posicao = 'top',
        origem = 'SISTEMA',
        ordem = 2,
        ativo = true;

  -- 6. Inativa o módulo vazio 'sistema' do rodapé (respeitando a trigger de proteção contra DELETE)
  UPDATE public.sistema_menus m
     SET ativo = false
   WHERE m.chave = 'sistema'
     AND m.tipo_no = 'modulo'
     AND NOT EXISTS (
       SELECT 1 FROM public.sistema_menus f WHERE f.pai_id = m.id AND f.ativo = true
     );
END $$;
