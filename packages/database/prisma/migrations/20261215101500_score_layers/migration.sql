CREATE TYPE "ScoreLayerKind" AS ENUM ('TEACHER', 'STUDENT');
CREATE TYPE "ScoreProposalStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'SUPERSEDED', 'EXPIRED');

CREATE TABLE "ScoreLayer" (
  "id" UUID NOT NULL,
  "assignmentId" UUID NOT NULL,
  "kind" "ScoreLayerKind" NOT NULL,
  "basePieceVersionId" UUID NOT NULL,
  "currentRevision" INTEGER NOT NULL DEFAULT 1,
  "createdById" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ScoreLayer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ScoreLayerRevision" (
  "id" UUID NOT NULL,
  "layerId" UUID NOT NULL,
  "revision" INTEGER NOT NULL,
  "content" JSONB NOT NULL,
  "createdById" UUID NOT NULL,
  "parentRevisionId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ScoreLayerRevision_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ScoreLayerProposal" (
  "id" UUID NOT NULL,
  "layerId" UUID NOT NULL,
  "targetRevisionId" UUID NOT NULL,
  "changes" JSONB NOT NULL,
  "reason" TEXT,
  "status" "ScoreProposalStatus" NOT NULL DEFAULT 'PENDING',
  "createdById" UUID NOT NULL,
  "decidedById" UUID,
  "decidedAt" TIMESTAMP(3),
  "acceptedRevisionId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ScoreLayerProposal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScoreLayer_assignmentId_kind_key" ON "ScoreLayer"("assignmentId", "kind");
CREATE INDEX "ScoreLayer_basePieceVersionId_idx" ON "ScoreLayer"("basePieceVersionId");
CREATE UNIQUE INDEX "ScoreLayerRevision_layerId_revision_key" ON "ScoreLayerRevision"("layerId", "revision");
CREATE INDEX "ScoreLayerRevision_layerId_createdAt_idx" ON "ScoreLayerRevision"("layerId", "createdAt");
CREATE INDEX "ScoreLayerRevision_parentRevisionId_idx" ON "ScoreLayerRevision"("parentRevisionId");
CREATE UNIQUE INDEX "ScoreLayerProposal_acceptedRevisionId_key" ON "ScoreLayerProposal"("acceptedRevisionId");
CREATE INDEX "ScoreLayerProposal_layerId_status_createdAt_idx" ON "ScoreLayerProposal"("layerId", "status", "createdAt");
CREATE INDEX "ScoreLayerProposal_targetRevisionId_idx" ON "ScoreLayerProposal"("targetRevisionId");

ALTER TABLE "ScoreLayer"
  ADD CONSTRAINT "ScoreLayer_assignmentId_fkey"
  FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayer_basePieceVersionId_fkey"
  FOREIGN KEY ("basePieceVersionId") REFERENCES "PieceVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayer_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ScoreLayerRevision"
  ADD CONSTRAINT "ScoreLayerRevision_layerId_fkey"
  FOREIGN KEY ("layerId") REFERENCES "ScoreLayer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayerRevision_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayerRevision_parentRevisionId_fkey"
  FOREIGN KEY ("parentRevisionId") REFERENCES "ScoreLayerRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ScoreLayerProposal"
  ADD CONSTRAINT "ScoreLayerProposal_layerId_fkey"
  FOREIGN KEY ("layerId") REFERENCES "ScoreLayer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayerProposal_targetRevisionId_fkey"
  FOREIGN KEY ("targetRevisionId") REFERENCES "ScoreLayerRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayerProposal_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayerProposal_decidedById_fkey"
  FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "ScoreLayerProposal_acceptedRevisionId_fkey"
  FOREIGN KEY ("acceptedRevisionId") REFERENCES "ScoreLayerRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
