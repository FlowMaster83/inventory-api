CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sku` text NOT NULL,
	`sku_lower` text NOT NULL,
	`unit` text NOT NULL,
	`stock_milli` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "products_stock_milli_check" CHECK("products"."stock_milli" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_sku_lower_unique` ON `products` (`sku_lower`);