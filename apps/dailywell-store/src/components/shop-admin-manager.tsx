'use client';

import { useEffect, useState } from 'react';
import { ArrowRightLeft, Plus, Save, Trash2 } from 'lucide-react';
import { apiRequest } from '@/lib/api';

type Tenant = {
  shop_code: string;
  shop_slug: string;
  shop_name: string;
  brand_name: string;
  status: string;
  plan_code: string;
  payment_status: string;
  shop_description?: string | null;
  shop_icon_url?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  website_url?: string | null;
  cloudinary_folder?: string | null;
  cloudinary_cloud_name?: string | null;
  cloudinary_api_key?: string | null;
  cloudinary_secret_configured?: boolean;
};
type Branch = { branch_id: number; branch_code: string; branch_name: string };

export default function ShopAdminManager() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [selectedCode, setSelectedCode] = useState('');
  const [editing, setEditing] = useState<Tenant | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [sourceShop, setSourceShop] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [targetShop, setTargetShop] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [cloudinarySecret, setCloudinarySecret] = useState('');
  const [clearCloudinaryCredentials, setClearCloudinaryCredentials] = useState(false);

  async function load() {
    setError('');
    try {
      const result = await apiRequest<Tenant[]>('/tenants');
      setTenants(result);
      if (!selectedCode && result[0]) setSelectedCode(result[0].shop_code);
      if (selectedCode && !result.some((item) => item.shop_code === selectedCode)) setSelectedCode(result[0]?.shop_code ?? '');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'โหลดรายชื่อร้านไม่สำเร็จ');
    }
  }

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    const tenant = tenants.find((item) => item.shop_code === selectedCode) ?? null;
    setEditing(tenant);
    setCloudinarySecret('');
    setClearCloudinaryCredentials(false);
  }, [selectedCode, tenants]);

  useEffect(() => {
    if (!sourceShop) { setBranches([]); setBranchCode(''); return; }
    apiRequest<Branch[]>(`/tenants/${encodeURIComponent(sourceShop)}/branches`)
      .then((result) => { setBranches(result); setBranchCode(result[0]?.branch_code ?? ''); })
      .catch(() => setBranches([]));
  }, [sourceShop]);

  function startCreate() {
    setEditing({ shop_code: '', shop_slug: '', shop_name: '', brand_name: '', status: 'ACTIVE', plan_code: 'PLN-DW-PRO', payment_status: 'PENDING' });
  }

  async function saveTenant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true); setError(''); setMessage('');
    try {
      if (editing.shop_code) {
        const payload: Record<string, unknown> = { ...editing };
        delete payload.cloudinary_secret_configured;
        if (cloudinarySecret) payload.cloudinary_api_secret = cloudinarySecret;
        if (clearCloudinaryCredentials) payload.clear_cloudinary_credentials = true;
        await apiRequest<Tenant>(`/tenants/${encodeURIComponent(editing.shop_code)}`, { method: 'PATCH', body: JSON.stringify(payload) });
        setMessage('บันทึกข้อมูลร้านแล้ว');
      } else {
        const created = await apiRequest<Tenant>('/tenants', { method: 'POST', body: JSON.stringify(editing) });
        setSelectedCode(created.shop_code);
        setMessage(`สร้างร้าน ${created.shop_code} แล้ว`);
      }
      setCloudinarySecret('');
      setClearCloudinaryCredentials(false);
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'บันทึกไม่สำเร็จ'); }
    finally { setSaving(false); }
  }

  async function deleteTenant() {
    if (!editing?.shop_code) return;
    const eligibleCount = tenants.filter((tenant) => tenant.plan_code === 'PLN-BHOUSE-ALL' && ['ACTIVE', 'TRIAL'].includes(tenant.status)).length;
    if (editing.plan_code === 'PLN-BHOUSE-ALL' && eligibleCount <= 1) {
      setError('ไม่สามารถลบร้านแผน PLN-BHOUSE-ALL ร้านสุดท้ายได้');
      return;
    }
    if (!window.confirm(`ลบร้าน ${editing.shop_name} แบบ soft delete หรือไม่?`)) return;
    setSaving(true); setError(''); setMessage('');
    try {
      await apiRequest(`/tenants/${encodeURIComponent(editing.shop_code)}`, { method: 'DELETE' });
      setSelectedCode('');
      setEditing(null);
      setMessage('ลบร้านแล้ว');
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'ลบร้านไม่สำเร็จ'); }
    finally { setSaving(false); }
  }

  async function transferBranch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sourceShop || !branchCode || !targetShop) { setError('กรุณาเลือกร้านต้นทาง สาขา และร้านปลายทาง'); return; }
    if (sourceShop === targetShop) { setError('ร้านต้นทางและปลายทางต้องไม่ใช่ร้านเดียวกัน'); return; }
    const deletingSource = branches.length === 1;
    const sourceTenant = tenants.find((tenant) => tenant.shop_code === sourceShop);
    const eligibleCount = tenants.filter((tenant) => tenant.plan_code === 'PLN-BHOUSE-ALL' && ['ACTIVE', 'TRIAL'].includes(tenant.status)).length;
    if (deletingSource && sourceTenant?.plan_code === 'PLN-BHOUSE-ALL' && eligibleCount <= 1) {
      setError('ไม่สามารถย้ายสาขาสุดท้ายของร้านแผน PLN-BHOUSE-ALL ร้านสุดท้ายได้');
      return;
    }
    if (deletingSource && !window.confirm(`ร้านต้นทางจะเหลือสาขาสุดท้ายสาขาที่กำลังย้าย และจะถูกลบออกจากระบบ หากร้านต้นทางที่เหลือไม่มีสาขา ต้องการดำเนินการต่อและลบร้านต้นทางนี้หรือไม่?`)) return;

    setSaving(true); setError(''); setMessage('');
    try {
      const result = await apiRequest<{ deleted_source_shop: boolean }>(`/tenants/${encodeURIComponent(targetShop)}/branches/${encodeURIComponent(branchCode)}/transfer`, {
        method: 'POST',
        body: JSON.stringify({ confirm_delete_source: deletingSource }),
      });
      setBranches([]); setBranchCode(''); setSourceShop('');
      setMessage(result.deleted_source_shop
        ? `ย้ายสาขา ${branchCode} สำเร็จ และลบร้านต้นทางที่เหลือ 0 สาขาแล้ว`
        : `ย้ายสาขา ${branchCode} ไปยัง ${targetShop} สำเร็จ`);
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'ย้ายสาขาไม่สำเร็จ'); }
    finally { setSaving(false); }
  }

  const inputClass = 'mt-1.5 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm';

  return <div className="mt-6 space-y-6">
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">{message}</p>}

    <section className="dw-card p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs text-[var(--text-secondary)]">SUPER ADMIN</p><h2 className="text-lg font-semibold">จัดการร้านทั้งหมด</h2></div><button type="button" className="dw-primary flex h-10 items-center gap-2 px-4 text-sm font-semibold" onClick={startCreate}><Plus className="h-4 w-4" />เพิ่มร้าน</button></div>
      <label className="mt-4 block text-sm font-semibold">เลือกร้าน<select aria-label="เลือกร้าน" className={inputClass} value={selectedCode} onChange={(event) => setSelectedCode(event.target.value)}><option value="">เลือกร้าน</option>{tenants.map((tenant) => <option key={tenant.shop_code} value={tenant.shop_code}>{tenant.shop_code} · {tenant.shop_name}</option>)}</select></label>
    </section>

    {editing && <form onSubmit={saveTenant} className="dw-card space-y-4 p-5"><h2 className="font-semibold">{editing.shop_code ? `แก้ไข ${editing.shop_code}` : 'ร้านใหม่'}</h2><div className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-semibold">ชื่อร้าน<input required maxLength={180} className={inputClass} value={editing.shop_name} onChange={(event) => setEditing({ ...editing, shop_name: event.target.value })} /></label>
      <label className="text-sm font-semibold">ชื่อแบรนด์<input required maxLength={180} className={inputClass} value={editing.brand_name} onChange={(event) => setEditing({ ...editing, brand_name: event.target.value })} /></label>
      <label className="text-sm font-semibold">Slug<input required pattern="[-a-z0-9]+" maxLength={80} className={inputClass} value={editing.shop_slug} onChange={(event) => setEditing({ ...editing, shop_slug: event.target.value })} /></label>
      <label className="text-sm font-semibold">Plan code<input required className={inputClass} value={editing.plan_code} onChange={(event) => setEditing({ ...editing, plan_code: event.target.value })} /></label>
      <label className="text-sm font-semibold">สถานะร้าน<select className={inputClass} value={editing.status} onChange={(event) => setEditing({ ...editing, status: event.target.value })}><option value="ACTIVE">ACTIVE</option><option value="TRIAL">TRIAL</option><option value="SUSPENDED">SUSPENDED</option><option value="ARCHIVED">ARCHIVED</option></select></label>
      <label className="text-sm font-semibold">สถานะการชำระ<select className={inputClass} value={editing.payment_status} onChange={(event) => setEditing({ ...editing, payment_status: event.target.value })}><option value="ADMIN_GRANTED_FREE">ADMIN_GRANTED_FREE</option><option value="PAID">PAID</option><option value="PENDING">PENDING</option><option value="PAST_DUE">PAST_DUE</option><option value="EXPIRED">EXPIRED</option></select></label>
      {editing.shop_code && <section className="rounded-lg border border-[var(--border-soft)] p-4 sm:col-span-2">
        <h3 className="text-sm font-semibold">Cloudinary สำหรับ QR Payment</h3>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">เก็บ credentials ของร้านนี้แยกจากร้านอื่น และเข้ารหัส API Secret ใน backend</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold">Cloud Name<input maxLength={128} autoComplete="off" disabled={clearCloudinaryCredentials} className={inputClass} value={editing.cloudinary_cloud_name || ''} onChange={(event) => setEditing({ ...editing, cloudinary_cloud_name: event.target.value })} /></label>
          <label className="text-sm font-semibold">API Key<input maxLength={128} autoComplete="off" disabled={clearCloudinaryCredentials} className={inputClass} value={editing.cloudinary_api_key || ''} onChange={(event) => setEditing({ ...editing, cloudinary_api_key: event.target.value })} /></label>
          <label className="text-sm font-semibold sm:col-span-2">API Secret<input type="password" maxLength={512} autoComplete="new-password" disabled={clearCloudinaryCredentials} className={inputClass} placeholder={editing.cloudinary_secret_configured ? 'บันทึกไว้แล้ว · กรอกใหม่เมื่อต้องการเปลี่ยน' : 'กรอก API Secret ของร้านนี้'} value={cloudinarySecret} onChange={(event) => setCloudinarySecret(event.target.value)} /></label>
          <label className="text-sm font-semibold sm:col-span-2">Cloudinary Folder<input maxLength={255} className={inputClass} placeholder={`dailywell/${editing.shop_code}`} value={editing.cloudinary_folder || ''} onChange={(event) => setEditing({ ...editing, cloudinary_folder: event.target.value })} /></label>
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-red-700"><input type="checkbox" checked={clearCloudinaryCredentials} onChange={(event) => { setClearCloudinaryCredentials(event.target.checked); setCloudinarySecret(''); }} />ล้าง Cloudinary credentials ของร้านนี้</label>
      </section>}
    </div><div className="flex flex-wrap justify-end gap-3"><button type="submit" disabled={saving} className="dw-primary flex h-11 items-center gap-2 px-4 text-sm font-semibold"><Save className="h-4 w-4" />บันทึก</button>{editing.shop_code && <button type="button" disabled={saving} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold text-red-700" onClick={deleteTenant}><Trash2 className="h-4 w-4" />ลบร้าน</button>}</div></form>}

    <form id="management" onSubmit={transferBranch} className="dw-card p-5"><div className="flex items-center gap-2"><ArrowRightLeft className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-semibold">ย้ายสาขาไปอีกร้าน</h2></div><div className="mt-4 grid gap-4 md:grid-cols-[1fr_1fr_1fr]">
      <label className="text-sm font-semibold">ร้านต้นทาง<select required className={inputClass} value={sourceShop} onChange={(event) => setSourceShop(event.target.value)}><option value="">เลือกร้านต้นทาง</option>{tenants.map((tenant) => <option key={tenant.shop_code} value={tenant.shop_code}>{tenant.shop_code}</option>)}</select></label>
      <label className="text-sm font-semibold">สาขา<select required className={inputClass} value={branchCode} onChange={(event) => setBranchCode(event.target.value)}><option value="">เลือกสาขา</option>{branches.map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code} · {branch.branch_name}</option>)}</select></label>
      <label className="text-sm font-semibold">ร้านปลายทาง<select required className={inputClass} value={targetShop} onChange={(event) => setTargetShop(event.target.value)}><option value="">เลือกร้านปลายทาง</option>{tenants.filter((tenant) => tenant.shop_code !== sourceShop).map((tenant) => <option key={tenant.shop_code} value={tenant.shop_code}>{tenant.shop_code} · {tenant.shop_name}</option>)}</select></label>
    </div><button type="submit" disabled={saving} className="dw-primary mt-4 h-11 px-5 text-sm font-semibold">ย้ายสาขา</button></form>
  </div>;
}
