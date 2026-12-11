import React, { useCallback, useEffect, useState } from 'react';
import { Factory, Plus, Search, X } from 'lucide-react';
import { adminService } from '@/services/adminService';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useDialogA11y } from '@/hooks/useDialogA11y';
import { CARD_CLASS, INPUT_CLASS } from './adminUtils';

interface Props {
  token: string;
  isReadOnly: boolean;
  onMessage: (message: string) => void;
}

const emptyForm = {
  name: '',
  code: '',
  contactPerson: '',
  email: '',
  phone: '',
  address: '',
  city: 'Agra',
  state: 'Uttar Pradesh',
  leadTimeDays: '7',
  paymentTerms: 'Net 30',
  gstin: '',
  notes: '',
};

export const SuppliersPanel: React.FC<Props> = ({ token, isReadOnly, onMessage }) => {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dialogRef = useDialogA11y<HTMLDivElement>(modalOpen, () => !saving && setModalOpen(false));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getSuppliers(token, { search: search.trim() || undefined });
      setSuppliers(res.suppliers || []);
    } catch (err: any) {
      setError(err.message || 'Could not load suppliers');
    } finally {
      setLoading(false);
    }
  }, [search, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (s: any) => {
    setEditing(s);
    setForm({
      name: s.name || '',
      code: s.code || '',
      contactPerson: s.contactPerson || '',
      email: s.email || '',
      phone: s.phone || '',
      address: s.address || '',
      city: s.city || 'Agra',
      state: s.state || 'Uttar Pradesh',
      leadTimeDays: String(s.leadTimeDays ?? 7),
      paymentTerms: s.paymentTerms || 'Net 30',
      gstin: s.gstin || '',
      notes: s.notes || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || isReadOnly) return;
    setFormError(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        contactPerson: form.contactPerson.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        state: form.state.trim(),
        leadTimeDays: Number(form.leadTimeDays) || 7,
        paymentTerms: form.paymentTerms.trim() || 'Net 30',
        gstin: form.gstin.trim() || undefined,
        notes: form.notes.trim(),
      };
      if (editing) {
        const res = await adminService.updateSupplier(editing._id, payload, token);
        onMessage(res.message || 'Supplier updated');
      } else {
        const res = await adminService.createSupplier({ ...payload, code: form.code.trim().toUpperCase() }, token);
        onMessage(res.message || 'Supplier created');
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setFormError(err.message || 'Could not save supplier');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (s: any) => {
    try {
      await adminService.updateSupplier(s._id, { isActive: !s.isActive }, token);
      onMessage(`${s.code} marked ${!s.isActive ? 'active' : 'inactive'}`);
      await load();
    } catch (err: any) {
      onMessage(err.message || 'Could not update supplier status');
    }
  };

  return (
    <div className={`${CARD_CLASS} space-y-5`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#ECEEEB] pb-4">
        <div>
          <h2 className="text-lg font-semibold text-[#181A18]">Factory &amp; Artisan Suppliers ({suppliers.length})</h2>
          <p className="text-xs text-[#6E736D] mt-0.5">
            Manufacturing workshops and leather suppliers. Contact details are masked automatically in read-only demo mode.
          </p>
        </div>
        <Button variant="primary" size="sm" disabled={isReadOnly} onClick={openCreate} className="!rounded-full !bg-[#111311] gap-1.5">
          <Plus className="w-4 h-4" /> Add Supplier
        </Button>
      </div>

      <div className="relative max-w-sm">
        <input
          aria-label="Search suppliers"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search supplier name, code, or city..."
          className={`${INPUT_CLASS} pl-8`}
        />
        <Search className="w-3.5 h-3.5 text-[#6E736D] absolute left-2.5 top-2.5" aria-hidden="true" />
      </div>

      {error && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl flex items-center justify-between">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => load()}>Retry</Button>
        </div>
      )}

      {loading && <p role="status" className="text-xs text-[#6E736D] py-8 text-center">Loading suppliers…</p>}

      {!loading && !error && suppliers.length === 0 && (
        <div className="py-10 text-center text-xs text-[#6E736D] bg-[#F6F7F5] rounded-2xl">
          No suppliers found. Add a supplier workshop to start raising bulk purchase orders.
        </div>
      )}

      {!loading && suppliers.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#DFE3DC] text-[#6E736D] uppercase tracking-wider text-[10px]">
                <th scope="col" className="p-3">Code</th>
                <th scope="col" className="p-3">Workshop / Supplier</th>
                <th scope="col" className="p-3">Contact</th>
                <th scope="col" className="p-3">Location</th>
                <th scope="col" className="p-3 text-right">Lead Time</th>
                <th scope="col" className="p-3 text-right">SKUs / Open POs</th>
                <th scope="col" className="p-3">Status</th>
                <th scope="col" className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEEB]">
              {suppliers.map((s) => (
                <tr key={s._id} className="hover:bg-[#F6F7F5]/60">
                  <td className="p-3 font-mono font-semibold text-[#181A18]">{s.code}</td>
                  <td className="p-3">
                    <p className="font-semibold text-[#181A18] flex items-center gap-1.5">
                      <Factory className="w-3.5 h-3.5 text-[#3B664A]" /> {s.name}
                    </p>
                    {s.paymentTerms && <p className="text-[11px] text-[#6E736D]">{s.paymentTerms}</p>}
                  </td>
                  <td className="p-3 text-[11px] text-[#4A4E49]">
                    <p className="font-medium">{s.contactPerson}</p>
                    <p>{s.email} · {s.phone}</p>
                  </td>
                  <td className="p-3 text-[11px] text-[#4A4E49]">
                    <p>{s.city}, {s.state}</p>
                    <p className="text-[#6E736D] truncate max-w-[200px]">{s.address}</p>
                  </td>
                  <td className="p-3 text-right tabular-nums">{s.leadTimeDays}d</td>
                  <td className="p-3 text-right tabular-nums text-[11px]">
                    {s.linkedSkuCount ?? 0} SKUs · {s.openPoCount ?? 0} POs
                  </td>
                  <td className="p-3">
                    <Badge variant={s.isActive ? 'subtle' : 'outline'}>{s.isActive ? 'Active' : 'Inactive'}</Badge>
                  </td>
                  <td className="p-3 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => openEdit(s)}
                      className="font-semibold underline text-[#181A18] disabled:opacity-40"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => toggleActive(s)}
                      className="font-semibold underline text-[#6E736D] disabled:opacity-40"
                    >
                      {s.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sup-dialog-title"
            className="bg-white rounded-[24px] border border-[#E5E8E3] shadow-xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 id="sup-dialog-title" className="text-base font-semibold text-[#181A18]">
                {editing ? `Edit Supplier ${editing.code}` : 'New Factory / Artisan Supplier'}
              </h3>
              <button type="button" aria-label="Close supplier dialog" onClick={() => !saving && setModalOpen(false)} className="p-1.5 rounded-full hover:bg-[#F3F5F2]">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">{formError}</div>}

            <form onSubmit={save} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sup-name" className="block font-semibold mb-1">Supplier Name</label>
                  <input id="sup-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={INPUT_CLASS} />
                </div>
                <div>
                  <label htmlFor="sup-code" className="block font-semibold mb-1">Supplier Code</label>
                  <input id="sup-code" required disabled={Boolean(editing)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="SUP-AGR-02" className={`${INPUT_CLASS} uppercase`} />
                </div>
                <div>
                  <label htmlFor="sup-contact" className="block font-semibold mb-1">Contact Person</label>
                  <input id="sup-contact" required value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} className={INPUT_CLASS} />
                </div>
                <div>
                  <label htmlFor="sup-email" className="block font-semibold mb-1">Email</label>
                  <input id="sup-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={INPUT_CLASS} />
                </div>
                <div>
                  <label htmlFor="sup-phone" className="block font-semibold mb-1">Phone</label>
                  <input id="sup-phone" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={INPUT_CLASS} />
                </div>
                <div>
                  <label htmlFor="sup-lead" className="block font-semibold mb-1">Lead Time (days)</label>
                  <input id="sup-lead" type="number" min={1} max={365} required value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: e.target.value })} className={INPUT_CLASS} />
                </div>
              </div>

              <div>
                <label htmlFor="sup-addr" className="block font-semibold mb-1">Street Address</label>
                <input id="sup-addr" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={INPUT_CLASS} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="sup-city" className="block font-semibold mb-1">City</label>
                  <input id="sup-city" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={INPUT_CLASS} />
                </div>
                <div>
                  <label htmlFor="sup-state" className="block font-semibold mb-1">State</label>
                  <input id="sup-state" required value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={INPUT_CLASS} />
                </div>
                <div>
                  <label htmlFor="sup-terms" className="block font-semibold mb-1">Payment Terms</label>
                  <input id="sup-terms" value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} className={INPUT_CLASS} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sup-gstin" className="block font-semibold mb-1">GSTIN (optional)</label>
                  <input id="sup-gstin" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} className={`${INPUT_CLASS} uppercase`} />
                </div>
                <div>
                  <label htmlFor="sup-notes" className="block font-semibold mb-1">Notes</label>
                  <input id="sup-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={INPUT_CLASS} />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setModalOpen(false)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm" isLoading={saving} disabled={isReadOnly}>
                  {editing ? 'Save Supplier' : 'Create Supplier'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
