import React, { useMemo, useRef, useState } from 'react';
import { Plus, Trash2, X, Upload, Image as ImageIcon, Star, Loader2, AlertCircle } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';

const CATEGORIES = ['Sports', 'Sneakers', 'Oxfords', 'Boots', 'Slip-ons'];
const BADGES = ['', 'New Arrival', 'Best Seller', 'Artisan Heritage', 'Limited Run'];
const ALL_SIZES = ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'];
const inputClass = 'w-full bg-white border border-ivory-300 px-3 py-2 rounded-xs text-xs focus:outline-none focus:border-charcoal-900';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif'];

const readAsDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.readAsDataURL(file);
  });

interface Colour {
  name: string;
  hex: string;
  imageIndex: number;
  images: string[];
  priceOverride: string;
}

interface Cell {
  add: boolean;
  stock: string;
}

const code = (text: string, length: number) => text.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, length).padEnd(length, 'X');
const sizeNumber = (size: string) => size.replace('UK ', '');
const cellKey = (colour: string, size: string) => `${colour}|${size}`;

interface Props {
  /** The style to edit, or null to create a new one. */
  product: any | null;
  token: string;
  onClose: () => void;
  onSaved: (product: any) => void;
}

/**
 * Creates or edits a footwear style, including its colours, sizes and the pairs in stock for each combination.
 * Stock already on the shelf is changed on the inventory screen, where pairs held for unpaid orders are
 * accounted for; this form only gives new combinations their opening stock.
 */
