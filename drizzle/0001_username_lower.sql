DROP INDEX `workers_username_lower_unique`;--> statement-breakpoint
-- SQLite cannot add a NOT NULL column without a default. The default is only for existing rows.
ALTER TABLE `workers` ADD `username_lower` text NOT NULL DEFAULT '';--> statement-breakpoint
-- lower() knows only ASCII. A worker with a non-ASCII username created before this migration needs a manual fix.
UPDATE `workers` SET `username_lower` = lower(`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `workers_username_lower_unique` ON `workers` (`username_lower`);
