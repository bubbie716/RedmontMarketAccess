-- Redmont Market Access charges the same 2.5% fee on each buy and sell.
-- Existing settlement rows keep their historical fee amounts.
UPDATE "TerminalCryptoAsset"
SET
    "totalFeeBps" = 250,
    "revenueFeeBps" = CASE WHEN "kind" = 'STABLE' THEN 250 ELSE 188 END,
    "stabilizationFeeBps" = CASE WHEN "kind" = 'STABLE' THEN 0 ELSE 62 END,
    "version" = "version" + 1,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE
    "totalFeeBps" <> 250
    OR "revenueFeeBps" <> CASE WHEN "kind" = 'STABLE' THEN 250 ELSE 188 END
    OR "stabilizationFeeBps" <> CASE WHEN "kind" = 'STABLE' THEN 0 ELSE 62 END;
