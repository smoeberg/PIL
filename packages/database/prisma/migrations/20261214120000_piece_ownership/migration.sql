-- Stykker får ejerskab: den lærer, der oprettede stykket.
ALTER TABLE "Piece" ADD COLUMN "createdById" UUID;
CREATE INDEX "Piece_createdById_idx" ON "Piece"("createdById");
ALTER TABLE "Piece" ADD CONSTRAINT "Piece_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
