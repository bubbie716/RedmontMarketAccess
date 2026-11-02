-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserTag" AS ENUM ('ROBINHOOD_ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'RESTRICTED', 'FROZEN', 'PENDING_REVIEW');

-- CreateEnum
CREATE TYPE "LegalAcceptanceType" AS ENUM ('AGREED', 'ACKNOWLEDGED', 'CONSENTED');

-- CreateEnum
CREATE TYPE "LegalConsentScope" AS ENUM ('CORE', 'TERMINAL', 'CRYPTO');

-- CreateEnum
CREATE TYPE "LegalConsentSubjectType" AS ENUM ('USER');

-- CreateEnum
CREATE TYPE "UserNotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'DISCORD');

-- CreateEnum
CREATE TYPE "UserNotificationType" AS ENUM ('TERMINAL_SCHEDULED_TRADE_CREATED', 'TERMINAL_SCHEDULED_TRADE_PAUSED', 'TERMINAL_SCHEDULED_TRADE_RESUMED', 'TERMINAL_SCHEDULED_TRADE_CANCELLED', 'TERMINAL_SCHEDULED_TRADE_ORDER_SUBMITTED', 'TERMINAL_SCHEDULED_TRADE_ATTEMPT_SKIPPED', 'TERMINAL_SCHEDULED_TRADE_ATTEMPT_FAILED', 'TERMINAL_SCHEDULED_TRADE_COMPLETED', 'TERMINAL_SCHEDULED_TRADE_ENDED', 'TERMINAL_CRYPTO_ORDER_FILLED', 'TERMINAL_CRYPTO_ORDER_REJECTED', 'TERMINAL_CRYPTO_ORDER_FAILED', 'TERMINAL_PORTFOLIO_CREATED');

-- CreateEnum
CREATE TYPE "AuditEntityType" AS ENUM ('USER', 'PLATFORM', 'TERMINAL_SCHEDULED_TRADE_INSTRUCTION', 'TERMINAL_CRYPTO_ORDER', 'TERMINAL_CRYPTO_ASSET', 'TERMINAL_CRYPTO_RECONCILIATION', 'TERMINAL_CRYPTO_REVENUE_SWEEP', 'TERMINAL_CRYPTO_CONTRIBUTION', 'TERMINAL_CRYPTO_CONFIG', 'TERMINAL_CRYPTO_RECON_ISSUE', 'LEGAL_ACCEPTANCE', 'ONBOARDING');

-- CreateEnum
CREATE TYPE "NotificationDeliveryQueueStatus" AS ENUM ('PENDING', 'RETRYING', 'SENT', 'PERMANENT_FAILURE');

-- CreateEnum
CREATE TYPE "DiscordOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'HANDED_OFF', 'FAILED', 'DEAD');

-- CreateEnum
CREATE TYPE "TerminalInstrumentKind" AS ENUM ('STOCK', 'CRYPTO');

-- CreateEnum
CREATE TYPE "TerminalExecutionVenue" AS ENUM ('TSE', 'ROBINHOOD_CRYPTO');

-- CreateEnum
CREATE TYPE "TerminalCryptoAssetKind" AS ENUM ('STABLE', 'BONDING_CURVE');

-- CreateEnum
CREATE TYPE "TerminalCryptoAssetStatus" AS ENUM ('DRAFT', 'ACTIVE', 'HALTED', 'REDEMPTION_ONLY', 'CLOSED');

