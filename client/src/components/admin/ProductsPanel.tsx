import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { adminService } from '@/services/adminService';
import { queryClient } from '@/lib/queryClient';
import { CARD_CLASS, INPUT_CLASS } from './adminUtils';

interface Props {
  token: string;
  isReadOnly: boolean;
  productsList: any[];
  setProductsList: React.Dispatch<React.SetStateAction<any[]>>;
  setInventoryList: React.Dispatch<React.SetStateAction<any[]>>;
  onEditProduct: (product: any) => void;
  onCreateProduct: () => void;
  onRefreshAll: () => Promise<void>;
  onMessage: (message: string, ms?: number) => void;
}

export const ProductsPanel: React.FC<Props> = ({
  token,
  isReadOnly,
  productsList,
  setProductsList,
  setInventoryList,
  onEditProduct,
  onCreateProduct,
  onRefreshAll,
  onMessage,
}) => {
  const [search, setSearch] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
  const [confirmClearArchived, setConfirmClearArchived] = useState(false);
  const [clearingArchived, setClearingArchived] = useState(false);
  const [populatingReviews, setPopulatingReviews] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return productsList.filter((p) => {
      if (visibilityFilter === 'active' && p.isActive === false) return false;
      if (visibilityFilter === 'archived' && p.isActive !== false) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
      );
    });
  }, [productsList, search, visibilityFilter]);

  const removeDeletedProductsFromState = (deletedIds: string[]) => {
    const idSet = new Set(deletedIds);
    setProductsList((prev) => prev.filter((p) => !idSet.has(p.id || p._id)));
    setInventoryList((prev) => prev.filter((item) => !idSet.has(item.product?._id || item.product)));
    void queryClient.invalidateQueries({ queryKey: ['products'] });
    void queryClient.invalidateQueries({ queryKey: ['product'] });
  };

  const handleToggleProductActive = async (productId: string) => {
    try {
      await adminService.toggleProductActive(productId, token);
      setProductsList((prev) =>
        prev.map((p) => ((p.id || p._id) === productId ? { ...p, isActive: !p.isActive } : p))
      );
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
      onMessage('Product visibility toggled', 3000);
    } catch (err: any) {
      onMessage(err.message || 'Could not change product visibility', 3000);
    }
  };

  const handleDeleteProduct = async (productId: string, productName: string) => {
    setDeletingProductId(productId);
    try {
      await adminService.deleteProduct(productId, token);
      removeDeletedProductsFromState([productId]);
      setConfirmDeleteProductId(null);
      onMessage(`Deleted "${productName}" permanently`, 3000);
    } catch (err: any) {
      onMessage(err.message || 'Could not delete product', 4000);
    } finally {
      setDeletingProductId(null);
    }
  };

  const handleDeleteArchivedProducts = async () => {
    const archivedIds = productsList
      .filter((p) => p.isActive === false)
      .map((p) => p.id || p._id)
      .filter(Boolean);
    if (archivedIds.length === 0) return;

    setClearingArchived(true);
    const deleted: string[] = [];
    let lastError: string | null = null;
    for (const id of archivedIds) {
      try {
        await adminService.deleteProduct(id, token);
        deleted.push(id);
      } catch (err: any) {
        lastError = err.message || 'Could not delete one or more archived styles';
      }
    }
    if (deleted.length > 0) {
      removeDeletedProductsFromState(deleted);
    }
    setConfirmClearArchived(false);
    setClearingArchived(false);
    if (lastError && deleted.length < archivedIds.length) {
      onMessage(`Deleted ${deleted.length} of ${archivedIds.length} archived styles. ${lastError}`, 5000);
    } else {
      onMessage(`Deleted ${deleted.length} archived style${deleted.length === 1 ? '' : 's'} permanently`, 3000);
    }
  };

  const handlePopulateReviews = async (refreshSeeded = false) => {
    setPopulatingReviews(true);
    try {
      const res = await adminService.populateProductReviews(token, refreshSeeded);
      await onRefreshAll();
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
      onMessage(res.message, 3500);
    } catch (err: any) {
      onMessage(err.message || 'Could not populate reviews', 3500);
    } finally {
      setPopulatingReviews(false);
    }
  };

  const missingReviewsCount = productsList.filter(
    (p) => (!p.reviews || p.reviews.length === 0) && (p.reviewCount || 0) === 0
  ).length;
  const archivedCount = productsList.filter((p) => p.isActive === false).length;

  return (
    <div className={`${CARD_CLASS} space-y-6`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#ECEEEB] pb-4">
        <div>
          <h3 className="text-lg font-semibold text-[#181A18]">
            Footwear Catalog & Styles ({productsList.length})
          </h3>
          <p className="text-xs text-charcoal-500 mt-0.5">
            Manage active silhouettes, Cloudinary imagery, and pricing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {productsList.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              isLoading={populatingReviews}
              disabled={isReadOnly}
              onClick={() => handlePopulateReviews(missingReviewsCount === 0)}
              className="flex items-center gap-1.5"
            >
              {missingReviewsCount > 0 ? `Populate Reviews (${missingReviewsCount})` : 'Shuffle Reviews (5–9)'}
            </Button>
          )}
          {archivedCount > 0 &&
            (confirmClearArchived ? (
              <span className="inline-flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-1.5 rounded-xs">
                Delete all {archivedCount} archived styles?
                <button
                  type="button"
                  onClick={handleDeleteArchivedProducts}
                  disabled={clearingArchived}
                  className="font-semibold underline disabled:opacity-50"
                >
                  {clearingArchived ? 'Deleting…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearArchived(false)}
                  className="text-charcoal-600 underline"
                >
                  Cancel
                </button>
              </span>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={isReadOnly}
                onClick={() => setConfirmClearArchived(true)}
                className="flex items-center gap-1.5 text-red-700 border-red-200 hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Delete Archived ({archivedCount})
              </Button>
            ))}
          <Button
            variant="primary"
            size="sm"
            disabled={isReadOnly}
            onClick={onCreateProduct}
            className="flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> Add New Footwear Style
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div role="group" aria-label="Catalog visibility filter" className="flex gap-1.5">
          {(['all', 'active', 'archived'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={visibilityFilter === mode}
              onClick={() => setVisibilityFilter(mode)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize transition-colors ${
                visibilityFilter === mode
                  ? 'bg-[#111311] text-white'
                  : 'bg-[#F4F6F3] text-[#454A44] hover:bg-[#E7EBE5]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#8A928A] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Filter catalog styles"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by style or category..."
            className={`${INPUT_CLASS} pl-8`}
          />
        </div>
      </div>

      {/* Products Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <caption className="sr-only">Footwear catalog styles</caption>
          <thead>
            <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
              <th scope="col" className="p-3">Silhouette</th>
              <th scope="col" className="p-3">Category</th>
              <th scope="col" className="p-3">Price</th>
              <th scope="col" className="p-3">Discount</th>
              <th scope="col" className="p-3">Sizes</th>
              <th scope="col" className="p-3">Visibility</th>
              <th scope="col" className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-200 text-charcoal-800">
            {filteredProducts.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-charcoal-500">
                  {productsList.length === 0
                    ? 'No footwear styles in the catalog yet. Click “Add New Footwear Style” above to add one.'
                    : 'No footwear styles match your filter.'}
                </td>
              </tr>
            ) : (
              filteredProducts.map((product) => {
                const productId = product.id || product._id;
                const isConfirmingDelete = confirmDeleteProductId === productId;
                return (
                  <tr key={productId} className="hover:bg-ivory-50/50">
                    <td className="p-3 flex items-center gap-3">
                      <img
                        decoding="async"
                        loading="lazy"
                        src={product.images ? product.images[0] : ''}
                        alt={product.name}
                        className="w-10 h-10 object-contain rounded-xl border border-[#DFE3DC] bg-[#F4F6F3] p-0.5"
                      />
                      <div>
                        <p className="font-semibold text-charcoal-900">{product.name}</p>
                        <p className="text-[10px] text-charcoal-500">{product.brand || 'Footzi Atelier'}</p>
                      </div>
                    </td>
                    <td className="p-3">{product.category}</td>
                    <td className="p-3 font-semibold text-charcoal-900">{formatINR(product.price)}</td>
                    <td className="p-3">
                      <Badge variant="sand">-{product.discountPercent}%</Badge>
                    </td>
                    <td className="p-3 text-[11px] text-charcoal-600">
                      {Array.isArray(product.sizes) ? product.sizes.join(', ') : 'UK 6–11'}
                    </td>
                    <td className="p-3">
                      <Badge variant={product.isActive !== false ? 'default' : 'outline'}>
                        {product.isActive !== false ? 'Active' : 'Archived'}
                      </Badge>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      {isConfirmingDelete ? (
                        <span className="inline-flex items-center gap-2 text-[11px] text-red-700">
                          Delete permanently?
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(productId, product.name)}
                            disabled={deletingProductId === productId}
                            className="font-semibold underline disabled:opacity-50"
                          >
                            {deletingProductId === productId ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProductId(null)}
                            className="text-charcoal-600 underline"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditProduct(product)}
                            disabled={isReadOnly}
                            className="p-1.5 hover:bg-ivory-200 text-charcoal-600 hover:text-charcoal-900 rounded-xs transition-colors disabled:opacity-40"
                            title="Edit product"
                            aria-label={`Edit ${product.name}`}
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleProductActive(productId)}
                            disabled={isReadOnly}
                            className="p-1.5 hover:bg-ivory-200 text-charcoal-600 hover:text-charcoal-900 rounded-xs transition-colors disabled:opacity-40"
                            title="Toggle Catalog Visibility"
                            aria-label={`Toggle visibility for ${product.name}`}
                          >
                            {product.isActive !== false ? (
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <EyeOff className="w-4 h-4 text-charcoal-400" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProductId(productId)}
                            disabled={isReadOnly}
                            className="p-1.5 hover:bg-red-50 text-charcoal-500 hover:text-red-700 rounded-xs transition-colors disabled:opacity-40"
                            title="Delete product permanently"
                            aria-label={`Delete ${product.name}`}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
