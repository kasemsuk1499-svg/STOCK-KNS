import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
export const stock = sqliteTable('stock', {
  id: text('id').primaryKey(),
  location: text('location').notNull(),
  product: text('product').notNull(),
  batch: text('batch').notNull(),
  pro: integer('pro').notNull(),
  type: text('type').notNull(),
  bags: integer('bags').notNull(),
  pallets: integer('pallets').notNull(),
  updated: text('updated').notNull(),
});
