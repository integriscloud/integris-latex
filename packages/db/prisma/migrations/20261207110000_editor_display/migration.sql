-- Display settings of the editor, kept on the account (every device).
ALTER TABLE "User" ADD COLUMN "editorTheme" TEXT NOT NULL DEFAULT 'light',
ADD COLUMN "editorFontSize" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN "editorWrap" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "pdfTheme" TEXT NOT NULL DEFAULT 'light';
