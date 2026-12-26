CREATE TABLE `accounts` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`currency` text NOT NULL,
	`opening` integer NOT NULL,
	`counted` integer NOT NULL,
	CONSTRAINT `accounts_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_accounts_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `bills` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`merchant_key` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`interval` text NOT NULL,
	`anchor` integer NOT NULL,
	`next_date` text NOT NULL,
	`category_id` text NOT NULL,
	`account_id` text,
	`type` text NOT NULL,
	`note` text NOT NULL,
	`import_id` text,
	CONSTRAINT `bills_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_bills_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `books` (
	`user_id` text PRIMARY KEY,
	`rev` integer DEFAULT 0 NOT NULL,
	`moved_from` text,
	`moved_at` integer,
	`account_count` integer DEFAULT 0 NOT NULL,
	`transaction_count` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `fk_books_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`position` integer NOT NULL,
	CONSTRAINT `categories_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_categories_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `imports` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`file_name` text NOT NULL,
	`account_id` text NOT NULL,
	`date` text NOT NULL,
	`bytes` integer NOT NULL,
	`rows` integer NOT NULL,
	`added` integer NOT NULL,
	`skipped` integer NOT NULL,
	`signature` text NOT NULL,
	`mapping` text NOT NULL,
	CONSTRAINT `imports_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_imports_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `incomes` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`merchant_key` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`interval` text NOT NULL,
	`anchor` integer NOT NULL,
	`next_date` text NOT NULL,
	`account_id` text,
	CONSTRAINT `incomes_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_incomes_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `price_changes` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`subscription_id` text NOT NULL,
	`date` text NOT NULL,
	`before` integer NOT NULL,
	`after` integer NOT NULL,
	CONSTRAINT `price_changes_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_price_changes_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`key` text PRIMARY KEY,
	`count` integer NOT NULL,
	`reset_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rules` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`type` text NOT NULL,
	`match` text NOT NULL,
	`value` text NOT NULL,
	`category_id` text,
	`enabled` integer NOT NULL,
	CONSTRAINT `rules_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_rules_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`owner_name` text NOT NULL,
	`home_currency` text NOT NULL,
	`keep` integer NOT NULL,
	`rates` text NOT NULL,
	CONSTRAINT `settings_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_settings_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`merchant_key` text NOT NULL,
	`kind` text NOT NULL,
	`picture` text NOT NULL,
	`price` integer NOT NULL,
	`currency` text NOT NULL,
	`interval` text NOT NULL,
	`anchor` integer NOT NULL,
	`next_date` text NOT NULL,
	`start_date` text NOT NULL,
	`trial_ends` text,
	`category_id` text NOT NULL,
	`note` text NOT NULL,
	`cancel_url` text NOT NULL,
	`status` text NOT NULL,
	`canceled_on` text,
	`last_used` text,
	`account_id` text,
	`why` text NOT NULL,
	`import_id` text,
	CONSTRAINT `subscriptions_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_subscriptions_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `transactions` (
	`user_id` text NOT NULL,
	`id` text NOT NULL,
	`rev` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	`account_id` text NOT NULL,
	`date` text NOT NULL,
	`amount` integer NOT NULL,
	`merchant` text NOT NULL,
	`raw` text NOT NULL,
	`category_id` text NOT NULL,
	`note` text NOT NULL,
	`kind` text NOT NULL,
	`subscription_id` text,
	`bill_id` text,
	`import_id` text,
	`splits` text,
	CONSTRAINT `transactions_pk` PRIMARY KEY(`user_id`, `id`),
	CONSTRAINT `fk_transactions_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `accounts_rev_idx` ON `accounts` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `bills_rev_idx` ON `bills` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `categories_rev_idx` ON `categories` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `imports_rev_idx` ON `imports` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `incomes_rev_idx` ON `incomes` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `price_changes_rev_idx` ON `price_changes` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `rate_limits_reset_idx` ON `rate_limits` (`reset_at`);--> statement-breakpoint
CREATE INDEX `rules_rev_idx` ON `rules` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `subscriptions_rev_idx` ON `subscriptions` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `transactions_rev_idx` ON `transactions` (`user_id`,`rev`);--> statement-breakpoint
CREATE INDEX `transactions_live_idx` ON `transactions` (`user_id`,`deleted`);