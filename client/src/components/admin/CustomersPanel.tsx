import React, { useCallback, useEffect, useState } from 'react';
import { Download, Search, X } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { formatINR } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { formatISTDate } from './adminUtils';

const SORTS = [
  { value: 'spent', label: 'Most spent' },
  { value: 'orders', label: 'Most orders' },
  { value: 'recent', label: 'Latest order' },
];

const date = (v: string) => formatISTDate(v);

interface Props {
  token: string;
  isReadOnly: boolean;
  onMessage: (message: string) => void;
}

export const CustomersPanel: React.FC<Props> = ({ token, isReadOnly, onMessage }) => {
  const [search, setSearch] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [sort, setSort] = useState('spent');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ customers: any[]; total: number; totalPages: number; accounts: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [detail, setDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const detailDialogRef = useDialogA11y<HTMLDivElement>(Boolean(selectedEmail), () => {
    setSelectedEmail(null);
    setDetail(null);
  });

  const openDetail = async (email: string) => {
    setSelectedEmail(email);
    setDetailLoading(true);
    setDetailError(null);
    try {
      setDetail(await adminService.getCustomerDetail(email, token));
    } catch (err: any) {
      setDetailError(err.message || 'Could not load customer details');
    } finally {
      setDetailLoading(false);
    }
  };

  const load = useCallback(async () => {
    try {
      setError(null);
      setData(await adminService.getCustomers({ search: submitted, sort, page }, token));
    } catch (err: any) {
      setError(err.message || 'Could not load customers');
    }
  }, [submitted, sort, page, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportFile = async (path: string, what: string) => {
    setExporting(what);
    try {
      await adminService.downloadCsv(path, token);
      onMessage(`${what} downloaded.`);
    } catch (err: any) {
      onMessage(err.message || 'The export failed');
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#ECEEEB] pb-4">
        <div>
          <h3 className="text-lg font-semibold text-[#181A18]">Customers {data ? `(${data.total})` : ''}</h3>
          <p className="text-xs text-charcoal-500 mt-0.5">
            Everyone who has paid for an order, guests included. {data ? `${data.accounts} registered accounts in total.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={isReadOnly || exporting !== null} isLoading={exporting === 'Orders'} onClick={() => exportFile('/api/admin/export/orders.csv', 'Orders')} className="gap-1.5">
            <Download className="w-3.5 h-3.5" /> Orders CSV
          </Button>
          <Button variant="outline" size="sm" disabled={isReadOnly || exporting !== null} isLoading={exporting === 'Customers'} onClick={() => exportFile('/api/admin/export/customers.csv', 'Customers')} className="gap-1.5">
            <Download className="w-3.5 h-3.5" /> Customers CSV
          </Button>
        </div>
      </div>
      {isReadOnly && <p className="text-[11px] text-charcoal-500">The read-only demo masks customer details and cannot download files.</p>}

      <div className="flex flex-col sm:flex-row gap-2">
        <form
          className="flex gap-2 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSubmitted(search.trim());
          }}
        >
          <div className="relative flex-1 max-w-sm">
            <input
              aria-label="Search customers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or email"
              className="w-full bg-ivory-50 border border-ivory-300 pl-8 pr-3 py-2.5 text-xs rounded-xs focus:outline-none focus:border-charcoal-900"
            />
            <Search className="w-3.5 h-3.5 text-charcoal-400 absolute left-2.5 top-3" aria-hidden="true" />
          </div>
          <Button type="submit" variant="secondary" size="sm">Search</Button>
        </form>
        <select
          aria-label="Sort customers"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="bg-ivory-50 border border-ivory-300 px-3 py-2.5 text-xs rounded-xs"
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      {error && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xs">{error}</div>}
      {data && data.customers.length === 0 && <p className="text-xs text-charcoal-500 py-8 text-center">No customers match.</p>}

      {data && data.customers.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
                <th scope="col" className="p-3">Customer</th>
                <th scope="col" className="p-3 text-right">Orders</th>
                <th scope="col" className="p-3 text-right">Spent</th>
                <th scope="col" className="p-3">Last order</th>
                <th scope="col" className="p-3">Account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-200 text-charcoal-800">
              {data.customers.map((c) => (
                <tr key={c.email}>
                  <th scope="row" className="p-3 text-left font-normal">
                    <button
                      type="button"
                      onClick={() => void openDetail(c.email)}
                      className="text-left group focus:outline-none"
                    >
                      <span className="block font-semibold text-charcoal-900 group-hover:underline">{c.customerName}</span>
                      <span className="block text-[11px] text-charcoal-500">{c.email}</span>
                    </button>
                  </th>
                  <td className="p-3 text-right">{c.orders}</td>
                  <td className="p-3 text-right font-semibold text-charcoal-900">{formatINR(c.spent)}</td>
                  <td className="p-3">{date(c.lastOrderAt)}</td>
                  <td className="p-3">
                    <Badge variant={c.hasAccount ? 'sand' : 'outline'}>{c.hasAccount ? 'Member' : 'Guest'}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedEmail && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div
            ref={detailDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-detail-title"
            className="bg-white rounded-[24px] max-w-3xl w-full max-h-[88vh] overflow-y-auto p-6 shadow-xl space-y-4 text-xs"
          >
            <div className="flex items-start justify-between border-b border-[#F0F2EE] pb-3">
              <div>
                <h4 id="customer-detail-title" className="text-lg font-medium text-[#111311]">
                  {detail?.customer?.customerName || 'Customer Profile'}
                </h4>
                <p className="text-[#6B726B] mt-0.5">{detail?.customer?.email || selectedEmail}</p>
              </div>
              <button
                type="button"
                aria-label="Close customer profile"
                onClick={() => setSelectedEmail(null)}
                className="p-2 rounded-xl hover:bg-[#F4F6F3]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {detailError && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-900 rounded-xl">{detailError}</div>}
            {detailLoading ? (
              <p className="py-8 text-center text-[#6B726B]">Loading customer history...</p>
            ) : detail?.customer ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#F8FAF7] border border-[#E5E8E3] p-3">
                    <p className="text-[10px] uppercase text-[#6B726B]">Paid Orders</p>
                    <p className="text-lg font-semibold text-[#111311] mt-0.5">{detail.customer.orders}</p>
                  </div>
                  <div className="rounded-xl bg-[#F8FAF7] border border-[#E5E8E3] p-3">
                    <p className="text-[10px] uppercase text-[#6B726B]">Net Lifetime Spend</p>
                    <p className="text-lg font-semibold text-[#111311] mt-0.5">{formatINR(detail.customer.spent)}</p>
                  </div>
                  <div className="rounded-xl bg-[#F8FAF7] border border-[#E5E8E3] p-3">
                    <p className="text-[10px] uppercase text-[#6B726B]">Refunded</p>
                    <p className="text-lg font-semibold text-[#111311] mt-0.5">{formatINR(detail.customer.refunded || 0)}</p>
                  </div>
                  <div className="rounded-xl bg-[#F8FAF7] border border-[#E5E8E3] p-3">
                    <p className="text-[10px] uppercase text-[#6B726B]">Phone</p>
                    <p className="text-sm font-medium text-[#111311] mt-1">{detail.customer.customerPhone || '—'}</p>
                  </div>
                </div>

                <div>
                  <h5 className="font-semibold uppercase tracking-wider text-[10px] text-[#6B726B] mb-2">
                    Recent Orders ({detail.orders?.length || 0})
                  </h5>
                  {detail.orders?.length ? (
                    <div className="divide-y divide-[#F0F2EE] border border-[#E5E8E3] rounded-xl px-3">
                      {detail.orders.map((o: any) => (
                        <div key={o._id} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold text-[#111311]">#{o.orderNumber}</span>
                            <span className="ml-2 text-[#6B726B]">{date(o.createdAt)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline">{String(o.orderStatus).replace(/_/g, ' ')}</Badge>
                            <span className="font-semibold">{formatINR(o.total)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#6B726B]">No orders recorded.</p>
                  )}
                </div>

                {detail.returns?.length > 0 && (
                  <div>
                    <h5 className="font-semibold uppercase tracking-wider text-[10px] text-[#6B726B] mb-2">
                      Returns & Exchanges ({detail.returns.length})
                    </h5>
                    <div className="divide-y divide-[#F0F2EE] border border-[#E5E8E3] rounded-xl px-3">
                      {detail.returns.map((r: any) => (
                        <div key={r._id} className="py-2 flex justify-between">
                          <span className="font-mono">{r.returnNumber}</span>
                          <Badge variant="outline">{String(r.status).replace(/_/g, ' ')}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs">
          <span className="text-charcoal-500">Page {page} of {data.totalPages}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
};
