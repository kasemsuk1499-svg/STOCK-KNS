import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import type { PalletDetail } from '@/lib/stock-types';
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
  uom: text('uom'),
  inventoryStatus: text('inventory_status').notNull().default('Available'),
  receiptDate: text('receipt_date'),
  palletDetails: text('pallet_details', {mode:'json'}).$type<PalletDetail[]>().notNull().default([]),
  sourceLocation: text('source_location'),
});
