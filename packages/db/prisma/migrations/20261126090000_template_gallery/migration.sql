-- AlterTable
ALTER TABLE "Template" ADD COLUMN     "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "languages" TEXT[] DEFAULT ARRAY['fr']::TEXT[],
ADD COLUMN     "previewError" TEXT,
ADD COLUMN     "previewHash" TEXT,
ADD COLUMN     "previews" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "sourceHash" TEXT;
