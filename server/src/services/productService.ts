import mongoose from 'mongoose';
import { Product, IProduct } from '../models/Product.js';
import { Order } from '../models/Order.js';
import { User, IUser } from '../models/User.js';
import { Inventory } from '../models/Inventory.js';
import { LocationInventory } from '../models/LocationInventory.js';
import { StockAlert } from '../models/StockAlert.js';
import { Cart } from '../models/Cart.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { StockTransfer } from '../models/StockTransfer.js';
import { ReturnRequest } from '../models/ReturnRequest.js';
import { Setting } from '../models/Setting.js';
import { settingsService } from './settingsService.js';
import { runInTransaction } from '../utils/transaction.js';
import { cacheService } from '../utils/cache.js';
import { locationInventoryService, AuditActor } from './locationInventoryService.js';
import type { CreateProductInput, UpdateProductInput } from '../validators/productValidators.js';

export interface ProductQueryFilters {
  category?: string;
  brand?: string;
  badge?: string;
  search?: string;
  size?: string;
  color?: string;
  minPrice?: number;
  maxPrice?: number;
  minDiscount?: number;
  minRating?: number;
  inStockOnly?: boolean;
  sort?: string;
  page?: number;
  limit?: number;
  includeInactive?: boolean;
}

export const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatProduct = (p: any) => {
  if (!p) return null;
  return {
    ...p,
    id: p._id ? p._id.toString() : p.id,
    variants: (p.variants || []).map((v: any) => ({
      ...v,
      id: v._id ? v._id.toString() : v.id,
    })),
    reviews: (p.reviews || []).map((r: any) => ({
      ...r,
      id: r._id ? r._id.toString() : r.id,
    })),
  };
};