export const ProductEditor: React.FC<Props> = ({ product, token, onClose, onSaved }) => {
  const isNew = !product;
  const existingVariants: any[] = product?.variants ?? [];
  const existingBySlot = useMemo(() => new Map(existingVariants.map((v) => [cellKey(v.color, v.size), v])), [existingVariants]);
  const usedColours = useMemo(() => new Set(existingVariants.map((v) => v.color)), [existingVariants]);
  const usedSizes = useMemo(() => new Set(existingVariants.map((v) => v.size)), [existingVariants]);
  // SKUs for new variants carry a short random tail, so two styles named alike never collide
  const tail = useRef(Math.random().toString(36).slice(2, 5).toUpperCase());

  const [form, setForm] = useState({
    name: product?.name ?? '',
    category: product?.category ?? 'Sports',
    description: product?.description ?? '',
    price: product ? String(product.price) : '',
    originalPrice: product ? String(product.originalPrice) : '',
    material: product?.material ?? 'Full-Grain Agra Leather',
    sole: product?.sole ?? 'Hand-stitched Leather Sole',
    badge: product?.badge ?? '',
    features: (product?.features ?? []).join('\n'),
  });
  const [images, setImages] = useState<string[]>(product?.images?.length ? product.images : ['']);
  const [colours, setColours] = useState<Colour[]>(
    product?.colors?.length
      ? product.colors.map((c: any) => {
          const existingOverride = existingVariants.find(
            (v: any) => v.color === c.name && typeof v.priceOverride === 'number' && v.priceOverride > 0
          )?.priceOverride;
          return {
            name: c.name ?? '',
            hex: c.hex ?? '#8C4E28',
            imageIndex: typeof c.imageIndex === 'number' ? c.imageIndex : 0,
            images: Array.isArray(c.images) ? c.images : [],
            priceOverride: existingOverride ? String(existingOverride) : '',
          };
        })
      : [{ name: '', hex: '#8C4E28', imageIndex: 0, images: [], priceOverride: '' }]
  );
  const [sizes, setSizes] = useState<string[]>(product?.sizes?.length ? product.sizes : ['UK 8']);
  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [fillValue, setFillValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingColorIdx, setUploadingColorIdx] = useState<number | null>(null);
  const [draggingColorIdx, setDraggingColorIdx] = useState<number | null>(null);
  const [colorUploadErrors, setColorUploadErrors] = useState<Record<number, string>>({});
  const [isDragging, setIsDragging] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useDialogA11y<HTMLFormElement>(true, onClose);

  const price = Number(form.price);
  const original = Number(form.originalPrice);
  const discount = original > price && price > 0 ? Math.round(((original - price) / original) * 100) : 0;
  const imageCount = images.filter((i) => i.trim()).length;

  const named = colours.filter((c) => c.name.trim());
  const sortedSizes = ALL_SIZES.filter((s) => sizes.includes(s));
  const cell = (colour: string, size: string): Cell => cells[cellKey(colour, size)] ?? { add: true, stock: '' };
  const setCell = (colour: string, size: string, patch: Partial<Cell>) =>
    setCells((prev) => ({ ...prev, [cellKey(colour, size)]: { ...cell(colour, size), ...patch } }));

  const skuFor = (colour: string, size: string) => `FTZ-${code(form.name || 'NEW', 3)}-${code(colour, 3)}-UK${sizeNumber(size)}-${tail.current}`;

  /** The combinations that need creating: every colour and size that has no variant yet and is ticked. */
  const newVariants = useMemo(() => {
    const out: { sku: string; size: string; color: string; colorHex: string; stock: number; priceOverride?: number }[] = [];
    for (const c of named) {
      const overrideVal = c.priceOverride.trim() !== '' ? Number(c.priceOverride) : undefined;
      for (const size of sortedSizes) {
        if (existingBySlot.has(cellKey(c.name, size))) continue;
        const state = cell(c.name, size);
        if (!state.add) continue;
        out.push({
          sku: skuFor(c.name, size),
          size,
          color: c.name.trim(),
          colorHex: c.hex,
          stock: Number(state.stock || 0),
          ...(overrideVal && Number.isFinite(overrideVal) && overrideVal > 0 ? { priceOverride: overrideVal } : {}),
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [named, sortedSizes, cells, existingBySlot, form.name]);

  const handleFiles = async (fileList: FileList | File[] | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);

    const files = Array.from(fileList);
    for (const file of files) {
      if (file.type && !ALLOWED_IMAGE_TYPES.includes(file.type)) {
        setUploadError('Unsupported image format. Choose a PNG, JPG, WebP, or AVIF image.');
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setUploadError('That image is over 5 MB. Choose a smaller one.');
        return;
      }
    }

    setUploading(true);
    try {
      for (const file of files) {
        const result = await adminService.uploadProductImage(await readAsDataUrl(file), token);
        const finalUrl = result.secureUrl || result.optimizedUrl;
        setImages((prev) => [...prev.filter(Boolean), finalUrl]);
      }
      setBrokenImages({});
    } catch (err: any) {
      setUploadError(err.message || 'The upload failed');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const makeCover = (index: number) => {
    if (index <= 0 || index >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.unshift(moved);
      return next;
    });
    setColours((prev) =>
      prev.map((c) => {
        if (c.imageIndex === index) return { ...c, imageIndex: 0 };
        if (c.imageIndex < index) return { ...c, imageIndex: c.imageIndex + 1 };
        return c;
      })
    );
    setBrokenImages({});
  };

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, j) => j !== index));
    setColours((prev) =>
      prev.map((c) => {
        if (c.imageIndex === index) return { ...c, imageIndex: 0 };
        if (c.imageIndex > index) return { ...c, imageIndex: c.imageIndex - 1 };
        return c;
      })
    );
    setBrokenImages({});
  };

  const handleColorFiles = async (colorIndex: number, fileList: FileList | File[] | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    setColorUploadErrors((prev) => {
      const next = { ...prev };
      delete next[colorIndex];
      return next;
    });

    const files = Array.from(fileList);
    const existingCount = (colours[colorIndex]?.images ?? []).filter((u) => u.trim()).length;
    if (existingCount + files.length > 8) {
      setColorUploadErrors((prev) => ({ ...prev, [colorIndex]: 'Add at most 8 images for one colour.' }));
      return;
    }
    for (const file of files) {
      if (file.type && !ALLOWED_IMAGE_TYPES.includes(file.type)) {
        setColorUploadErrors((prev) => ({
          ...prev,
          [colorIndex]: 'Unsupported image format. Choose a PNG, JPG, WebP, or AVIF image.',
        }));
        return;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setColorUploadErrors((prev) => ({ ...prev, [colorIndex]: 'That image is over 5 MB. Choose a smaller one.' }));
        return;
      }
    }

    setUploadingColorIdx(colorIndex);
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        const result = await adminService.uploadProductImage(await readAsDataUrl(file), token);
        uploaded.push(result.secureUrl || result.optimizedUrl);
      }
      setColours((prev) =>
        prev.map((c, idx) =>
          idx === colorIndex
            ? { ...c, images: [...c.images.filter((u) => u.trim()), ...uploaded] }
            : c
        )
      );
    } catch (err: any) {
      setColorUploadErrors((prev) => ({ ...prev, [colorIndex]: err.message || 'The upload failed' }));
    } finally {
      setUploadingColorIdx(null);
    }
  };

  const makeColorCover = (colorIndex: number, imgIndex: number) => {
    if (imgIndex <= 0) return;
    setColours((prev) =>
      prev.map((c, idx) => {
        if (idx !== colorIndex || imgIndex >= c.images.length) return c;
        const next = [...c.images];
        const [moved] = next.splice(imgIndex, 1);
        next.unshift(moved);
        return { ...c, images: next };
      })
    );
  };

  const removeColorImage = (colorIndex: number, imgIndex: number) => {
    setColours((prev) =>
      prev.map((c, idx) =>
        idx === colorIndex ? { ...c, images: c.images.filter((_, j) => j !== imgIndex) } : c
      )
    );
  };

  const updateColorImage = (colorIndex: number, imgIndex: number, value: string) => {
    setColours((prev) =>
      prev.map((c, idx) =>
        idx === colorIndex
          ? { ...c, images: c.images.map((u, j) => (j === imgIndex ? value : u)) }
          : c
      )
    );
  };

  const addColorImageLink = (colorIndex: number) => {
    setColours((prev) =>
      prev.map((c, idx) =>
        idx === colorIndex && c.images.length < 8 ? { ...c, images: [...c.images, ''] } : c
      )
    );
  };

  const copyImageToColor = (colorIndex: number, rawUrl: string) => {
    const url = rawUrl.trim();
    if (!url) return;
    setColorUploadErrors((prev) => {
      const next = { ...prev };
      delete next[colorIndex];
      return next;
    });
    setColours((prev) =>
      prev.map((c, idx) => {
        if (idx !== colorIndex) return c;
        const clean = c.images.filter((u) => u.trim());
        if (clean.includes(url)) return c;
        if (clean.length >= 8) {
          setColorUploadErrors((errPrev) => ({
            ...errPrev,
            [colorIndex]: 'Add at most 8 images for one colour.',
          }));
          return c;
        }
        return { ...c, images: [...clean, url] };
      })
    );
  };

  const fillEmpty = () => {
    if (fillValue.trim() === '' || Number(fillValue) < 0) return;
    setCells((prev) => {
      const next = { ...prev };
      for (const c of named) {
        for (const size of sortedSizes) {
          if (existingBySlot.has(cellKey(c.name, size))) continue;
          const current = prev[cellKey(c.name, size)] ?? { add: true, stock: '' };
          if (current.add && current.stock === '') next[cellKey(c.name, size)] = { add: true, stock: fillValue };
        }
      }
      return next;
    });
  };

  const problem = (): string | null => {
    if (form.name.trim().length < 2) return 'Enter a product name (at least 2 characters).';
    if (!Number.isFinite(price) || price <= 0) return 'Enter a valid selling price (₹).';
    if (form.originalPrice.trim() !== '' && (!Number.isFinite(original) || original < price)) {
      return 'Original price must be equal to or higher than the selling price.';
    }
    if (form.description.trim().length < 10) return 'Describe the shoe in at least 10 characters.';
    if (imageCount === 0) return 'Add at least one image.';
    const cleanedImages = images.map((i) => i.trim()).filter(Boolean);
    if (cleanedImages.length > 8) return 'Add at most 8 images.';
    if (cleanedImages.some((u) => !/^https:\/\/\S+$/.test(u) && !/^\/images\/\S+$/.test(u))) {
      return 'Each image must be an https:// link or uploaded file.';
    }
    const featureLines = form.features.split('\n').map((f: string) => f.trim()).filter(Boolean);
    if (featureLines.length > 25) return 'Features can have at most 25 lines.';
    if (featureLines.some((f: string) => f.length > 200)) return 'Each feature line must be 200 characters or fewer.';
    if (named.length !== colours.length) return 'Give every colour a name, or remove the empty row.';
    if (new Set(named.map((c) => c.name.trim().toLowerCase())).size !== named.length) return 'Two colours have the same name.';
    if (sortedSizes.length === 0) return 'Choose at least one size.';
    for (const c of named) {
      const ownImages = c.images.map((u) => u.trim()).filter(Boolean);
      if (ownImages.length > 8) return `Colour "${c.name}" can have at most 8 images.`;
      if (ownImages.some((u) => !/^https:\/\/\S+$/.test(u) && !/^\/images\/\S+$/.test(u))) {
        return `Every photo for colour "${c.name}" must be an https:// link or uploaded file.`;
      }
      if (c.priceOverride.trim() !== '') {
        const po = Number(c.priceOverride);
        if (!Number.isFinite(po) || po <= 0) {
          return `Price override for colour "${c.name}" must be a positive amount (₹).`;
        }
      }
      if (ownImages.length === 0 && c.imageIndex >= imageCount) {
        return `Colour "${c.name}" points at image ${c.imageIndex + 1}, which does not exist.`;
      }
      const hasStockRow = sortedSizes.some((s) => existingBySlot.has(cellKey(c.name, s)) || newVariants.some((v) => v.color === c.name.trim() && v.size === s));
      if (!hasStockRow) return `Colour "${c.name}" has no sizes ticked.`;
    }
    for (const s of sortedSizes) {
      const used = named.some((c) => existingBySlot.has(cellKey(c.name, s)) || newVariants.some((v) => v.color === c.name.trim() && v.size === s));
      if (!used) return `Size ${s} has no colours ticked. Untick the size, or tick it for at least one colour.`;
    }
    const bad = newVariants.find((v) => !Number.isInteger(v.stock) || v.stock < 0);
    if (bad) return `Opening stock for ${bad.color} ${bad.size} must be a whole number, 0 or more.`;
    if (isNew && newVariants.length === 0) return 'Tick at least one size and colour with its opening stock.';
    return null;
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setUploadError(null);
    const issue = problem();
    if (issue) {
      setError(issue);
      return;
    }
    const effectiveOriginal = form.originalPrice.trim() === '' ? price : original;
    setSaving(true);
    try {
      // Only include existing variants whose colour priceOverride changed (keeps unrelated edits sending variants: [])
      const changedExistingVariants = isNew
        ? []
        : named.flatMap((c) => {
            const desired = c.priceOverride.trim() !== '' ? Number(c.priceOverride) : undefined;
            return existingVariants
              .filter((v: any) => v.color === c.name.trim())
              .filter((v: any) => (v.priceOverride ?? undefined) !== desired)
              .map((v: any) => ({
                sku: v.sku,
                size: v.size,
                color: v.color,
                colorHex: c.hex,
                stock: v.stock,
                ...(desired !== undefined ? { priceOverride: desired } : {}),
                ...(v.supplierRef ? { supplierRef: v.supplierRef } : {}),
              }));
          });
      const payload = {
        name: form.name.trim(),
        category: form.category,
        description: form.description.trim(),
        price,
        originalPrice: effectiveOriginal,
        material: form.material.trim() || 'Full-Grain Agra Leather',
        sole: form.sole.trim() || 'Hand-stitched Leather Sole',
        badge: form.badge || null,
        features: form.features.split('\n').map((f: string) => f.trim()).filter(Boolean),
        images: images.map((i) => i.trim()).filter(Boolean),
        colors: named.map((c) => {
          const ownImages = c.images.map((u) => u.trim()).filter(Boolean);
          return ownImages.length > 0
            ? { name: c.name.trim(), hex: c.hex, imageIndex: c.imageIndex, images: ownImages }
            : { name: c.name.trim(), hex: c.hex, imageIndex: c.imageIndex };
        }),
        sizes: sortedSizes,
        variants: [...changedExistingVariants, ...newVariants],
      };
      const res = isNew
        ? await adminService.createProduct(payload, token)
        : await adminService.updateProduct(product.id || product._id, payload, token);
      onSaved(res.product);
    } catch (err: any) {
      setError(err.message || 'Could not save the product');
    } finally {
      setSaving(false);
    }
  };

  const toggleSize = (size: string) => setSizes((prev) => (prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]));
  const updateColour = (index: number, patch: Partial<Colour>) => setColours((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-charcoal-950/60 overflow-y-auto" role="dialog" aria-modal="true" aria-label={isNew ? 'New footwear style' : `Edit ${product.name}`}>
      <form ref={dialogRef} tabIndex={-1} onSubmit={save} noValidate className="focus:outline-none bg-white w-full max-w-3xl rounded-xs shadow-2xl border border-ivory-300 p-6 sm:p-8 relative space-y-5 text-xs my-auto">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute top-4 right-4 text-charcoal-400 hover:text-charcoal-900">
          <X className="w-5 h-5" />
        </button>
        <h3 className="font-serif text-xl font-medium text-charcoal-950">{isNew ? 'New footwear style' : 'Edit footwear style'}</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pe-name" className="block font-semibold text-charcoal-700 mb-1">Name</label>
            <input id="pe-name" className={inputClass} required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            {!isNew && <p className="text-[10px] text-charcoal-500 mt-1">The page address stays the same when the name changes.</p>}
          </div>
          <div>
            <label htmlFor="pe-category" className="block font-semibold text-charcoal-700 mb-1">Category</label>
            <select id="pe-category" className={inputClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="pe-price" className="block font-semibold text-charcoal-700 mb-1">Selling price ₹</label>
            <input id="pe-price" type="number" min={1} required className={inputClass} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pe-original" className="block font-semibold text-charcoal-700 mb-1">Original price ₹</label>
            <input id="pe-original" type="number" min={1} required className={inputClass} value={form.originalPrice} onChange={(e) => setForm({ ...form, originalPrice: e.target.value })} />
          </div>
          <div className="col-span-2 sm:col-span-1">
            <span className="block font-semibold text-charcoal-700 mb-1">Shown discount</span>
            <p className="py-2 text-charcoal-900 font-semibold">{discount > 0 ? `${discount}% off` : 'None'}</p>
          </div>
        </div>

        <div>
          <label htmlFor="pe-desc" className="block font-semibold text-charcoal-700 mb-1">Description</label>
          <textarea id="pe-desc" rows={3} required minLength={10} className={inputClass} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="pe-material" className="block font-semibold text-charcoal-700 mb-1">Material</label>
            <input id="pe-material" className={inputClass} value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pe-sole" className="block font-semibold text-charcoal-700 mb-1">Sole</label>
            <input id="pe-sole" className={inputClass} value={form.sole} onChange={(e) => setForm({ ...form, sole: e.target.value })} />
          </div>
          <div>
            <label htmlFor="pe-badge" className="block font-semibold text-charcoal-700 mb-1">Badge</label>
            <select id="pe-badge" className={inputClass} value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })}>
              {BADGES.map((b) => <option key={b} value={b}>{b || 'None'}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="pe-features" className="block font-semibold text-charcoal-700 mb-1">Features (one per line)</label>
          <textarea id="pe-features" rows={3} className={inputClass} value={form.features} onChange={(e) => setForm({ ...form, features: e.target.value })} />
        </div>

        <fieldset className="space-y-3 bg-ivory-50/70 p-4 rounded-xs border border-ivory-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <legend className="font-semibold text-charcoal-800">
              Product Imagery (Image 1 is the storefront cover)
            </legend>
            <span className="text-[10px] text-charcoal-500">
              {imageCount} {imageCount === 1 ? 'image' : 'images'} attached
            </span>
          </div>

          {/* Drag & Drop Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`border-2 border-dashed rounded-xs p-4 text-center transition-colors ${
              isDragging
                ? 'border-sand-500 bg-sand-50'
                : 'border-ivory-300 bg-white hover:border-sand-400'
            }`}
          >
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <div className="w-9 h-9 rounded-full bg-ivory-100 border border-ivory-300 flex items-center justify-center text-sand-600 shrink-0">
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
              </div>
              <div className="text-center sm:text-left">
                <p className="text-xs text-charcoal-800 font-medium">
                  Drag &amp; drop shoe photos here, or{' '}
                  <label className="font-semibold text-sand-700 hover:text-charcoal-950 underline cursor-pointer">
                    {uploading ? 'Uploading…' : 'Upload a file'}
                    <input
                      ref={fileRef}
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,image/avif"
                      className="sr-only"
                      disabled={uploading}
                      onChange={(e) => void handleFiles(e.target.files)}
                    />
                  </label>
                </p>
                <p className="text-[10px] text-charcoal-500 mt-0.5">
                  PNG, JPG, WebP, or AVIF • Max 5 MB per photo • Optimized via Cloudinary
                </p>
              </div>
            </div>
          </div>

          {/* Inline upload validation / server feedback right inside the image section */}
          {uploadError && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xs flex items-start gap-2 text-[11px]" role="alert">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Attached Image Rows */}
          <div className="space-y-2">
            {images.map((url, i) => {
              const trimmed = url.trim();
              const isBroken = Boolean(brokenImages[i]);
              return (
                <div key={i} className="flex items-center gap-2.5 bg-white p-2 rounded-xs border border-ivory-200">
                  <div className="w-11 h-11 rounded-xs border border-ivory-300 bg-ivory-100 flex items-center justify-center overflow-hidden shrink-0">
                    {trimmed && !isBroken ? (
                      <img
                        src={trimmed}
                        alt=""
                        className="w-full h-full object-cover"
                        onError={() => setBrokenImages((prev) => ({ ...prev, [i]: true }))}
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-charcoal-400" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase tracking-wider font-semibold text-charcoal-500">
                        Image {i + 1} {i === 0 && <span className="ml-1 text-sand-700 bg-sand-100 px-1.5 py-0.5 rounded-xs">Cover</span>}
                      </span>
                      <div className="flex items-center gap-2">
                        {trimmed && colours.length > 0 && (
                          <select
                            aria-label={`Copy image ${i + 1} to shade`}
                            defaultValue=""
                            onChange={(e) => {
                              const idx = Number(e.target.value);
                              if (Number.isInteger(idx) && e.target.value !== '') {
                                copyImageToColor(idx, trimmed);
                              }
                              e.target.value = '';
                            }}
                            className="text-[10px] bg-ivory-50 border border-ivory-300 rounded-xs px-1.5 py-0.5 text-charcoal-700 hover:border-charcoal-500"
                          >
                            <option value="">Copy to shade…</option>
                            {colours.map((col, cIdx) => (
                              <option key={cIdx} value={cIdx}>
                                {col.name.trim() || `Colour ${cIdx + 1}`}
                              </option>
                            ))}
                          </select>
                        )}
                        {i > 0 && trimmed && (
                          <button
                            type="button"
                            onClick={() => makeCover(i)}
                            className="text-[10px] font-semibold text-sand-700 hover:text-charcoal-950 inline-flex items-center gap-1"
                          >
                            <Star className="w-3 h-3" /> Set as Cover
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      aria-label={`Image ${i + 1} link`}
                      className={inputClass}
                      value={url}
                      placeholder="https://…"
                      onChange={(e) => {
                        setBrokenImages((prev) => ({ ...prev, [i]: false }));
                        setImages((prev) => prev.map((p, j) => (j === i ? e.target.value : p)));
                      }}
                    />
                    {isBroken && trimmed && (
                      <p className="text-[10px] text-amber-700">Preview failed to load — verify this URL is publicly reachable.</p>
                    )}
                  </div>

                  <button
                    type="button"
                    aria-label={`Remove image ${i + 1}`}
                    disabled={images.length === 1}
                    onClick={() => handleRemoveImage(i)}
                    className="p-1.5 text-charcoal-500 hover:text-red-700 disabled:opacity-30 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>

          <div>
            <button
              type="button"
              onClick={() => setImages((prev) => [...prev, ''])}
              className="flex items-center gap-1 font-semibold text-charcoal-800 hover:text-sand-700 underline py-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add image link
            </button>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="block font-semibold text-charcoal-700">Colours &amp; Shade Galleries</legend>
          {colours.map((c, i) => {
            const locked = usedColours.has(c.name);
            const label = c.name.trim() || `Colour ${i + 1}`;
            const ownCount = c.images.filter((u) => u.trim()).length;
            const isUploadingThis = uploadingColorIdx === i;
            const colorError = colorUploadErrors[i];
            return (
              <div key={i} className="space-y-2.5 p-3 rounded-xs border border-ivory-200 bg-ivory-50/50">
                <div className="flex flex-wrap items-center gap-2">
                  <input aria-label={`Colour ${i + 1} name`} className={`${inputClass} max-w-[11rem]`} placeholder="e.g. Vintage Tan" value={c.name} disabled={locked} onChange={(e) => updateColour(i, { name: e.target.value })} />
                  <input aria-label={`Colour ${i + 1} swatch`} type="color" value={c.hex} disabled={locked} onChange={(e) => updateColour(i, { hex: e.target.value })} className="h-9 w-11 p-0.5 border border-ivory-300 rounded-xs bg-white" />
                  <label className="flex items-center gap-1 text-charcoal-600">
                    Shown with image
                    <select aria-label={`Colour ${i + 1} image`} className="bg-white border border-ivory-300 px-2 py-2 rounded-xs" value={c.imageIndex} onChange={(e) => updateColour(i, { imageIndex: Number(e.target.value) })}>
                      {Array.from({ length: Math.max(imageCount, 1) }, (_, n) => <option key={n} value={n}>{n + 1}</option>)}
                    </select>
                  </label>
                  <label className="flex items-center gap-1 text-charcoal-600">
                    Price ₹
                    <input
                      aria-label={`Colour ${i + 1} price override`}
                      type="number"
                      min={1}
                      placeholder={form.price || 'Base'}
                      className="w-20 bg-white border border-ivory-300 px-2 py-2 rounded-xs text-xs focus:outline-none focus:border-charcoal-900"
                      value={c.priceOverride}
                      onChange={(e) => updateColour(i, { priceOverride: e.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    aria-label={`Remove colour ${i + 1}`}
                    disabled={locked || colours.length === 1}
                    onClick={() => {
                      setColours((prev) => prev.filter((_, j) => j !== i));
                      setColorUploadErrors({});
                    }}
                    className="p-1.5 text-charcoal-500 hover:text-red-700 disabled:opacity-30 ml-auto"
                    title={locked ? 'This colour has variants, so it cannot be removed' : undefined}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Dedicated per-colour photo gallery (supports drag & drop) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDraggingColorIdx(i);
                  }}
                  onDragLeave={() => setDraggingColorIdx((prev) => (prev === i ? null : prev))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDraggingColorIdx(null);
                    void handleColorFiles(i, e.dataTransfer.files);
                  }}
                  className={`pt-2 border-t rounded-xs space-y-2 transition-colors ${
                    draggingColorIdx === i
                      ? 'border-sand-500 bg-sand-50/70 p-2 -mx-1'
                      : 'border-ivory-200/80'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-charcoal-700">
                      {label} gallery{' '}
                      <span className="text-[10px] text-charcoal-500 font-normal">
                        {ownCount > 0
                          ? `(${ownCount} dedicated photo${ownCount === 1 ? '' : 's'} — shown exclusively when selected)`
                          : `(optional — currently jumps to shared image ${c.imageIndex + 1})`}
                      </span>
                    </span>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-sand-700 hover:text-charcoal-950 underline cursor-pointer">
                        {isUploadingThis ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        <span>{isUploadingThis ? 'Uploading…' : `Upload ${label} photos`}</span>
                        <input
                          type="file"
                          multiple
                          accept="image/png,image/jpeg,image/webp,image/avif"
                          className="sr-only"
                          disabled={isUploadingThis || ownCount >= 8}
                          aria-label={`Upload photos for ${label}`}
                          onChange={(e) => {
                            void handleColorFiles(i, e.target.files);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {c.images.length < 8 && (
                        <button
                          type="button"
                          onClick={() => addColorImageLink(i)}
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-charcoal-700 hover:text-sand-700 underline"
                        >
                          <Plus className="w-3 h-3" /> Add link
                        </button>
                      )}
                    </div>
                  </div>

                  {colorError && (
                    <div className="p-2 bg-red-50 border border-red-200 text-red-700 rounded-xs flex items-start gap-2 text-[11px]" role="alert">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{colorError}</span>
                    </div>
                  )}

                  {c.images.length > 0 && (
                    <div className="space-y-1.5">
                      {c.images.map((url, imgIdx) => (
                        <div key={imgIdx} className="flex items-center gap-2 bg-white p-1.5 rounded-xs border border-ivory-200">
                          <div className="w-9 h-9 rounded-xs border border-ivory-300 bg-ivory-100 flex items-center justify-center overflow-hidden shrink-0">
                            {url.trim() ? (
                              <img src={url.trim()} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-charcoal-400" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] uppercase tracking-wider font-semibold text-charcoal-500">
                                {label} {imgIdx + 1}{' '}
                                {imgIdx === 0 && (
                                  <span className="ml-1 text-sand-700 bg-sand-100 px-1 py-0.5 rounded-xs">Cover</span>
                                )}
                              </span>
                              {imgIdx > 0 && url.trim() && (
                                <button
                                  type="button"
                                  onClick={() => makeColorCover(i, imgIdx)}
                                  className="text-[10px] font-semibold text-sand-700 hover:text-charcoal-950 inline-flex items-center gap-0.5"
                                >
                                  <Star className="w-2.5 h-2.5" /> Cover
                                </button>
                              )}
                            </div>
                            <input
                              aria-label={`${label} image ${imgIdx + 1} link`}
                              className={inputClass}
                              value={url}
                              placeholder="https://…"
                              onChange={(e) => updateColorImage(i, imgIdx, e.target.value)}
                            />
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${label} image ${imgIdx + 1}`}
                            onClick={() => removeColorImage(i, imgIdx)}
                            className="p-1 text-charcoal-500 hover:text-red-700 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <button type="button" onClick={() => setColours((prev) => [...prev, { name: '', hex: '#555555', imageIndex: 0, images: [], priceOverride: '' }])} className="flex items-center gap-1 font-semibold text-charcoal-800 underline py-1">
            <Plus className="w-3.5 h-3.5" /> Add a colour
          </button>
        </fieldset>

        <fieldset>
          <legend className="block font-semibold text-charcoal-700 mb-1">Sizes (UK)</legend>
          <div className="flex flex-wrap gap-3">
            {ALL_SIZES.map((size) => (
              <label key={size} className="flex items-center gap-1.5 text-charcoal-800">
                <input type="checkbox" checked={sizes.includes(size)} disabled={usedSizes.has(size)} onChange={() => toggleSize(size)} />
                {size}
              </label>
            ))}
          </div>
          {usedSizes.size > 0 && <p className="text-[10px] text-charcoal-500 mt-1">A size that already has pairs cannot be unticked.</p>}
        </fieldset>

        <section aria-labelledby="pe-stock-heading" className="space-y-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h4 id="pe-stock-heading" className="font-semibold text-charcoal-700">Pairs in stock, by colour and size</h4>
            <div className="flex items-center gap-2">
              <label htmlFor="pe-fill" className="text-charcoal-600">Fill empty cells with</label>
              <input id="pe-fill" type="number" min={0} className="w-16 bg-white border border-ivory-300 px-2 py-1.5 rounded-xs" value={fillValue} onChange={(e) => setFillValue(e.target.value)} />
              <Button type="button" variant="outline" size="sm" onClick={fillEmpty}>Apply</Button>
            </div>
          </div>
          {named.length === 0 || sortedSizes.length === 0 ? (
            <p className="text-charcoal-500">Name a colour and choose a size to see the grid.</p>
          ) : (
            <div className="overflow-x-auto border border-ivory-200 rounded-xs">
              <table className="w-full text-xs">
                <caption className="sr-only">Opening stock for each colour and size</caption>
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-wider text-charcoal-500 border-b border-ivory-200">
                    <th scope="col" className="p-2">Colour</th>
                    {sortedSizes.map((s) => <th key={s} scope="col" className="p-2 text-center">{s}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-100">
                  {named.map((c) => (
                    <tr key={c.name}>
                      <th scope="row" className="p-2 text-left font-semibold text-charcoal-900">
                        <span className="inline-block w-3 h-3 rounded-full border border-ivory-300 mr-1.5 align-middle" style={{ backgroundColor: c.hex }} aria-hidden="true" />
                        {c.name}
                      </th>
                      {sortedSizes.map((size) => {
                        const existing = existingBySlot.get(cellKey(c.name, size));
                        if (existing) {
                          return (
                            <td key={size} className="p-2 text-center text-charcoal-600">
                              {existing.stock} <span className="block text-[10px] text-charcoal-400">on sale</span>
                            </td>
                          );
                        }
                        const state = cell(c.name, size);
                        return (
                          <td key={size} className="p-2 text-center">
                            <label className="flex items-center justify-center gap-1">
                              <input type="checkbox" aria-label={`Sell ${c.name} in ${size}`} checked={state.add} onChange={(e) => setCell(c.name, size, { add: e.target.checked })} />
                              <input type="number" min={0} aria-label={`Opening stock for ${c.name} ${size}`} disabled={!state.add} value={state.stock} placeholder="0" onChange={(e) => setCell(c.name, size, { stock: e.target.value })} className="w-14 bg-white border border-ivory-300 px-1.5 py-1.5 rounded-xs disabled:opacity-40" />
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[11px] text-charcoal-500">
            {isNew
              ? 'Tick the combinations you make and enter the pairs you have ready. You can change stock later on the Inventory screen.'
              : 'Pairs already on sale are changed on the Inventory screen, where pairs held for unpaid orders are accounted for. New combinations below get their opening stock here.'}{' '}
            {newVariants.length > 0 && <strong>{newVariants.length} new combination{newVariants.length === 1 ? '' : 's'} will be added.</strong>}
          </p>
        </section>

        {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xs" role="alert">{error}</div>}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" size="sm" isLoading={saving}>{isNew ? 'Publish style' : 'Save changes'}</Button>
        </div>
      </form>
    </div>
  );
};
