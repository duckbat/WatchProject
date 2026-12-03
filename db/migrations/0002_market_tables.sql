CREATE TABLE `market_daily` (
	`model_id` text NOT NULL,
	`day` text NOT NULL,
	`price_eur` real,
	`price_90d_eur` real,
	`low_eur` real,
	`high_eur` real,
	`count` integer NOT NULL,
	`sold` integer NOT NULL,
	`priced` integer NOT NULL,
	PRIMARY KEY(`model_id`, `day`)
);
--> statement-breakpoint
CREATE TABLE `market_listings` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`model_id` text NOT NULL,
	`kind` text NOT NULL,
	`source_id` text NOT NULL,
	`price` real NOT NULL,
	`currency` text NOT NULL,
	`price_eur` real,
	`status` text NOT NULL,
	`match` text NOT NULL,
	`country` text,
	`listed_at` text,
	`first_seen_at` text,
	`last_seen_at` text,
	`observed_at` text,
	`archived` integer NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `market_listings_watch` ON `market_listings` (`owner`,`model_id`,`kind`);--> statement-breakpoint
CREATE TABLE `market_watches` (
	`owner` text NOT NULL,
	`model_id` text NOT NULL,
	`fetched_at` text NOT NULL,
	`data` text NOT NULL,
	PRIMARY KEY(`owner`, `model_id`)
);
