-- Who made the last change of a project (projects list, "modified by").
ALTER TABLE "Project" ADD COLUMN "lastActivityById" TEXT;

ALTER TABLE "Project" ADD CONSTRAINT "Project_lastActivityById_fkey" FOREIGN KEY ("lastActivityById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
