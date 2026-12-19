DROP INDEX `count_session_location`;--> statement-breakpoint
ALTER TABLE `count_locations` ADD `scope` text DEFAULT 'normal' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `count_session_location_scope` ON `count_locations` (`session_id`,`location`,`scope`);