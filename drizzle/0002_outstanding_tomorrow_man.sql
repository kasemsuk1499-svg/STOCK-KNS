CREATE TABLE `count_locations` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`location` text NOT NULL,
	`expected` text DEFAULT '[]' NOT NULL,
	`actual` text DEFAULT '[]' NOT NULL,
	`state` text DEFAULT 'draft' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`updated_at` text NOT NULL,
	`checked_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `count_session_location` ON `count_locations` (`session_id`,`location`);--> statement-breakpoint
CREATE INDEX `count_location_state_idx` ON `count_locations` (`location`,`state`);--> statement-breakpoint
CREATE TABLE `count_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`counter` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` text NOT NULL,
	`closed_at` text,
	`note` text DEFAULT '' NOT NULL,
	`close_token` text
);
