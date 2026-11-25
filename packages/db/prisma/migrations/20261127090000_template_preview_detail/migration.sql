-- AlterTable
ALTER TABLE "Template" ADD COLUMN     "previewDetail" JSONB;

-- Failed previews are made again, this time with the reason and the first TeX errors.
UPDATE "Template" SET "previewHash" = NULL WHERE "previewError" IS NOT NULL;
