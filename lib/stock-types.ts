export type StockType = 'jumbo' | 'paper' | 'pallet';
export type PalletDetail = { item: string; qty: number; status: string; receiptDate: string | null; sourceLocation: string };
export type StockInput = { location: string; product: string; batch: string; pro: number; type: StockType; bags: number; pallets: number; uom: string | null; inventoryStatus: string; receiptDate: string | null; palletDetails: PalletDetail[]; sourceLocation?: string | null };
export type StockRecord = StockInput & { id: string; updated: string };
export const unitWeight = (type: string) => type === 'jumbo' ? 850 : type === 'paper' ? 25 : 0;
export const typeLabel = (type: string) => type === 'jumbo' ? 'จัมโบ้' : type === 'paper' ? 'เปเปอร์' : 'พาเลท';
export const proLabel = (pro: number) => pro ? `โปร ${pro}` : 'ยังไม่ระบุโปร';
export const isPending = (location: string) => /pending|เพนดิ้ง/i.test(location);

// PA in Batch OR PTR in Item Number denotes PRO 2; otherwise default to PRO 1.
export const hasPA = (batch: string) => batch.toUpperCase().includes("PA");
export const hasPTR = (item: string) => item.toUpperCase().includes("PTR");
export const isPro2 = (batch: string, item: string) => hasPA(batch) || hasPTR(item);
export const proFromItem = (batch: string, item: string): 1 | 2 => isPro2(batch, item) ? 2 : 1;
