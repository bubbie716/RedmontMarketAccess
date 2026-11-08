-- Keep existing browser sessions valid while removing bearer tokens from the database.
UPDATE public."Session"
SET "sessionToken" = encode(sha256(convert_to("sessionToken", 'UTF8')), 'hex')
WHERE "sessionToken" !~ '^[0-9a-f]{64}$';

CREATE TABLE public."RateLimitBucket" (
    "bucketKey" VARCHAR(64) NOT NULL,
    "hitCount" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("bucketKey")
);

CREATE INDEX "RateLimitBucket_expiresAt_idx"
ON public."RateLimitBucket"("expiresAt");
