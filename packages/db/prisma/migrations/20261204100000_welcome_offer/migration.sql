-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "welcomeOffer" BOOLEAN NOT NULL DEFAULT false;

-- Beta accounts created before the welcome offer (lot 1, decision of 4 December 2026): every
-- account created with an invitation code gets 30 days of STANDARD from the day of this migration
-- (the deployment), unless it has a paid personal subscription in progress (active, paused or in
-- grace). A STANDARD trial of the account becomes the welcome offer, ending in 30 days. The 14-day
-- trial is no longer available to these accounts. Timestamps are stored in UTC.
WITH clock AS (
  SELECT date_trunc('milliseconds', now() AT TIME ZONE 'UTC') AS at
),
standard AS (
  SELECT p."id",
         (SELECT r."id" FROM "PlanRevision" r WHERE r."planId" = p."id" ORDER BY r."version" DESC LIMIT 1) AS "revisionId"
  FROM "Plan" p
  WHERE p."code" = 'STANDARD' AND p."isActive"
),
beta AS (
  SELECT u."id"
  FROM "User" u
  WHERE u."betaInvitationId" IS NOT NULL
    AND EXISTS (SELECT 1 FROM standard)
    AND NOT EXISTS (
      SELECT 1 FROM "Subscription" s
      WHERE s."userId" = u."id" AND s."status" IN ('ACTIVE', 'PAUSED', 'GRACE')
    )
),
converted AS (
  UPDATE "Subscription" s
  SET "welcomeOffer" = true,
      "currentPeriodStart" = CASE WHEN s."currentPeriodEnd" <= clock.at THEN clock.at ELSE s."currentPeriodStart" END,
      "currentPeriodEnd" = clock.at + interval '30 days',
      "trialEndsAt" = clock.at + interval '30 days',
      "updatedAt" = clock.at
  FROM clock
  WHERE s."status" = 'TRIALING' AND s."userId" IN (SELECT "id" FROM beta)
  RETURNING s."id", s."userId", s."currentPeriodEnd"
),
created AS (
  INSERT INTO "Subscription" (
    "id", "planId", "userId", "status", "billingPeriod", "seatCount", "currentPeriodStart",
    "currentPeriodEnd", "trialEndsAt", "planRevisionId", "welcomeOffer", "paidValueXof",
    "createdAt", "updatedAt"
  )
  SELECT gen_random_uuid()::text, standard."id", beta."id", 'TRIALING', 'MONTHLY', 1, clock.at,
         clock.at + interval '30 days', clock.at + interval '30 days', standard."revisionId", true, 0,
         clock.at, clock.at
  FROM beta, standard, clock
  WHERE NOT EXISTS (
    SELECT 1 FROM "Subscription" s WHERE s."userId" = beta."id" AND s."status" = 'TRIALING'
  )
  RETURNING "id", "userId", "currentPeriodEnd"
),
trial_used AS (
  UPDATE "User" u
  SET "trialUsedAt" = clock.at
  FROM clock
  WHERE u."trialUsedAt" IS NULL
    AND u."id" IN (SELECT "userId" FROM converted UNION SELECT "userId" FROM created)
)
INSERT INTO "AuditLog" ("id", "actorId", "action", "targetType", "targetId", "metadata", "createdAt")
SELECT gen_random_uuid()::text, NULL, 'SUBSCRIPTION_WELCOME_OFFER_STARTED', 'Subscription', given."id",
       jsonb_build_object(
         'planCode', 'STANDARD',
         'endsAt', to_char(given."currentPeriodEnd", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'userId', given."userId",
         'existingAccount', true
       ),
       clock.at
FROM (SELECT * FROM converted UNION ALL SELECT * FROM created) AS given, clock;
