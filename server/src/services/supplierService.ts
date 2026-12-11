import mongoose from 'mongoose';
import { Supplier, ISupplier } from '../models/Supplier.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { SupplierOrder } from '../models/SupplierOrder.js';
import { Inventory } from '../models/Inventory.js';
import { AuditActor, locationInventoryService } from './locationInventoryService.js';

const escapeRegex = (v: string): string => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class SupplierService {
  async ensureDefaultSupplier(): Promise<ISupplier> {
    let supplier = await Supplier.findOne({ code: 'SUP-AGR-01' });
    if (!supplier) {
      supplier = await Supplier.create({
        name: 'Agra Master Artisan Guild Ltd.',
        code: 'SUP-AGR-01',
        contactPerson: 'Master Ustad Zahid Ali',
        email: 'zahid.guild@agra-craft.in',
        phone: '+91 562 284 1122',
        address: 'Plot 14, Taj Crafts Enclave, Fatehabad Road',
        city: 'Agra',
        state: 'Uttar Pradesh',
        leadTimeDays: 2,
        paymentTerms: 'Net 30',
        isActive: true,
      });
    }
    return supplier;
  }

  async listSuppliers(query: { search?: unknown; activeOnly?: unknown }) {
    await this.ensureDefaultSupplier();

    const filter: Record<string, unknown> = {};
    if (query.activeOnly === 'true' || query.activeOnly === true) {
      filter.isActive = true;
    }
    if (typeof query.search === 'string' && query.search.trim()) {
      const rx = new RegExp(escapeRegex(query.search.trim().slice(0, 60)), 'i');
      filter.$or = [{ name: rx }, { code: rx }, { city: rx }, { contactPerson: rx }];
    }

    const [suppliers, skuCounts, openPos, dropshipCounts] = await Promise.all([
      Supplier.find(filter).sort({ isActive: -1, name: 1 }).lean(),
      Inventory.aggregate([{ $group: { _id: '$supplierRef', count: { $sum: 1 } } }]),
      PurchaseOrder.aggregate([
        { $match: { status: { $in: ['draft', 'submitted', 'partially_received'] } } },
        { $group: { _id: '$supplier', count: { $sum: 1 }, totalCost: { $sum: '$subtotalCost' } } },
      ]),
      SupplierOrder.aggregate([
        { $match: { status: { $in: ['submitted', 'accepted', 'processing', 'shipped'] } } },
        { $group: { _id: '$supplier', count: { $sum: 1 } } },
      ]),
    ]);

    const skuByCode = new Map(skuCounts.map((s) => [String(s._id || ''), s.count]));
    const poBySupplier = new Map(openPos.map((p) => [String(p._id), p]));
    const dropshipBySupplier = new Map(dropshipCounts.map((d) => [String(d._id), d.count]));

    return suppliers.map((s) => ({
      ...s,
      linkedSkuCount: skuByCode.get(s.code) ?? 0,
      openPoCount: poBySupplier.get(String(s._id))?.count ?? 0,
      openPoValue: poBySupplier.get(String(s._id))?.totalCost ?? 0,
      activeDropshipCount: dropshipBySupplier.get(String(s._id)) ?? 0,
    }));
  }

  async createSupplier(data: any, actor?: AuditActor) {
    const code = data.code.trim().toUpperCase();
    const existing = await Supplier.findOne({ code }).lean();
    if (existing) {
      throw new Error(`Supplier with code "${code}" already exists.`);
    }

    const supplier = await Supplier.create({
      ...data,
      code,
      isActive: data.isActive ?? true,
    });

    await locationInventoryService.writeAuditLog({
      action: 'supplier.created',
      entityType: 'supplier',
      entityId: supplier._id.toString(),
      entityNumber: supplier.code,
      actor,
      summary: `Added supplier ${supplier.code} (${supplier.name})`,
      after: { code: supplier.code, name: supplier.name, leadTimeDays: supplier.leadTimeDays },
    });

    return supplier;
  }

  async updateSupplier(id: string, patch: any, actor?: AuditActor) {
    if (!mongoose.isValidObjectId(id)) return null;
    const supplier = await Supplier.findById(id);
    if (!supplier) return null;

    const before = {
      name: supplier.name,
      leadTimeDays: supplier.leadTimeDays,
      isActive: supplier.isActive,
    };

    Object.assign(supplier, patch);
    await supplier.save();

    await locationInventoryService.writeAuditLog({
      action: 'supplier.updated',
      entityType: 'supplier',
      entityId: supplier._id.toString(),
      entityNumber: supplier.code,
      actor,
      summary: `Updated supplier ${supplier.code} (${supplier.name})`,
      before,
      after: { name: supplier.name, leadTimeDays: supplier.leadTimeDays, isActive: supplier.isActive },
    });

    return supplier;
  }
}

export const supplierService = new SupplierService();
