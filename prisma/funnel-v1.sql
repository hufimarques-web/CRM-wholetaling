-- Funil de angariação: respostas completas da candidatura e agenda de avaliações.
-- Só acrescenta, não apaga nem altera dados existentes.
ALTER TABLE "OwnerLead" ADD COLUMN IF NOT EXISTS "funnel" JSONB NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS "OwnerBooking" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "zone" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Marcada',
    "source" TEXT NOT NULL DEFAULT 'Funil',
    "assignedTo" TEXT NOT NULL DEFAULT 'Hugo',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OwnerBooking_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "OwnerBooking_date_idx" ON "OwnerBooking"("date");

-- Uma avaliação ativa por hora: evita duas marcações para o mesmo momento.
CREATE UNIQUE INDEX IF NOT EXISTS "OwnerBooking_active_slot" ON "OwnerBooking"("date", "time") WHERE "status" <> 'Cancelada';

ALTER TABLE "OwnerBooking" ADD CONSTRAINT "OwnerBooking_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "OwnerLead"("id") ON DELETE SET NULL ON UPDATE CASCADE
