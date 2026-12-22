-- Medição do funil de angariação: eventos anónimos de profundidade (página e vídeo).
-- Guarda apenas sinais de navegação (sem dados pessoais). Só acrescenta; não apaga nem altera dados existentes.
CREATE TABLE IF NOT EXISTS "FunnelEvent" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL DEFAULT '',
    "funil" TEXT NOT NULL DEFAULT 'angariar',
    "event" TEXT NOT NULL,
    "step" INTEGER,
    "stepId" TEXT NOT NULL DEFAULT '',
    "total" INTEGER,
    "percent" INTEGER,
    "seconds" INTEGER,
    "utm" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FunnelEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "FunnelEvent_createdAt_idx" ON "FunnelEvent"("createdAt");
CREATE INDEX IF NOT EXISTS "FunnelEvent_event_idx" ON "FunnelEvent"("event");
CREATE INDEX IF NOT EXISTS "FunnelEvent_sessionId_idx" ON "FunnelEvent"("sessionId");
