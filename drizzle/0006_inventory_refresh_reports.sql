CREATE TABLE `inventory_import_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`import_id` text NOT NULL,
	`side` text NOT NULL,
	`seq` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `inventory_snapshot_report_idx` ON `inventory_import_snapshots` (`import_id`,`side`,`seq`);--> statement-breakpoint
CREATE TABLE `inventory_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`file_name` text NOT NULL,
	`summary` text NOT NULL,
	`archived_rounds` text NOT NULL
);
