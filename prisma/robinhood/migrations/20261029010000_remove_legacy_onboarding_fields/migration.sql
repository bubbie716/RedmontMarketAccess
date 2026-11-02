-- Remove fields from the former multi-product onboarding flow.
-- Minecraft usernames remain available as optional Redmont player identifiers.
DROP INDEX IF EXISTS "User_minecraftUuid_key";
DROP INDEX IF EXISTS "User_coreOnboardingCompletedAt_idx";
DROP INDEX IF EXISTS "User_minecraftVerifiedAt_idx";

ALTER TABLE "User"
  DROP COLUMN IF EXISTS "minecraftUuid",
  DROP COLUMN IF EXISTS "minecraftVerifiedAt",
  DROP COLUMN IF EXISTS "eligibilityConfirmedAt",
  DROP COLUMN IF EXISTS "coreOnboardingCompletedAt",
  DROP COLUMN IF EXISTS "onboardingCompletedAt";
