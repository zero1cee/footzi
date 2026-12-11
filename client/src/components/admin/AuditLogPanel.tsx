import React, { useCallback, useEffect, useState } from 'react';
import { FileClock, Search } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CARD_CLASS, INPUT_CLASS, formatISTDateTime } from './adminUtils';

interface Props {
  token: string;
}

const ENTITY_TYPES = [
  'all',
  'purchase_order',
  'stock_transfer',
  'inventory',
  'location',
  'supplier',
  'order',
  'product',
  'team',
] as const;

export const AuditLogPanel: React.FC<Props> = ({ token }) => {
  const [entityType, setEntityType] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ logs: any[]; total: number; page: number; totalPages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getAuditLogs(
        { entityType, search: submittedSearch || undefined, page },
        token
      );
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Could not load operational audit logs');
    } finally {
      setLoading(false);
    }
  }, [entityType, page, submittedSearch, token]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className={CARD_CLASS}>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#F0F2EE]">
        <div>
          <h2 className="text-xl font-medium text-[#111311] tracking-tight flex items-center gap-2">
            <FileClock className="w-5 h-5 text-[#3B664A]" aria-hidden="true" />
            Operational Audit Log
          </h2>
          <p className="text-xs text-[#6B726B] mt-0.5">
            Immutable trail of stock adjustments, PO submissions/receipts, transfer transitions, and administrative changes (IST).
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSubmittedSearch(search.trim());
          }}
          className="flex gap-2 w-full lg:w-72"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#8A928A] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search audit logs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ref, SKU, action or actor..."
              className={`${INPUT_CLASS} pl-8`}
            />
          </div>
          <Button type="submit" size="sm" variant="outline" className="rounded-xl">
            Filter
          </Button>
        </form>
      </div>

      <div className="flex flex-wrap gap-1.5 py-4" role="group" aria-label="Audit entity filter">
        {ENTITY_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={entityType === t}
            onClick={() => {
              setEntityType(t);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize transition-colors ${
              entityType === t ? 'bg-[#111311] text-white' : 'bg-[#F4F6F3] text-[#454A44] hover:bg-[#E7EBE5]'
            }`}
          >
            {t === 'all' ? 'All Events' : t.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="mb-4 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-900 flex justify-between items-center">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>
        </div>
      )}

      {loading && !data ? (
        <div className="py-10 text-center text-xs text-[#6B726B]">Loading audit trail...</div>
      ) : !data || data.logs.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-[#DFE3DC] rounded-2xl text-xs text-[#6B726B]">
          No audit log entries recorded for this filter yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Operational audit events</caption>
            <thead>
              <tr className="border-b border-[#E5E8E3] text-[#6B726B] uppercase text-[10px] tracking-wider">
                <th scope="col" className="py-3 pr-3 font-medium">Timestamp (IST)</th>
                <th scope="col" className="py-3 px-3 font-medium">Entity</th>
                <th scope="col" className="py-3 px-3 font-medium">Action & Summary</th>
                <th scope="col" className="py-3 pl-3 font-medium">Actor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F2EE]">
              {data.logs.map((log) => (
                <tr key={log._id} className="hover:bg-[#FAFBFA]">
                  <td className="py-3 pr-3 text-[#6B726B] whitespace-nowrap">
                    {formatISTDateTime(log.createdAt)}
                  </td>
                  <td className="py-3 px-3">
                    <Badge variant="outline">{String(log.entityType).replace(/_/g, ' ')}</Badge>
                    {log.entityRef && (
                      <span className="block font-mono text-[11px] text-[#111311] mt-1">{log.entityRef}</span>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <span className="font-mono text-[11px] text-[#3B664A] font-medium">{log.action}</span>
                    <p className="text-[#181A18] mt-0.5">{log.summary}</p>
                  </td>
                  <td className="py-3 pl-3 text-[#454A44]">
                    <span>{log.actorEmail || log.actorId || 'System'}</span>
                    {log.actorRole && (
                      <span className="block text-[10px] text-[#8A928A]">{log.actorRole}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {data.totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 mt-3 border-t border-[#F0F2EE] text-xs text-[#6B726B]">
              <span>
                Page {data.page} of {data.totalPages} ({data.total} events)
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={page >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
