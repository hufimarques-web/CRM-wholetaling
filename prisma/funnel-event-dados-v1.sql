-- Respostas inacabadas: guarda as respostas ja dadas nos eventos do funil,
-- para a equipa ver quem comecou a candidatura e nao terminou.
-- So acrescenta uma coluna; nao apaga nem altera dados existentes.
ALTER TABLE "FunnelEvent" ADD COLUMN IF NOT EXISTS "dados" JSONB NOT NULL DEFAULT '[]'
