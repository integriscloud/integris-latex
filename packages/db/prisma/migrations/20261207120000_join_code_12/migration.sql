-- Join codes of 12 characters without ambiguous ones (docs/spec.md, "Rejoindre un
-- établissement"): the former codes of 10 characters are erased. A new code is made the next time
-- the owner or an admin opens the page of the institution (ORG_JOIN_CODE_CHANGED, "created").
UPDATE "Organization" SET "joinCode" = NULL WHERE "joinCode" IS NOT NULL;
