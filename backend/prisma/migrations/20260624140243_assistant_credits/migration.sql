-- CreateEnum
CREATE TYPE "AssistantCreditSource" AS ENUM ('SIGNUP_BONUS', 'ADMIN_GRANT', 'USAGE', 'PAYMENT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "assistantBalanceUsd" DECIMAL(12,6) NOT NULL DEFAULT 0,
ADD COLUMN     "assistantTotalSpentUsd" DECIMAL(12,6) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AiModel" (
    "id" TEXT NOT NULL,
    "providerModelId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "inputPricePerMillion" DECIMAL(12,6) NOT NULL,
    "outputPricePerMillion" DECIMAL(12,6) NOT NULL,
    "cacheReadPricePerMillion" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "cacheWritePricePerMillion" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiModel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantUsage" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "assistantMessageId" TEXT,
    "modelId" TEXT NOT NULL,
    "providerModelId" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "stepCount" INTEGER NOT NULL DEFAULT 1,
    "costUsd" DECIMAL(12,6) NOT NULL,
    "gatewayGenerationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantCreditLedger" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountUsd" DECIMAL(12,6) NOT NULL,
    "balanceAfterUsd" DECIMAL(12,6) NOT NULL,
    "source" "AssistantCreditSource" NOT NULL,
    "description" TEXT,
    "metadata" JSONB,
    "createdByAdminId" TEXT,
    "assistantUsageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantCreditLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiModel_providerModelId_key" ON "AiModel"("providerModelId");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantUsage_assistantMessageId_key" ON "AssistantUsage"("assistantMessageId");

-- CreateIndex
CREATE INDEX "AssistantUsage_userId_createdAt_idx" ON "AssistantUsage"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantUsage_createdAt_idx" ON "AssistantUsage"("createdAt");

-- CreateIndex
CREATE INDEX "AssistantUsage_modelId_idx" ON "AssistantUsage"("modelId");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantCreditLedger_assistantUsageId_key" ON "AssistantCreditLedger"("assistantUsageId");

-- CreateIndex
CREATE INDEX "AssistantCreditLedger_userId_createdAt_idx" ON "AssistantCreditLedger"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantCreditLedger_source_idx" ON "AssistantCreditLedger"("source");

-- AddForeignKey
ALTER TABLE "AssistantUsage" ADD CONSTRAINT "AssistantUsage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantUsage" ADD CONSTRAINT "AssistantUsage_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "AiModel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantUsage" ADD CONSTRAINT "AssistantUsage_assistantMessageId_fkey" FOREIGN KEY ("assistantMessageId") REFERENCES "AssistantMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantCreditLedger" ADD CONSTRAINT "AssistantCreditLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantCreditLedger" ADD CONSTRAINT "AssistantCreditLedger_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantCreditLedger" ADD CONSTRAINT "AssistantCreditLedger_assistantUsageId_fkey" FOREIGN KEY ("assistantUsageId") REFERENCES "AssistantUsage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
