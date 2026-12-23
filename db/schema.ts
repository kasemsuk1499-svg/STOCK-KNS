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

import type { CountLine } from '@/lib/count-types';
import type { CountMove } from '@/lib/count-moves';
import type { StockRecord } from '@/lib/stock-types';
import { uniqueIndex, index } from 'drizzle-orm/sqlite-core';
export const countSessions = sqliteTable('count_sessions', {
  id: text('id').primaryKey(), pro: integer('pro').notNull().default(0), counter: text('counter').notNull(), status: text('status').notNull().default('open'),
  createdAt: text('created_at').notNull(), closedAt: text('closed_at'), note: text('note').notNull().default(''), closeToken: text('close_token'),
});
export const countLocations = sqliteTable('count_locations', {
  id: text('id').primaryKey(), sessionId: text('session_id').notNull(), location: text('location').notNull(), scope: text('scope').notNull().default('normal'),
  expected: text('expected',{mode:'json'}).$type<StockRecord[]>().notNull().default([]),
  actual: text('actual',{mode:'json'}).$type<CountLine[]>().notNull().default([]),
  moves: text('moves',{mode:'json'}).$type<CountMove[]>().notNull().default([]),
  state: text('state').notNull().default('draft'), revision: integer('revision').notNull().default(0),
  note: text('note').notNull().default(''), updatedAt: text('updated_at').notNull(), checkedAt: text('checked_at'),
},t=>[uniqueIndex('count_session_location_scope').on(t.sessionId,t.location,t.scope),index('count_location_state_idx').on(t.location,t.state)]);

// Each confirmed Inventory refresh retains both snapshots, outside active stock.
export const inventoryImports = sqliteTable('inventory_imports', {
 id:text('id').primaryKey(),createdAt:text('created_at').notNull(),fileName:text('file_name').notNull(),
 summary:text('summary',{mode:'json'}).notNull(),archivedRounds:text('archived_rounds',{mode:'json'}).notNull(),
});
export const inventoryImportSnapshots = sqliteTable('inventory_import_snapshots', {
 id:text('id').primaryKey(),importId:text('import_id').notNull(),side:text('side').notNull(),seq:integer('seq').notNull(),payload:text('payload',{mode:'json'}).notNull(),
},t=>[index('inventory_snapshot_report_idx').on(t.importId,t.side,t.seq)]);