-- CreateEnum
CREATE TYPE "TerminalCryptoWalletStatus" AS ENUM ('ACTIVE', 'FROZEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "TerminalCryptoMarketLedgerKind" AS ENUM ('BUY_SETTLEMENT', 'SELL_SETTLEMENT', 'MINT', 'BURN', 'STABILIZATION_ACCRUAL', 'REVENUE_ACCRUAL', 'ADJUSTMENT', 'CORRECTION_REVERSAL', 'EXTERNAL_PROTECTED_CONTRIBUTION', 'EXTERNAL_STABILIZATION_CONTRIBUTION', 'REVENUE_SWEEP', 'REVENUE_TO_STABILIZATION');

-- CreateEnum
CREATE TYPE "TerminalCryptoReconciliationRunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'PARTIAL');

-- CreateEnum
CREATE TYPE "TerminalCryptoReconciliationIssueSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "TerminalCryptoReconciliationIssueStatus" AS ENUM ('OPEN', 'RESOLVED');

-- CreateEnum
CREATE TYPE "TerminalCryptoExternalContributionKind" AS ENUM ('PROTECTED_RESERVE', 'STABILIZATION_FUND', 'REVENUE_TO_STABILIZATION');

-- CreateEnum
CREATE TYPE "TerminalCryptoMarketLedgerAccount" AS ENUM ('TREASURY_INVENTORY', 'CIRCULATING_SUPPLY', 'PROTECTED_RESERVE', 'STABILIZATION_FUND', 'TERMINAL_REVENUE');

-- CreateEnum
CREATE TYPE "TerminalCryptoWalletLedgerKind" AS ENUM ('BUY_CREDIT', 'SELL_DEBIT', 'ADJUSTMENT', 'CORRECTION_REVERSAL');

-- CreateEnum
CREATE TYPE "TerminalCryptoWalletLedgerAccount" AS ENUM ('AVAILABLE', 'RESERVED');

-- CreateEnum
CREATE TYPE "TerminalCryptoWalletLedgerUnit" AS ENUM ('COIN', 'FLORIN');

-- CreateEnum
CREATE TYPE "TerminalCryptoCandleInterval" AS ENUM ('M1', 'M5', 'M15', 'H1', 'H4', 'D1');

-- CreateEnum
CREATE TYPE "TerminalPortfolioOwnerType" AS ENUM ('PERSONAL');

-- CreateEnum
CREATE TYPE "TerminalPortfolioStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TerminalCashCurrency" AS ENUM ('FLORIN');

-- CreateEnum
CREATE TYPE "TerminalCashLedgerEntryKind" AS ENUM ('CASH_DEPOSIT', 'CASH_WITHDRAWAL', 'BUY_FILL', 'SELL_FILL', 'DIVIDEND', 'TRADING_FEE', 'ADJUSTMENT', 'REALIZED_GAIN_LOSS', 'RESERVE', 'RELEASE_RESERVE');

-- CreateEnum
CREATE TYPE "TerminalCashLedgerEntryStatus" AS ENUM ('POSTED', 'PENDING', 'VOIDED');

-- CreateEnum
CREATE TYPE "TerminalScheduledTradeScheduleType" AS ENUM ('ONE_TIME', 'RECURRING');

-- CreateEnum
CREATE TYPE "TerminalScheduledTradeFrequency" AS ENUM ('WEEKLY', 'BIWEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "TerminalScheduledTradeStatus" AS ENUM ('ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED', 'ENDED');

-- CreateEnum
CREATE TYPE "TerminalScheduledTradeOccurrenceStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUBMITTED', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "TerminalScheduledTradeSizingMode" AS ENUM ('QUANTITY', 'FLORIN_AMOUNT');

-- CreateEnum
CREATE TYPE "TerminalScheduledTradeFailureCategory" AS ENUM ('NONE', 'INSUFFICIENT_BUYING_POWER', 'INSUFFICIENT_HOLDINGS', 'MARKET_UNAVAILABLE', 'TSE_UNAVAILABLE', 'CONSENT_REQUIRED', 'PORTFOLIO_ARCHIVED', 'PORTFOLIO_RESTRICTED', 'SYMBOL_UNAVAILABLE', 'VALIDATION_FAILED', 'AUTHORIZATION_FAILED', 'TRANSIENT_ERROR', 'CRYPTO_UNAVAILABLE', 'ASSET_HALTED', 'REDEMPTION_ONLY', 'PRICE_IMPACT_TOO_HIGH', 'CRYPTO_CONSENT_REQUIRED', 'WALLET_FROZEN', 'REQUOTE_REQUIRED', 'OTHER');

-- CreateEnum
CREATE TYPE "TerminalOrderSide" AS ENUM ('BUY', 'SELL');

-- CreateEnum
CREATE TYPE "TerminalOrderType" AS ENUM ('MARKET', 'LIMIT');

-- CreateEnum
CREATE TYPE "TerminalOrderStatus" AS ENUM ('OPEN', 'FILLED', 'CANCELLED', 'REJECTED', 'PARTIAL');

-- CreateEnum
CREATE TYPE "TerminalOrderSource" AS ENUM ('TERMINAL', 'INTERNAL', 'SYSTEM');

-- CreateEnum
CREATE TYPE "TerminalPortfolioActivityKind" AS ENUM ('CASH_DEPOSIT', 'CASH_WITHDRAWAL', 'BUY_FILL', 'SELL_FILL', 'DIVIDEND', 'TRADING_FEE', 'ADJUSTMENT', 'REALIZED_GAIN_LOSS');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "discordId" TEXT NOT NULL,
    "discordUsername" TEXT NOT NULL,
    "discordAvatar" TEXT,
    "email" TEXT,
    "minecraftUsername" TEXT,
    "minecraftUuid" TEXT,
    "minecraftVerifiedAt" TIMESTAMP(3),
    "eligibilityConfirmedAt" TIMESTAMP(3),
    "coreOnboardingCompletedAt" TIMESTAMP(3),
    "onboardingCompletedAt" TIMESTAMP(3),
    "accountStatus" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastLoginAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LegalAcceptance" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subjectType" "LegalConsentSubjectType" NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "documentVersion" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "acceptanceType" "LegalAcceptanceType" NOT NULL,
    "consentScope" "LegalConsentScope" NOT NULL,
    "sourceSite" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersededAt" TIMESTAMP(3),
    "withdrawnAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LegalAcceptance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserTagAssignment" (
    "userId" TEXT NOT NULL,
    "tag" "UserTag" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserTagAssignment_pkey" PRIMARY KEY ("userId","tag")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialIdempotencyRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "resultJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialIdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "UserNotificationType" NOT NULL,
    "channel" "UserNotificationChannel" NOT NULL DEFAULT 'IN_APP',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "linkUrl" TEXT,
    "metadata" JSONB,
    "readAt" TIMESTAMP(3),
    "discordNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpsJobRun" (
    "id" TEXT NOT NULL,
    "jobKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "lastStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "lastMessage" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpsJobRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "targetUserId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" "AuditEntityType" NOT NULL,
    "entityId" TEXT,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDeliveryQueue" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'DISCORD_DM',
    "payload" JSONB NOT NULL,
    "dedupeKey" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRetryAt" TIMESTAMP(3),
    "lastError" TEXT,
    "status" "NotificationDeliveryQueueStatus" NOT NULL DEFAULT 'PENDING',
    "sourceAction" TEXT,
    "sourceEntityType" TEXT,
    "sourceEntityId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationDeliveryQueue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscordOutbox" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "targetBot" TEXT NOT NULL DEFAULT 'terminal',
    "channelClass" TEXT NOT NULL,
    "severity" TEXT,
    "correlationId" TEXT,
    "actorJson" JSONB,
    "subjectJson" JSONB,
    "displayPayload" JSONB NOT NULL,
    "internalRef" JSONB,
    "deliveryPolicy" TEXT NOT NULL DEFAULT 'queued',
    "status" "DiscordOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "discordMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscordOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalPortfolio" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerType" "TerminalPortfolioOwnerType" NOT NULL,
    "ownerUserId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "status" "TerminalPortfolioStatus" NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalPortfolio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserTerminalSettings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastSelectedPortfolioId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserTerminalSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalPortfolioCashAccount" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "availableCash" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "reservedCash" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "currency" "TerminalCashCurrency" NOT NULL DEFAULT 'FLORIN',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalPortfolioCashAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCashLedgerEntry" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "cashAccountId" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "availableCashAfter" DECIMAL(18,2) NOT NULL,
    "reservedCashAfter" DECIMAL(18,2) NOT NULL,
    "kind" "TerminalCashLedgerEntryKind" NOT NULL,
    "status" "TerminalCashLedgerEntryStatus" NOT NULL DEFAULT 'POSTED',
    "description" TEXT NOT NULL,
    "externalReference" TEXT,
    "idempotencyKey" TEXT,
    "relatedOrderId" TEXT,
    "actorUserId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'system',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCashLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalPosition" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "quantity" DECIMAL(28,8) NOT NULL DEFAULT 0,
    "averageCost" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "realizedGainLoss" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalOrder" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "instrumentKind" "TerminalInstrumentKind" NOT NULL DEFAULT 'STOCK',
    "executionVenue" "TerminalExecutionVenue" NOT NULL DEFAULT 'TSE',
    "side" "TerminalOrderSide" NOT NULL,
    "orderType" "TerminalOrderType" NOT NULL,
    "status" "TerminalOrderStatus" NOT NULL,
    "quantity" DECIMAL(28,8) NOT NULL,
    "filledQuantity" DECIMAL(28,8) NOT NULL DEFAULT 0,
    "limitPrice" DECIMAL(28,12),
    "averageFillPrice" DECIMAL(28,12),
    "estimatedValue" DECIMAL(18,2),
    "externalTseOrderId" TEXT,
    "clientKey" TEXT,
    "rejectReason" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "source" "TerminalOrderSource" NOT NULL DEFAULT 'TERMINAL',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "TerminalOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalOrderFill" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "quantity" DECIMAL(28,8) NOT NULL,
    "price" DECIMAL(28,12) NOT NULL,
    "fee" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "externalFillId" TEXT,
    "idempotencyKey" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalOrderFill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalPortfolioActivity" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "kind" "TerminalPortfolioActivityKind" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "symbol" TEXT,
    "quantity" DECIMAL(28,8),
    "price" DECIMAL(28,12),
    "orderId" TEXT,
    "description" TEXT NOT NULL,
    "cashAfter" DECIMAL(18,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalPortfolioActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalScheduledTradeInstruction" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "instrumentKind" "TerminalInstrumentKind" NOT NULL DEFAULT 'STOCK',
    "executionVenue" "TerminalExecutionVenue" NOT NULL DEFAULT 'TSE',
    "side" "TerminalOrderSide" NOT NULL,
    "orderType" "TerminalOrderType" NOT NULL DEFAULT 'MARKET',
    "sizingMode" "TerminalScheduledTradeSizingMode" NOT NULL DEFAULT 'QUANTITY',
    "quantity" DECIMAL(28,8) NOT NULL,
    "florinAmount" DECIMAL(18,2),
    "maxPriceImpactPercent" DECIMAL(8,4) NOT NULL DEFAULT 10,
    "scheduleType" "TerminalScheduledTradeScheduleType" NOT NULL,
    "frequency" "TerminalScheduledTradeFrequency",
    "startAt" TIMESTAMP(3) NOT NULL,
    "nextRunAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "timeZonePolicy" TEXT NOT NULL DEFAULT 'UTC',
    "status" "TerminalScheduledTradeStatus" NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 0,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMP(3),
    "lastAttemptStatus" "TerminalScheduledTradeOccurrenceStatus",
    "lastFailureCategory" "TerminalScheduledTradeFailureCategory" NOT NULL DEFAULT 'NONE',
    "lastFailureSummary" TEXT,
    "lastSubmittedOrderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "pausedAt" TIMESTAMP(3),
    "resumedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "TerminalScheduledTradeInstruction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalScheduledTradeOccurrence" (
    "id" TEXT NOT NULL,
    "instructionId" TEXT NOT NULL,
    "scheduledRunAt" TIMESTAMP(3) NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "status" "TerminalScheduledTradeOccurrenceStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "terminalOrderId" TEXT,
    "externalTseOrderId" TEXT,
    "failureCategory" "TerminalScheduledTradeFailureCategory",
    "customerFailureSummary" TEXT,
    "technicalDetails" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "nextRetryAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalScheduledTradeOccurrence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalWatchlist" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Watchlist',
    "isDefault" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalWatchlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalWatchlistItem" (
    "id" TEXT NOT NULL,
    "watchlistId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalWatchlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoAsset" (
    "id" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "kind" "TerminalCryptoAssetKind" NOT NULL,
    "status" "TerminalCryptoAssetStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 0,
    "maxSupply" DECIMAL(28,8),
    "pegOrStartingPrice" DECIMAL(28,12) NOT NULL,
    "curveRate" DECIMAL(36,18),
    "quantityPrecision" INTEGER NOT NULL DEFAULT 8,
    "displayPrecision" INTEGER NOT NULL DEFAULT 8,
    "totalFeeBps" INTEGER NOT NULL,
    "revenueFeeBps" INTEGER NOT NULL,
    "stabilizationFeeBps" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalCryptoAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoWallet" (
    "id" TEXT NOT NULL,
    "portfolioId" TEXT NOT NULL,
    "publicWalletId" TEXT NOT NULL,
    "status" "TerminalCryptoWalletStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalCryptoWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoWalletBalance" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "availableQuantity" DECIMAL(28,8) NOT NULL DEFAULT 0,
    "reservedQuantity" DECIMAL(28,8) NOT NULL DEFAULT 0,
    "averageCost" DECIMAL(28,12) NOT NULL DEFAULT 0,
    "realizedGainLoss" DECIMAL(28,12) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalCryptoWalletBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoMarketState" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "treasuryInventory" DECIMAL(28,8) NOT NULL DEFAULT 0,
    "circulatingSupply" DECIMAL(28,8) NOT NULL DEFAULT 0,
    "protectedReserve" DECIMAL(28,12) NOT NULL DEFAULT 0,
    "stabilizationFund" DECIMAL(28,12) NOT NULL DEFAULT 0,
    "accruedRevenue" DECIMAL(28,12) NOT NULL DEFAULT 0,
    "currentMarginalPrice" DECIMAL(28,12) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalCryptoMarketState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoOrderSettlement" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "priceBefore" DECIMAL(28,12) NOT NULL,
    "priceAfter" DECIMAL(28,12) NOT NULL,
    "averageExecutionPrice" DECIMAL(28,12) NOT NULL,
    "grossValue" DECIMAL(28,12) NOT NULL,
    "totalFee" DECIMAL(28,12) NOT NULL,
    "revenueAllocation" DECIMAL(28,12) NOT NULL,
    "stabilizationAllocation" DECIMAL(28,12) NOT NULL,
    "netReserveDelta" DECIMAL(28,12) NOT NULL,
    "executedQuantity" DECIMAL(28,8) NOT NULL,
    "treasuryInventoryBefore" DECIMAL(28,8) NOT NULL,
    "treasuryInventoryAfter" DECIMAL(28,8) NOT NULL,
    "circulatingSupplyBefore" DECIMAL(28,8) NOT NULL,
    "circulatingSupplyAfter" DECIMAL(28,8) NOT NULL,
    "protectedReserveBefore" DECIMAL(28,12) NOT NULL,
    "protectedReserveAfter" DECIMAL(28,12) NOT NULL,
    "roundingDust" DECIMAL(28,12) NOT NULL DEFAULT 0,
    "customerCashDelta" DECIMAL(28,12) NOT NULL,
    "realizedGainLoss" DECIMAL(28,12),
    "marketStateVersion" INTEGER NOT NULL,
    "requestHash" TEXT NOT NULL,
    "quoteFingerprint" TEXT,
    "idempotencyKey" TEXT,
    "externalReference" TEXT,
    "executedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoOrderSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoMarketLedgerEntry" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "settlementId" TEXT,
    "kind" "TerminalCryptoMarketLedgerKind" NOT NULL,
    "account" "TerminalCryptoMarketLedgerAccount" NOT NULL,
    "delta" DECIMAL(28,12) NOT NULL,
    "balanceAfter" DECIMAL(28,12) NOT NULL,
    "entryKey" TEXT NOT NULL,
    "externalReference" TEXT,
    "actorUserId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'system',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoMarketLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoWalletLedgerEntry" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "balanceId" TEXT,
    "assetId" TEXT NOT NULL,
    "settlementId" TEXT,
    "kind" "TerminalCryptoWalletLedgerKind" NOT NULL,
    "account" "TerminalCryptoWalletLedgerAccount" NOT NULL,
    "unit" "TerminalCryptoWalletLedgerUnit" NOT NULL DEFAULT 'COIN',
    "delta" DECIMAL(28,12) NOT NULL,
    "balanceAfter" DECIMAL(28,12) NOT NULL,
    "entryKey" TEXT NOT NULL,
    "actorUserId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'system',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoWalletLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoPriceCandle" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "interval" "TerminalCryptoCandleInterval" NOT NULL,
    "intervalStart" TIMESTAMP(3) NOT NULL,
    "open" DECIMAL(28,12) NOT NULL,
    "high" DECIMAL(28,12) NOT NULL,
    "low" DECIMAL(28,12) NOT NULL,
    "close" DECIMAL(28,12) NOT NULL,
    "tradedQuantity" DECIMAL(28,8) NOT NULL DEFAULT 0,
    "florinVolume" DECIMAL(28,12) NOT NULL DEFAULT 0,
    "tradeCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalCryptoPriceCandle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoAssetStatusChange" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "fromStatus" "TerminalCryptoAssetStatus" NOT NULL,
    "toStatus" "TerminalCryptoAssetStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "expectedVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoAssetStatusChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoReconciliationRun" (
    "id" TEXT NOT NULL,
    "status" "TerminalCryptoReconciliationRunStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "checksPerformed" INTEGER NOT NULL DEFAULT 0,
    "criticalCount" INTEGER NOT NULL DEFAULT 0,
    "warningCount" INTEGER NOT NULL DEFAULT 0,
    "infoCount" INTEGER NOT NULL DEFAULT 0,
    "summary" TEXT NOT NULL DEFAULT '',
    "actorUserId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'system',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoReconciliationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoReconciliationIssue" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "assetId" TEXT,
    "portfolioId" TEXT,
    "orderId" TEXT,
    "settlementId" TEXT,
    "walletId" TEXT,
    "checkKey" TEXT NOT NULL,
    "severity" "TerminalCryptoReconciliationIssueSeverity" NOT NULL,
    "summary" TEXT NOT NULL,
    "technicalDetails" TEXT,
    "status" "TerminalCryptoReconciliationIssueStatus" NOT NULL DEFAULT 'OPEN',
    "fingerprint" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByRunId" TEXT,
    "resolvedByUserId" TEXT,
    "resolutionNote" TEXT,
    "resolutionSource" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminalCryptoReconciliationIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoAssetConfigChange" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "configVersion" INTEGER NOT NULL,
    "previousTotalFeeBps" INTEGER NOT NULL,
    "previousRevenueFeeBps" INTEGER NOT NULL,
    "previousStabilizationFeeBps" INTEGER NOT NULL,
    "previousCurveRate" DECIMAL(36,18),
    "previousPegOrStartingPrice" DECIMAL(28,12) NOT NULL,
    "nextTotalFeeBps" INTEGER NOT NULL,
    "nextRevenueFeeBps" INTEGER NOT NULL,
    "nextStabilizationFeeBps" INTEGER NOT NULL,
    "nextCurveRate" DECIMAL(36,18),
    "nextPegOrStartingPrice" DECIMAL(28,12) NOT NULL,
    "changeSummary" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "expectedAssetVersion" INTEGER NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoAssetConfigChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoRevenueSweep" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "amount" DECIMAL(28,12) NOT NULL,
    "destinationPortfolioId" TEXT NOT NULL,
    "cashLedgerEntryId" TEXT,
    "marketLedgerEntryKey" TEXT,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "accruedRevenueBefore" DECIMAL(28,12) NOT NULL,
    "accruedRevenueAfter" DECIMAL(28,12) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoRevenueSweep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TerminalCryptoExternalContribution" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "kind" "TerminalCryptoExternalContributionKind" NOT NULL,
    "amount" DECIMAL(28,12) NOT NULL,
    "externalReference" TEXT,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminalCryptoExternalContribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_discordId_key" ON "User"("discordId");

-- CreateIndex
CREATE UNIQUE INDEX "User_minecraftUuid_key" ON "User"("minecraftUuid");

-- CreateIndex
CREATE INDEX "User_accountStatus_idx" ON "User"("accountStatus");

-- CreateIndex
CREATE INDEX "User_coreOnboardingCompletedAt_idx" ON "User"("coreOnboardingCompletedAt");

-- CreateIndex
CREATE INDEX "User_minecraftVerifiedAt_idx" ON "User"("minecraftVerifiedAt");

-- CreateIndex
CREATE INDEX "LegalAcceptance_userId_idx" ON "LegalAcceptance"("userId");

-- CreateIndex
CREATE INDEX "LegalAcceptance_documentId_idx" ON "LegalAcceptance"("documentId");

-- CreateIndex
CREATE INDEX "LegalAcceptance_consentScope_idx" ON "LegalAcceptance"("consentScope");

-- CreateIndex
CREATE INDEX "LegalAcceptance_acceptedAt_idx" ON "LegalAcceptance"("acceptedAt");

-- CreateIndex
CREATE INDEX "LegalAcceptance_userId_consentScope_idx" ON "LegalAcceptance"("userId", "consentScope");

-- CreateIndex
CREATE INDEX "LegalAcceptance_userId_documentId_idx" ON "LegalAcceptance"("userId", "documentId");

-- CreateIndex
CREATE INDEX "LegalAcceptance_subjectKey_idx" ON "LegalAcceptance"("subjectKey");

-- CreateIndex
CREATE INDEX "LegalAcceptance_subjectType_idx" ON "LegalAcceptance"("subjectType");

-- CreateIndex

-- CreateIndex
CREATE INDEX "LegalAcceptance_subjectKey_consentScope_idx" ON "LegalAcceptance"("subjectKey", "consentScope");

-- CreateIndex
CREATE INDEX "UserTagAssignment_tag_idx" ON "UserTagAssignment"("tag");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "FinancialIdempotencyRecord_userId_idx" ON "FinancialIdempotencyRecord"("userId");

-- CreateIndex
CREATE INDEX "FinancialIdempotencyRecord_expiresAt_idx" ON "FinancialIdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialIdempotencyRecord_userId_scope_idempotencyKey_key" ON "FinancialIdempotencyRecord"("userId", "scope", "idempotencyKey");

-- CreateIndex
CREATE INDEX "UserNotification_userId_readAt_idx" ON "UserNotification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "UserNotification_createdAt_idx" ON "UserNotification"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OpsJobRun_jobKey_key" ON "OpsJobRun"("jobKey");

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_idx" ON "AuditLog"("actorUserId");

-- CreateIndex
CREATE INDEX "AuditLog_targetUserId_idx" ON "AuditLog"("targetUserId");

-- CreateIndex
-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_idx" ON "AuditLog"("entityType");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDeliveryQueue_dedupeKey_key" ON "NotificationDeliveryQueue"("dedupeKey");

-- CreateIndex
CREATE INDEX "NotificationDeliveryQueue_status_nextRetryAt_idx" ON "NotificationDeliveryQueue"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "NotificationDeliveryQueue_userId_idx" ON "NotificationDeliveryQueue"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "DiscordOutbox_eventId_key" ON "DiscordOutbox"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "DiscordOutbox_idempotencyKey_key" ON "DiscordOutbox"("idempotencyKey");

-- CreateIndex
CREATE INDEX "DiscordOutbox_status_nextAttemptAt_idx" ON "DiscordOutbox"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "DiscordOutbox_targetBot_status_idx" ON "DiscordOutbox"("targetBot", "status");

-- CreateIndex
CREATE INDEX "DiscordOutbox_product_eventType_idx" ON "DiscordOutbox"("product", "eventType");

-- CreateIndex
CREATE INDEX "DiscordOutbox_correlationId_idx" ON "DiscordOutbox"("correlationId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformSetting_key_key" ON "PlatformSetting"("key");

-- CreateIndex
CREATE INDEX "PlatformSetting_updatedById_idx" ON "PlatformSetting"("updatedById");

-- CreateIndex
CREATE INDEX "TerminalPortfolio_ownerUserId_status_idx" ON "TerminalPortfolio"("ownerUserId", "status");

-- CreateIndex

-- CreateIndex
CREATE INDEX "TerminalPortfolio_createdByUserId_idx" ON "TerminalPortfolio"("createdByUserId");

-- CreateIndex
CREATE INDEX "TerminalPortfolio_isDefault_idx" ON "TerminalPortfolio"("isDefault");

-- CreateIndex
CREATE UNIQUE INDEX "UserTerminalSettings_userId_key" ON "UserTerminalSettings"("userId");

-- CreateIndex
CREATE INDEX "UserTerminalSettings_lastSelectedPortfolioId_idx" ON "UserTerminalSettings"("lastSelectedPortfolioId");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalPortfolioCashAccount_portfolioId_key" ON "TerminalPortfolioCashAccount"("portfolioId");

-- CreateIndex
CREATE INDEX "TerminalCashLedgerEntry_portfolioId_createdAt_idx" ON "TerminalCashLedgerEntry"("portfolioId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCashLedgerEntry_cashAccountId_createdAt_idx" ON "TerminalCashLedgerEntry"("cashAccountId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCashLedgerEntry_relatedOrderId_idx" ON "TerminalCashLedgerEntry"("relatedOrderId");

-- CreateIndex
CREATE INDEX "TerminalCashLedgerEntry_externalReference_idx" ON "TerminalCashLedgerEntry"("externalReference");

-- CreateIndex
CREATE INDEX "TerminalCashLedgerEntry_kind_createdAt_idx" ON "TerminalCashLedgerEntry"("kind", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCashLedgerEntry_portfolioId_idempotencyKey_key" ON "TerminalCashLedgerEntry"("portfolioId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "TerminalPosition_symbol_idx" ON "TerminalPosition"("symbol");

-- CreateIndex
CREATE INDEX "TerminalPosition_portfolioId_updatedAt_idx" ON "TerminalPosition"("portfolioId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalPosition_portfolioId_symbol_key" ON "TerminalPosition"("portfolioId", "symbol");

-- CreateIndex
CREATE INDEX "TerminalOrder_portfolioId_status_submittedAt_idx" ON "TerminalOrder"("portfolioId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "TerminalOrder_symbol_submittedAt_idx" ON "TerminalOrder"("symbol", "submittedAt");

-- CreateIndex
CREATE INDEX "TerminalOrder_instrumentKind_executionVenue_submittedAt_idx" ON "TerminalOrder"("instrumentKind", "executionVenue", "submittedAt");

-- CreateIndex
CREATE INDEX "TerminalOrder_externalTseOrderId_idx" ON "TerminalOrder"("externalTseOrderId");

-- CreateIndex
CREATE INDEX "TerminalOrder_createdByUserId_submittedAt_idx" ON "TerminalOrder"("createdByUserId", "submittedAt");

-- CreateIndex
CREATE INDEX "TerminalOrder_status_updatedAt_idx" ON "TerminalOrder"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalOrder_portfolioId_clientKey_key" ON "TerminalOrder"("portfolioId", "clientKey");

-- CreateIndex
CREATE INDEX "TerminalOrderFill_orderId_executedAt_idx" ON "TerminalOrderFill"("orderId", "executedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalOrderFill_orderId_idempotencyKey_key" ON "TerminalOrderFill"("orderId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalOrderFill_externalFillId_key" ON "TerminalOrderFill"("externalFillId");

-- CreateIndex
CREATE INDEX "TerminalPortfolioActivity_portfolioId_occurredAt_idx" ON "TerminalPortfolioActivity"("portfolioId", "occurredAt");

-- CreateIndex
CREATE INDEX "TerminalPortfolioActivity_orderId_idx" ON "TerminalPortfolioActivity"("orderId");

-- CreateIndex
CREATE INDEX "TerminalPortfolioActivity_kind_occurredAt_idx" ON "TerminalPortfolioActivity"("kind", "occurredAt");

-- CreateIndex
CREATE INDEX "TerminalPortfolioActivity_symbol_occurredAt_idx" ON "TerminalPortfolioActivity"("symbol", "occurredAt");

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeInstruction_status_nextRunAt_idx" ON "TerminalScheduledTradeInstruction"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeInstruction_portfolioId_idx" ON "TerminalScheduledTradeInstruction"("portfolioId");

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeInstruction_createdByUserId_idx" ON "TerminalScheduledTradeInstruction"("createdByUserId");

-- CreateIndex

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeInstruction_symbol_idx" ON "TerminalScheduledTradeInstruction"("symbol");

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeInstruction_instrumentKind_executionV_idx" ON "TerminalScheduledTradeInstruction"("instrumentKind", "executionVenue");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalScheduledTradeOccurrence_idempotencyKey_key" ON "TerminalScheduledTradeOccurrence"("idempotencyKey");

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeOccurrence_status_idx" ON "TerminalScheduledTradeOccurrence"("status");

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeOccurrence_nextRetryAt_idx" ON "TerminalScheduledTradeOccurrence"("nextRetryAt");

-- CreateIndex
CREATE INDEX "TerminalScheduledTradeOccurrence_instructionId_status_idx" ON "TerminalScheduledTradeOccurrence"("instructionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalScheduledTradeOccurrence_instructionId_scheduledRun_key" ON "TerminalScheduledTradeOccurrence"("instructionId", "scheduledRunAt");

-- CreateIndex
CREATE INDEX "TerminalWatchlist_userId_isDefault_idx" ON "TerminalWatchlist"("userId", "isDefault");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalWatchlist_userId_name_key" ON "TerminalWatchlist"("userId", "name");

-- CreateIndex
CREATE INDEX "TerminalWatchlistItem_symbol_idx" ON "TerminalWatchlistItem"("symbol");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalWatchlistItem_watchlistId_symbol_key" ON "TerminalWatchlistItem"("watchlistId", "symbol");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoAsset_symbol_key" ON "TerminalCryptoAsset"("symbol");

-- CreateIndex
CREATE INDEX "TerminalCryptoAsset_status_idx" ON "TerminalCryptoAsset"("status");

-- CreateIndex
CREATE INDEX "TerminalCryptoAsset_kind_status_idx" ON "TerminalCryptoAsset"("kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoWallet_portfolioId_key" ON "TerminalCryptoWallet"("portfolioId");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoWallet_publicWalletId_key" ON "TerminalCryptoWallet"("publicWalletId");

-- CreateIndex
CREATE INDEX "TerminalCryptoWallet_status_idx" ON "TerminalCryptoWallet"("status");

-- CreateIndex
CREATE INDEX "TerminalCryptoWallet_publicWalletId_idx" ON "TerminalCryptoWallet"("publicWalletId");

-- CreateIndex
CREATE INDEX "TerminalCryptoWalletBalance_assetId_idx" ON "TerminalCryptoWalletBalance"("assetId");

-- CreateIndex
CREATE INDEX "TerminalCryptoWalletBalance_walletId_updatedAt_idx" ON "TerminalCryptoWalletBalance"("walletId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoWalletBalance_walletId_assetId_key" ON "TerminalCryptoWalletBalance"("walletId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoMarketState_assetId_key" ON "TerminalCryptoMarketState"("assetId");

-- CreateIndex
CREATE INDEX "TerminalCryptoMarketState_updatedAt_idx" ON "TerminalCryptoMarketState"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoOrderSettlement_orderId_key" ON "TerminalCryptoOrderSettlement"("orderId");

-- CreateIndex
CREATE INDEX "TerminalCryptoOrderSettlement_assetId_executedAt_idx" ON "TerminalCryptoOrderSettlement"("assetId", "executedAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoOrderSettlement_walletId_executedAt_idx" ON "TerminalCryptoOrderSettlement"("walletId", "executedAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoOrderSettlement_executedAt_idx" ON "TerminalCryptoOrderSettlement"("executedAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoOrderSettlement_externalReference_idx" ON "TerminalCryptoOrderSettlement"("externalReference");

-- CreateIndex
CREATE INDEX "TerminalCryptoOrderSettlement_requestHash_idx" ON "TerminalCryptoOrderSettlement"("requestHash");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoOrderSettlement_walletId_idempotencyKey_key" ON "TerminalCryptoOrderSettlement"("walletId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoMarketLedgerEntry_entryKey_key" ON "TerminalCryptoMarketLedgerEntry"("entryKey");

-- CreateIndex
CREATE INDEX "TerminalCryptoMarketLedgerEntry_assetId_createdAt_idx" ON "TerminalCryptoMarketLedgerEntry"("assetId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoMarketLedgerEntry_settlementId_idx" ON "TerminalCryptoMarketLedgerEntry"("settlementId");

-- CreateIndex
CREATE INDEX "TerminalCryptoMarketLedgerEntry_account_createdAt_idx" ON "TerminalCryptoMarketLedgerEntry"("account", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoMarketLedgerEntry_kind_createdAt_idx" ON "TerminalCryptoMarketLedgerEntry"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoMarketLedgerEntry_externalReference_idx" ON "TerminalCryptoMarketLedgerEntry"("externalReference");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoWalletLedgerEntry_entryKey_key" ON "TerminalCryptoWalletLedgerEntry"("entryKey");

-- CreateIndex
CREATE INDEX "TerminalCryptoWalletLedgerEntry_walletId_createdAt_idx" ON "TerminalCryptoWalletLedgerEntry"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoWalletLedgerEntry_assetId_createdAt_idx" ON "TerminalCryptoWalletLedgerEntry"("assetId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoWalletLedgerEntry_settlementId_idx" ON "TerminalCryptoWalletLedgerEntry"("settlementId");

-- CreateIndex
CREATE INDEX "TerminalCryptoWalletLedgerEntry_balanceId_createdAt_idx" ON "TerminalCryptoWalletLedgerEntry"("balanceId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoPriceCandle_assetId_interval_intervalStart_idx" ON "TerminalCryptoPriceCandle"("assetId", "interval", "intervalStart");

-- CreateIndex
CREATE INDEX "TerminalCryptoPriceCandle_intervalStart_idx" ON "TerminalCryptoPriceCandle"("intervalStart");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoPriceCandle_assetId_interval_intervalStart_key" ON "TerminalCryptoPriceCandle"("assetId", "interval", "intervalStart");

-- CreateIndex
CREATE INDEX "TerminalCryptoAssetStatusChange_assetId_createdAt_idx" ON "TerminalCryptoAssetStatusChange"("assetId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoAssetStatusChange_actorUserId_createdAt_idx" ON "TerminalCryptoAssetStatusChange"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoAssetStatusChange_toStatus_createdAt_idx" ON "TerminalCryptoAssetStatusChange"("toStatus", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoAssetStatusChange_assetId_idempotencyKey_key" ON "TerminalCryptoAssetStatusChange"("assetId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationRun_status_startedAt_idx" ON "TerminalCryptoReconciliationRun"("status", "startedAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationRun_startedAt_idx" ON "TerminalCryptoReconciliationRun"("startedAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationRun_actorUserId_startedAt_idx" ON "TerminalCryptoReconciliationRun"("actorUserId", "startedAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationIssue_runId_severity_idx" ON "TerminalCryptoReconciliationIssue"("runId", "severity");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationIssue_assetId_status_idx" ON "TerminalCryptoReconciliationIssue"("assetId", "status");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationIssue_status_severity_createdAt_idx" ON "TerminalCryptoReconciliationIssue"("status", "severity", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationIssue_fingerprint_idx" ON "TerminalCryptoReconciliationIssue"("fingerprint");

-- Prisma schema cannot represent this partial uniqueness rule. Keep one open issue
-- per asset/fingerprint while allowing resolved issues to be observed again.
CREATE UNIQUE INDEX "TerminalCryptoReconciliationIssue_open_fingerprint_key"
  ON "TerminalCryptoReconciliationIssue"("fingerprint")
  WHERE "status" = 'OPEN';

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationIssue_checkKey_status_idx" ON "TerminalCryptoReconciliationIssue"("checkKey", "status");

-- CreateIndex
CREATE INDEX "TerminalCryptoReconciliationIssue_lastSeenAt_idx" ON "TerminalCryptoReconciliationIssue"("lastSeenAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoAssetConfigChange_assetId_createdAt_idx" ON "TerminalCryptoAssetConfigChange"("assetId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoAssetConfigChange_actorUserId_createdAt_idx" ON "TerminalCryptoAssetConfigChange"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoAssetConfigChange_effectiveAt_idx" ON "TerminalCryptoAssetConfigChange"("effectiveAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoAssetConfigChange_assetId_idempotencyKey_key" ON "TerminalCryptoAssetConfigChange"("assetId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoAssetConfigChange_assetId_configVersion_key" ON "TerminalCryptoAssetConfigChange"("assetId", "configVersion");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoRevenueSweep_idempotencyKey_key" ON "TerminalCryptoRevenueSweep"("idempotencyKey");

-- CreateIndex
CREATE INDEX "TerminalCryptoRevenueSweep_assetId_createdAt_idx" ON "TerminalCryptoRevenueSweep"("assetId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoRevenueSweep_destinationPortfolioId_createdAt_idx" ON "TerminalCryptoRevenueSweep"("destinationPortfolioId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoRevenueSweep_actorUserId_createdAt_idx" ON "TerminalCryptoRevenueSweep"("actorUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TerminalCryptoExternalContribution_idempotencyKey_key" ON "TerminalCryptoExternalContribution"("idempotencyKey");

-- CreateIndex
CREATE INDEX "TerminalCryptoExternalContribution_assetId_createdAt_idx" ON "TerminalCryptoExternalContribution"("assetId", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoExternalContribution_kind_createdAt_idx" ON "TerminalCryptoExternalContribution"("kind", "createdAt");

-- CreateIndex
CREATE INDEX "TerminalCryptoExternalContribution_actorUserId_createdAt_idx" ON "TerminalCryptoExternalContribution"("actorUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "LegalAcceptance" ADD CONSTRAINT "LegalAcceptance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserTagAssignment" ADD CONSTRAINT "UserTagAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialIdempotencyRecord" ADD CONSTRAINT "FinancialIdempotencyRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserNotification" ADD CONSTRAINT "UserNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDeliveryQueue" ADD CONSTRAINT "NotificationDeliveryQueue_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformSetting" ADD CONSTRAINT "PlatformSetting_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalPortfolio" ADD CONSTRAINT "TerminalPortfolio_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalPortfolio" ADD CONSTRAINT "TerminalPortfolio_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserTerminalSettings" ADD CONSTRAINT "UserTerminalSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserTerminalSettings" ADD CONSTRAINT "UserTerminalSettings_lastSelectedPortfolioId_fkey" FOREIGN KEY ("lastSelectedPortfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalPortfolioCashAccount" ADD CONSTRAINT "TerminalPortfolioCashAccount_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCashLedgerEntry" ADD CONSTRAINT "TerminalCashLedgerEntry_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCashLedgerEntry" ADD CONSTRAINT "TerminalCashLedgerEntry_cashAccountId_fkey" FOREIGN KEY ("cashAccountId") REFERENCES "TerminalPortfolioCashAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCashLedgerEntry" ADD CONSTRAINT "TerminalCashLedgerEntry_relatedOrderId_fkey" FOREIGN KEY ("relatedOrderId") REFERENCES "TerminalOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCashLedgerEntry" ADD CONSTRAINT "TerminalCashLedgerEntry_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalPosition" ADD CONSTRAINT "TerminalPosition_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalOrder" ADD CONSTRAINT "TerminalOrder_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalOrder" ADD CONSTRAINT "TerminalOrder_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalOrderFill" ADD CONSTRAINT "TerminalOrderFill_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TerminalOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalPortfolioActivity" ADD CONSTRAINT "TerminalPortfolioActivity_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalPortfolioActivity" ADD CONSTRAINT "TerminalPortfolioActivity_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TerminalOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalScheduledTradeInstruction" ADD CONSTRAINT "TerminalScheduledTradeInstruction_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalScheduledTradeInstruction" ADD CONSTRAINT "TerminalScheduledTradeInstruction_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalScheduledTradeInstruction" ADD CONSTRAINT "TerminalScheduledTradeInstruction_lastSubmittedOrderId_fkey" FOREIGN KEY ("lastSubmittedOrderId") REFERENCES "TerminalOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalScheduledTradeOccurrence" ADD CONSTRAINT "TerminalScheduledTradeOccurrence_instructionId_fkey" FOREIGN KEY ("instructionId") REFERENCES "TerminalScheduledTradeInstruction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalScheduledTradeOccurrence" ADD CONSTRAINT "TerminalScheduledTradeOccurrence_terminalOrderId_fkey" FOREIGN KEY ("terminalOrderId") REFERENCES "TerminalOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalWatchlist" ADD CONSTRAINT "TerminalWatchlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalWatchlistItem" ADD CONSTRAINT "TerminalWatchlistItem_watchlistId_fkey" FOREIGN KEY ("watchlistId") REFERENCES "TerminalWatchlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoWallet" ADD CONSTRAINT "TerminalCryptoWallet_portfolioId_fkey" FOREIGN KEY ("portfolioId") REFERENCES "TerminalPortfolio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoWalletBalance" ADD CONSTRAINT "TerminalCryptoWalletBalance_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "TerminalCryptoWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoWalletBalance" ADD CONSTRAINT "TerminalCryptoWalletBalance_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoMarketState" ADD CONSTRAINT "TerminalCryptoMarketState_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoOrderSettlement" ADD CONSTRAINT "TerminalCryptoOrderSettlement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "TerminalOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoOrderSettlement" ADD CONSTRAINT "TerminalCryptoOrderSettlement_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoOrderSettlement" ADD CONSTRAINT "TerminalCryptoOrderSettlement_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "TerminalCryptoWallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoMarketLedgerEntry" ADD CONSTRAINT "TerminalCryptoMarketLedgerEntry_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoMarketLedgerEntry" ADD CONSTRAINT "TerminalCryptoMarketLedgerEntry_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "TerminalCryptoOrderSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoWalletLedgerEntry" ADD CONSTRAINT "TerminalCryptoWalletLedgerEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "TerminalCryptoWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoWalletLedgerEntry" ADD CONSTRAINT "TerminalCryptoWalletLedgerEntry_balanceId_fkey" FOREIGN KEY ("balanceId") REFERENCES "TerminalCryptoWalletBalance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoWalletLedgerEntry" ADD CONSTRAINT "TerminalCryptoWalletLedgerEntry_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "TerminalCryptoOrderSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoPriceCandle" ADD CONSTRAINT "TerminalCryptoPriceCandle_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoAssetStatusChange" ADD CONSTRAINT "TerminalCryptoAssetStatusChange_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoReconciliationIssue" ADD CONSTRAINT "TerminalCryptoReconciliationIssue_runId_fkey" FOREIGN KEY ("runId") REFERENCES "TerminalCryptoReconciliationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoReconciliationIssue" ADD CONSTRAINT "TerminalCryptoReconciliationIssue_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoAssetConfigChange" ADD CONSTRAINT "TerminalCryptoAssetConfigChange_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoRevenueSweep" ADD CONSTRAINT "TerminalCryptoRevenueSweep_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TerminalCryptoExternalContribution" ADD CONSTRAINT "TerminalCryptoExternalContribution_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "TerminalCryptoAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