export class ProductService {
  async getProducts(filters: ProductQueryFilters) {
    const {
      category,
      brand,
      badge,
      search,
      size,
      color,
      minPrice,
      maxPrice,
      minDiscount,
      minRating,
      inStockOnly,
      sort = 'featured',
      page = 1,
      limit = 9,
      includeInactive = false,
    } = filters;

    const mongoQuery: any = {};
    if (!includeInactive) {
      mongoQuery.isActive = true;
    }

    if (category && category !== 'All') {
      mongoQuery.category = category;
    }

    if (brand && brand !== 'All') {
      mongoQuery.brand = brand;
    }

    if (badge) {
      mongoQuery.badge = badge;
    }

    if (search) {
      const term = escapeRegex(search);
      mongoQuery.$or = [
        { name: { $regex: term, $options: 'i' } },
        { description: { $regex: term, $options: 'i' } },
        { category: { $regex: term, $options: 'i' } },
      ];
    }

    if (size) {
      mongoQuery['variants.size'] = size;
    }

    if (color) {
      mongoQuery['variants.color'] = { $regex: new RegExp(`^${escapeRegex(color)}$`, 'i') };
    }

    if (minPrice !== undefined || maxPrice !== undefined) {
      mongoQuery.price = {};
      if (minPrice !== undefined) mongoQuery.price.$gte = minPrice;
      if (maxPrice !== undefined) mongoQuery.price.$lte = maxPrice;
    }

    if (minDiscount !== undefined && minDiscount > 0) {
      mongoQuery.discountPercent = { $gte: minDiscount };
    }

    if (minRating !== undefined && minRating > 0) {
      mongoQuery.rating = { $gte: minRating };
    }

    if (inStockOnly) {
      mongoQuery['variants.stock'] = { $gt: 0 };
    }

    // Sort order
    let sortOption: any = { createdAt: -1 };
    if (sort === 'price-asc') sortOption = { price: 1 };
    else if (sort === 'price-desc') sortOption = { price: -1 };
    else if (sort === 'rating') sortOption = { rating: -1 };
    else if (sort === 'discount') sortOption = { discountPercent: -1 };
    else if (sort === 'newest') sortOption = { createdAt: -1 };

    const skip = (page - 1) * limit;

    const findQuery = Product.find(mongoQuery)
      .sort(sortOption)
      .skip(skip)
      .limit(limit);
    if (!includeInactive) {
      findQuery.select('-reviews');
    }

    const [total, rawProducts] = await Promise.all([
      Product.countDocuments(mongoQuery),
      findQuery.lean(),
    ]);

    const products = rawProducts.map(formatProduct);
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      products,
      total,
      page,
      totalPages,
    };
  }

  async getProductBySlug(slug: string) {
    const product = await Product.findOne({ slug, isActive: true }).lean();
    return formatProduct(product);
  }

  async getProductById(id: string) {
    if (!mongoose.isValidObjectId(id)) return null;
    const product = await Product.findById(id).lean();
    return formatProduct(product);
  }

  /**
   * Type-ahead for the search box: styles whose name has a word starting with what was typed,
   * or whose category starts with it. Only active styles, only the few fields a suggestion needs.
   */
  async suggest(query: string, limit = 6) {
    const term = query.trim().slice(0, 40);
    if (term.length < 2) return [];
    const safe = escapeRegex(term);
    const products = await Product.find({
      isActive: true,
      $or: [{ name: { $regex: `(^|\\s)${safe}`, $options: 'i' } }, { category: { $regex: `^${safe}`, $options: 'i' } }],
    })
      .select('name slug images price category')
      .sort({ rating: -1, createdAt: -1 })
      .limit(Math.min(limit, 10))
      .lean();
    return products.map((p) => ({ id: p._id.toString(), name: p.name, slug: p.slug, image: p.images?.[0] ?? '', price: p.price, category: p.category }));
  }

  /**
   * The rules that keep a style sellable: every variant is a real colour and size of the style, a colour and
   * size pair exists once, and colours point at images that exist. Colours and sizes in use cannot be taken away.
   */
  private assertShape(shape: {
    colors: { name: string; hex: string; imageIndex: number; images?: string[] }[];
    sizes: string[];
    images: string[];
    variants: { sku: string; size: string; color: string }[];
  }, strict: boolean): void {
    const { colors, sizes, images, variants } = shape;
    const colorNames = new Set(colors.map((c) => c.name));
    if (colorNames.size !== colors.length) throw new Error('Two colours have the same name. Give each colour its own name.');
    if (new Set(sizes).size !== sizes.length) throw new Error('A size is listed twice.');

    for (const c of colors) {
      const hasOwnImages = Array.isArray(c.images) && c.images.length > 0;
      if (hasOwnImages && c.images!.length > 8) {
        throw new Error(`Colour "${c.name}" can have at most 8 images.`);
      }
      if (!hasOwnImages && c.imageIndex >= images.length) {
        throw new Error(`Colour "${c.name}" points at image ${c.imageIndex + 1}, but the style has ${images.length} image${images.length === 1 ? '' : 's'}.`);
      }
    }

    const pairs = new Set<string>();
    for (const v of variants) {
      if (!colorNames.has(v.color)) throw new Error(`Variant ${v.sku} uses the colour "${v.color}", which the style does not have. Add the colour first.`);
      if (!sizes.includes(v.size)) throw new Error(`Variant ${v.sku} is size ${v.size}, which the style does not list. Add the size first.`);
      const key = `${v.color}|${v.size}`;
      if (pairs.has(key)) throw new Error(`There is more than one ${v.color} variant in ${v.size}. Each colour and size can appear once.`);
      pairs.add(key);
    }

    // A new style must be complete. An existing one may carry older gaps, which must not block unrelated edits.
    if (!strict) return;
    const usedColors = new Set(variants.map((v) => v.color));
    const usedSizes = new Set(variants.map((v) => v.size));
    for (const name of colorNames) {
      if (!usedColors.has(name)) throw new Error(`Colour "${name}" has no sizes yet. Add at least one size for it, or remove the colour.`);
    }
    for (const size of sizes) {
      if (!usedSizes.has(size)) throw new Error(`Size ${size} has no colours yet. Add it for at least one colour, or remove the size.`);
    }
  }

  /** Every variant SKU is the key of an inventory record, so a SKU may belong to only one product. */
  private async assertSkusFree(skus: string[], exceptProductId?: unknown): Promise<void> {
    const unique = new Set(skus);
    if (unique.size !== skus.length) throw new Error('Each variant needs its own SKU; one is repeated.');
    const taken = await Product.findOne({
      'variants.sku': { $in: skus },
      ...(exceptProductId ? { _id: { $ne: exceptProductId as any } } : {}),
    }).select('name variants.sku');
    if (taken) {
      const clash = taken.variants.find((v) => skus.includes(v.sku));
      throw new Error(`SKU ${clash?.sku} is already used by "${taken.name}".`);
    }
  }

  private async createInventoryFor(product: IProduct, variants: IProduct['variants']): Promise<void> {
    for (const variant of variants) {
      await Inventory.updateOne(
        { variantSku: variant.sku },
        {
          $set: { product: product._id, size: variant.size, color: variant.color, supplierRef: variant.supplierRef || 'SUP-AGR-01' },
          $setOnInsert: { variantSku: variant.sku, availableStock: variant.stock || 0, reservedStock: 0, reorderThreshold: 5 },
        },
        { upsert: true }
      );
      await locationInventoryService.ensureLocationBalanceForSku(variant.sku);
    }
  }

  async createProduct(data: CreateProductInput): Promise<IProduct> {
    const slug = data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)+/g, '');

    const price = data.price!;
    const originalPrice = data.originalPrice ?? price;
    const discountPercent = originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0;

    const variants = data.variants ?? [];
    if (variants.length === 0) throw new Error('Add at least one size and colour with its opening stock, or the style cannot be sold.');

    // Colours and sizes can simply be read off the variants when the caller does not list them
    const colors =
      data.colors && data.colors.length > 0
        ? data.colors
        : [...new Map(variants.map((v) => [v.color, { name: v.color, hex: v.colorHex, imageIndex: 0 }])).values()];
    const sizeOrder = ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'];
    const sizes =
      data.sizes && data.sizes.length > 0 ? data.sizes : sizeOrder.filter((size) => variants.some((v) => v.size === size));

    this.assertShape({ colors, sizes, images: data.images ?? [], variants }, true);
    await this.assertSkusFree(variants.map((v) => v.sku));

    // A variant carries its colour's swatch, so the two can never disagree
    const hexOf = new Map(colors.map((c) => [c.name, c.hex]));
    const product = new Product({
      ...data,
      colors,
      sizes,
      variants: variants.map((v) => ({ ...v, colorHex: hexOf.get(v.color) ?? v.colorHex })),
      slug,
      price,
      originalPrice,
      discountPercent,
      isActive: data.isActive ?? true,
    });
    try {
      await product.save();
    } catch (error: any) {
      if (error.code === 11000) throw new Error(`A product called "${data.name}" already exists. Choose a different name.`);
      throw error;
    }

    await this.createInventoryFor(product, product.variants);
    cacheService.invalidatePrefix('products:');
    return product;
  }

  /**
   * Edits a product's details. Only the validated fields are applied. Existing variants keep
   * their size, colour and stock (stock is changed on the inventory screen, where reserved
   * pairs are accounted for); variants with new SKUs are added with their opening stock.
   */
  async updateProduct(id: string, data: UpdateProductInput): Promise<IProduct | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const product = await Product.findById(id);
    if (!product) return null;

    const { variants: incoming, ...fields } = data;
    const colorsBefore = product.colors.map((c) => c.name);
    const sizesBefore = [...product.sizes];
    Object.assign(product, fields);

    // Taking away a colour or size that still has variants would orphan their stock and orders
    for (const name of colorsBefore) {
      const uses = product.variants.filter((v) => v.color === name).length;
      if (uses > 0 && !product.colors.some((c) => c.name === name)) {
        throw new Error(`Colour "${name}" is used by ${uses} variant${uses === 1 ? '' : 's'}, so it cannot be removed.`);
      }
    }
    for (const size of sizesBefore) {
      const uses = product.variants.filter((v) => v.size === size).length;
      if (uses > 0 && !product.sizes.includes(size as any)) {
        throw new Error(`Size ${size} is used by ${uses} variant${uses === 1 ? '' : 's'}, so it cannot be removed.`);
      }
    }

    if (product.originalPrice < product.price) {
      throw new Error('Original price cannot be lower than the selling price');
    }
    product.discountPercent =
      product.originalPrice > product.price ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100) : 0;

    const added: IProduct['variants'] = [];
    if (incoming) {
      const known = new Map(product.variants.map((v) => [v.sku, v]));
      const fresh = incoming.filter((v) => !known.has(v.sku));
      await this.assertSkusFree(fresh.map((v) => v.sku), product._id);
      for (const v of incoming) {
        const existing = known.get(v.sku);
        if (existing) {
          existing.priceOverride = v.priceOverride;
          if (v.supplierRef) existing.supplierRef = v.supplierRef;
        } else {
          product.variants.push(v as any);
          added.push(product.variants[product.variants.length - 1]);
        }
      }
    }

    // Check the finished style whenever its colours, sizes, images or variants changed
    if (fields.colors || fields.sizes || fields.images || added.length > 0) {
      for (const v of added) {
        // A new variant takes its colour's swatch
        const colour = product.colors.find((c) => c.name === v.color);
        if (colour) v.colorHex = colour.hex;
      }
      this.assertShape(
        { colors: product.colors, sizes: product.sizes, images: product.images, variants: product.variants },
        false
      );
    }

    await product.save();
    await this.createInventoryFor(product, added);
    cacheService.invalidatePrefix('products:');
    return product;
  }

  async toggleProductActive(id: string): Promise<IProduct | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const product = await Product.findById(id);
    if (!product) return null;

    product.isActive = !product.isActive;
    await product.save();
    if (!product.isActive) {
      await Setting.updateOne({ key: 'shop' }, { $pull: { featuredProductIds: product._id.toString() } });
      settingsService.clearCache();
    }
    cacheService.invalidatePrefix('products:');
    return product;
  }

  async deleteProduct(id: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(id)) return false;
    const product = await Product.findById(id);
    if (!product) return false;

    const skus = product.variants.map((v) => v.sku);

    // Protect active checkouts, returns, open POs, and open transfers referencing this style
    const [hasPendingOrder, hasReservedInventory, hasOpenPo, hasOpenTransfer, hasOpenReturn] = await Promise.all([
      Order.exists({ 'items.product': product._id, orderStatus: 'pending_payment' }),
      Inventory.exists({ product: product._id, reservedStock: { $gt: 0 } }),
      PurchaseOrder.exists({
        status: { $in: ['draft', 'submitted', 'partially_received'] },
        'lines.sku': { $in: skus },
      }),
      StockTransfer.exists({
        status: { $in: ['draft', 'approved', 'dispatched', 'partially_received'] },
        'lines.sku': { $in: skus },
      }),
      ReturnRequest.exists({
        status: { $in: ['requested', 'approved', 'pickup_scheduled', 'inspected'] },
        $or: [{ 'items.sku': { $in: skus } }, { 'items.replacementSku': { $in: skus } }],
      }),
    ]);
    if (hasPendingOrder || hasReservedInventory) {
      throw new Error('This style has an unpaid order in checkout right now. Archive it or wait until checkout finishes before deleting.');
    }
    if (hasOpenPo || hasOpenTransfer || hasOpenReturn) {
      throw new Error(
        'This style has an open return, purchase order, or stock transfer. Archive it instead of deleting until active workflows finish.'
      );
    }

    await runInTransaction(async (session) => {
      const carts = await Cart.find({ 'items.product': product._id }).session(session ?? null);
      for (const cart of carts) {
        cart.items = cart.items.filter((item) => item.product.toString() !== product._id.toString());
        cart.calculateSubtotal();
        await cart.save(session ? { session } : undefined);
      }

      await Promise.all([
        Inventory.deleteMany({ product: product._id }, session ? { session } : undefined),
        LocationInventory.deleteMany({ product: product._id }, session ? { session } : undefined),
        StockAlert.deleteMany({ product: product._id }, session ? { session } : undefined),
        User.updateMany({ wishlist: product._id }, { $pull: { wishlist: product._id } }, session ? { session } : undefined),
        Setting.updateOne({ key: 'shop' }, { $pull: { featuredProductIds: product._id.toString() } }, session ? { session } : undefined),
        Product.deleteOne({ _id: product._id }, session ? { session } : undefined),
      ]);
    });

    settingsService.clearCache();
    cacheService.invalidatePrefix('products:');
    return true;
  }

  async updateInventoryStock(
    sku: string,
    newStock: number,
    actor?: AuditActor,
    reason?: string,
    locationId?: string
  ): Promise<any> {
    const cleanSku = sku.trim().toUpperCase();
    const existing = await Inventory.findOne({ variantSku: cleanSku }).lean();
    if (!existing) return null;

    const result = await locationInventoryService.adjustStock({
      sku: cleanSku,
      locationId,
      mode: 'set',
      quantity: Math.max(0, Math.floor(newStock)),
      reason: reason?.trim() || 'Admin direct variant stock update',
      actor,
    });
    return result.inventory;
  }

  /**
   * Records a review written by a signed-in customer. The author name comes from
   * the account (never from the request), each customer can review a product once,
   * and a review is marked verified only when the customer has a paid order for it.
   */
  async addReview(
    productId: string,
    user: IUser,
    data: { rating: number; title?: string; comment: string; city?: string; sizePurchased?: string }
  ): Promise<{ review: any; product: IProduct } | 'not_found' | 'duplicate'> {
    if (!mongoose.isValidObjectId(productId)) return 'not_found';

    const purchase = await Order.findOne({
      user: user._id,
      paymentStatus: 'paid',
      'items.product': productId,
    })
      .select('items')
      .lean();
    const purchasedItem = purchase?.items.find((i) => String(i.product) === productId);

    const review = {
      user: user._id,
      author: user.name,
      city: data.city || 'India',
      rating: data.rating,
      title: data.title || 'Patron Review',
      comment: data.comment,
      sizePurchased: (data.sizePurchased || purchasedItem?.size || 'UK 8') as any,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      verified: Boolean(purchase),
    };

    // One review per customer, enforced by the update itself so a double submit cannot slip through
    const product = await Product.findOneAndUpdate(
      { _id: productId, 'reviews.user': { $ne: user._id } },
      { $push: { reviews: { $each: [review], $position: 0 } } },
      { returnDocument: 'after' }
    );
    if (!product) {
      return (await Product.exists({ _id: productId })) ? 'duplicate' : 'not_found';
    }

    const total = product.reviews.reduce((sum, r) => sum + r.rating, 0);
    product.reviewCount = product.reviews.length;
    product.rating = Number((total / product.reviews.length).toFixed(1));
    await product.save();

    cacheService.invalidatePrefix('products:');
    return { review: product.reviews[0], product };
  }
}

export const productService = new ProductService();
