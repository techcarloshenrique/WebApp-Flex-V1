-- ============================================================================
-- Nexus ERP - Adiciona coluna tipo_arvore ('grupo' | 'item') em sistema_menus
-- ============================================================================

ALTER TABLE public.sistema_menus
  ADD COLUMN IF NOT EXISTS tipo_arvore TEXT NOT NULL DEFAULT 'item';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sistema_menus_tipo_arvore_check'
  ) THEN
    ALTER TABLE public.sistema_menus
      ADD CONSTRAINT sistema_menus_tipo_arvore_check
      CHECK (tipo_arvore IN ('grupo', 'item'));
  END IF;
END $$;

-- Classifica automaticamente como 'grupo' módulos e itens que possuem filhos ou não possuem rota
UPDATE public.sistema_menus m
   SET tipo_arvore = CASE
     WHEN m.tipo_no = 'modulo'
       OR m.rota IS NULL
       OR EXISTS (SELECT 1 FROM public.sistema_menus f WHERE f.pai_id = m.id)
     THEN 'grupo'
     ELSE 'item'
   END;
