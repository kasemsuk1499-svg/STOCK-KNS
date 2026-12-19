ALTER TABLE `stock` ADD `uom` text;--> statement-breakpoint
ALTER TABLE `stock` ADD `inventory_status` text DEFAULT 'Available' NOT NULL;--> statement-breakpoint
ALTER TABLE `stock` ADD `receipt_date` text;--> statement-breakpoint
ALTER TABLE `stock` ADD `pallet_details` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `stock` ADD `source_location` text;