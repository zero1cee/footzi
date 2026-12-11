import dotenv from 'dotenv';
dotenv.config({ quiet: true });

import mongoose from 'mongoose';
import { connectDB } from '../config/db.js';
import { Location } from '../models/Location.js';
import { LocationInventory } from '../models/LocationInventory.js';
import { InventoryMovement } from '../models/InventoryMovement.js';
import { DEFAULT_WAREHOUSE_CODE, locationInventoryService } from '../services/locationInventoryService.js';

/**
 * Safe, idempotent migration script to map legacy global Inventory rows into the
 * default Agra Central Atelier & Warehouse (LOC-AGR-WH).
 *
 * Flags:
 *   --dry-run   Inspect what would be migrated without writing.
 *   --rollback  Remove only migration-created opening_backfill movements and unadjusted
 *               default-warehouse rows (never deletes non-migration movements or global Inventory).
 */
const run = async () => {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const rollback = args.has('--rollback');

  await connectDB();

  if (rollback) {
    const wh = await Location.findOne({ code: DEFAULT_WAREHOUSE_CODE });
    if (!wh) {
      console.log('[Locations Migration] Nothing to roll back (default warehouse not found).');
      await mongoose.connection.close();
      process.exit(0);
    }

    const nonMigrationMovements = await InventoryMovement.countDocuments({
      location: wh._id,
      movementType: { $ne: 'opening_backfill' },
    });
    if (nonMigrationMovements > 0) {
      console.error(
        `[Locations Migration] Refusing automatic rollback: ${nonMigrationMovements} operational movement(s) already recorded at ${wh.code}.`
      );
      await mongoose.connection.close();
      process.exit(1);
    }

    const delRows = await LocationInventory.deleteMany({ location: wh._id });
    const delMovs = await InventoryMovement.deleteMany({ location: wh._id, movementType: 'opening_backfill' });
    console.log(
      `[Locations Migration] Rolled back ${delRows.deletedCount} location balance(s) and ${delMovs.deletedCount} opening backfill movement(s). Global Inventory was untouched.`
    );
    await mongoose.connection.close();
    process.exit(0);
  }

  if (dryRun) {
    const { Inventory } = await import('../models/Inventory.js');
    const wh = await Location.findOne({ code: DEFAULT_WAREHOUSE_CODE }).lean();
    const total = await Inventory.countDocuments();
    const mapped = wh ? await LocationInventory.countDocuments({ location: wh._id }) : 0;
    console.log(
      `[Locations Migration Dry-Run] Global Inventory SKUs: ${total}. Default warehouse (${DEFAULT_WAREHOUSE_CODE}) exists: ${Boolean(wh)}. Already mapped: ${mapped}. Would backfill: ${Math.max(0, total - mapped)}.`
    );
    await mongoose.connection.close();
    process.exit(0);
  }

  const res = await locationInventoryService.backfillDefaultWarehouseInventory();
  console.log(
    `[Locations Migration] Warehouse ${res.location.code}: total global SKUs=${res.totalGlobalSkus}, backfilled=${res.backfilled}, alreadyMapped=${res.alreadyMapped}`
  );
  await mongoose.connection.close();
  process.exit(0);
};

run().catch((err) => {
  console.error('[Locations Migration Error]', err);
  process.exit(1);
});
