-- Weather tasks (Brent, 2026-12-08): a place name beside the stored coordinates, and his six
-- winter yard jobs, which held their weather rule as a line in their notes, move onto the
-- Outdoor preset (a dry day, 2 dry days before, highs 60-75 °F).
ALTER TABLE "user_settings" ADD COLUMN "weatherPlace" TEXT;

-- A due date that was only the "today" filled in when no date was given (on or before the day
-- the task was added) is dropped, so the job waits for good weather instead of showing up every
-- day as overdue. A date someone picked for later stays as the backstop.
UPDATE "habits" SET
  "dueDate" = CASE WHEN "dueDate" IS NOT NULL AND "dueDate" <= "createdAt" THEN NULL ELSE "dueDate" END,
  "weatherRule" = '{"outdoor":true,"needsDry":true,"dryDaysRequired":2,"minTempF":60,"maxTempF":75}'
WHERE "cadence" = 'once'
  AND "weatherRule" IS NULL
  AND "description" LIKE '%Weather: dry day, no rain for 2+ days, highs in the 60s%';

-- Their quests already on the board stop carrying over: from tomorrow each job comes back on its
-- good days (or its picked due date). Weather-task quests don't count toward a full clear.
UPDATE "quests" SET "carryOver" = false, "adhoc" = true
WHERE "status" = 'pending'
  AND "habitId" IN (
    SELECT "id" FROM "habits"
    WHERE "cadence" = 'once' AND "dueDate" IS NULL
      AND "weatherRule" = '{"outdoor":true,"needsDry":true,"dryDaysRequired":2,"minTempF":60,"maxTempF":75}'
      AND "description" LIKE '%Weather: dry day, no rain for 2+ days, highs in the 60s%'
  );
