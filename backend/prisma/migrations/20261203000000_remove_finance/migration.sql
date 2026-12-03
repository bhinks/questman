-- Finance is gone (Brent, 2026-12-03: "I don't want to store financial data").
-- Deletes every transaction, budget, bill and import, and clears the traces other tables kept.
-- Savings and debt BOSSES stay: their numbers are typed in by hand.

-- Anything else filed under the finance module moves to Chores, so deleting the module can't take
-- it along. Finished finance quests keep their XP and place in the history, minus the wording.
DELETE FROM "quests"
WHERE ("source" IN ('finance', 'bill') OR "moduleId" IN (SELECT "id" FROM "modules" WHERE "key" = 'finance'))
  AND "status" <> 'completed';
UPDATE "quests" SET
  "title" = 'Cleared contract', "description" = 'Cleared contract', "meta" = NULL,
  "source" = 'rule', "sourceId" = NULL, "goalId" = NULL,
  "moduleId" = COALESCE((SELECT "m"."id" FROM "modules" "m" WHERE "m"."userId" = "quests"."userId" AND "m"."key" = 'chores'), "moduleId")
WHERE "source" IN ('finance', 'bill') OR "moduleId" IN (SELECT "id" FROM "modules" WHERE "key" = 'finance');
UPDATE "habits" SET "moduleId" = COALESCE((SELECT "m"."id" FROM "modules" "m" WHERE "m"."userId" = "habits"."userId" AND "m"."key" = 'chores'), "moduleId")
WHERE "moduleId" IN (SELECT "id" FROM "modules" WHERE "key" = 'finance');
UPDATE "projects" SET "moduleId" = COALESCE((SELECT "m"."id" FROM "modules" "m" WHERE "m"."userId" = "projects"."userId" AND "m"."key" = 'projects'), "moduleId")
WHERE "moduleId" IN (SELECT "id" FROM "modules" WHERE "key" = 'finance');
DELETE FROM "goals" WHERE "moduleId" IN (SELECT "id" FROM "modules" WHERE "key" = 'finance');
DELETE FROM "modules" WHERE "key" = 'finance';
UPDATE "xp_ledger" SET "module" = 'chores' WHERE "module" = 'finance';
UPDATE "wallet_ledger" SET "module" = 'chores' WHERE "module" = 'finance';

-- Patterns, reviews and Handler lines that quote spending.
DELETE FROM "insights" WHERE "kind" IN ('sleep_spend', 'budget');
UPDATE "weekly_reviews" SET "statsJson" = json_remove("statsJson", '$.spendTotal', '$.topCategories') WHERE json_valid("statsJson");
UPDATE "weekly_reviews" SET "handlerText" = NULL
WHERE "handlerText" LIKE '%$%' OR "handlerText" LIKE '%spen%' OR "handlerText" LIKE '%budget%' OR "handlerText" LIKE '%bill%';
DELETE FROM "handler_messages"
WHERE "text" LIKE '%$%' OR "text" LIKE '%spen%' OR "text" LIKE '%budget%' OR "text" LIKE '%bill%';
DELETE FROM "user_achievements" WHERE "key" LIKE 'transaction_%';

-- The finance tables (children first).
DROP TABLE "transactions";
DROP TABLE "recurring_expenses";
DROP TABLE "category_rules";
DROP TABLE "categories";
DROP TABLE "vendors";
DROP TABLE "imports";
DROP TABLE "wasteful_patterns";
DROP TABLE "categorization_rules";
DROP TABLE "analytics";
ALTER TABLE "user_settings" DROP COLUMN "aiAccessFinance";
