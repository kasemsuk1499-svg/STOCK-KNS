CREATE TABLE `stock` (
	`id` text PRIMARY KEY NOT NULL,
	`location` text NOT NULL,
	`product` text NOT NULL,
	`batch` text NOT NULL,
	`pro` integer NOT NULL,
	`type` text NOT NULL,
	`bags` integer NOT NULL,
	`pallets` integer NOT NULL,
	`updated` text NOT NULL
);
