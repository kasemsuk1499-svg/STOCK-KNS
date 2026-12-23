// Guard the entire D1 transaction against changes since the confirmation preview.
export const CLAIM_IMPORT=`INSERT INTO inventory_imports(id,created_at,file_name,summary,archived_rounds)
 SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM stock)=json_array_length(?)
 AND (SELECT COUNT(*) FROM json_each(?) j JOIN stock s ON s.id=json_extract(j.value,'$.id') AND s.updated=json_extract(j.value,'$.updated'))=(SELECT COUNT(*) FROM stock)
 AND (SELECT COUNT(*) FROM count_sessions WHERE status='open')=json_array_length(?)
 AND (SELECT COUNT(*) FROM json_each(?) j JOIN count_sessions s ON s.id=j.value AND s.status='open')=(SELECT COUNT(*) FROM count_sessions WHERE status='open')
 AND (SELECT COUNT(*) FROM count_locations l JOIN count_sessions s ON s.id=l.session_id WHERE s.status='open')=json_array_length(?)
 AND (SELECT COUNT(*) FROM json_each(?) j JOIN count_locations l ON l.id=json_extract(j.value,'$.id') AND l.revision=json_extract(j.value,'$.revision') JOIN count_sessions s ON s.id=l.session_id WHERE s.status='open')=(SELECT COUNT(*) FROM count_locations l JOIN count_sessions s ON s.id=l.session_id WHERE s.status='open')`;
export const SAVE_SNAPSHOT=`INSERT INTO inventory_import_snapshots(id,import_id,side,seq,payload) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM inventory_imports WHERE id=?)`;
export const ARCHIVE_COUNTS=`UPDATE count_sessions SET status='superseded',closed_at=? WHERE status='open' AND EXISTS(SELECT 1 FROM inventory_imports WHERE id=?)`;
export const CLEAR_STOCK=`DELETE FROM stock WHERE EXISTS(SELECT 1 FROM inventory_imports WHERE id=?)`;
export const INSERT_STOCK=`INSERT INTO stock (id,location,product,batch,pro,type,bags,pallets,updated,uom,inventory_status,receipt_date,pallet_details,source_location)
 SELECT json_extract(value,'$.id'),json_extract(value,'$.location'),json_extract(value,'$.product'),json_extract(value,'$.batch'),json_extract(value,'$.pro'),json_extract(value,'$.type'),json_extract(value,'$.bags'),json_extract(value,'$.pallets'),json_extract(value,'$.updated'),json_extract(value,'$.uom'),json_extract(value,'$.inventoryStatus'),json_extract(value,'$.receiptDate'),json_extract(value,'$.palletDetails'),json_extract(value,'$.sourceLocation') FROM json_each(?) WHERE EXISTS(SELECT 1 FROM inventory_imports WHERE id=?)`;
