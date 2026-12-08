'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest, getSession } from '@/lib/api';

type InventoryRow = {
  inventory_id: number;
  branch_code: string;
  item_code: string;
  item_name: string;
  item_scope: string;
  recipe_unit: string;
  on_hand_recipe_qty: number | string;
  reorder_point_qty: number | string;
};

type Branch = { branch_code: string; branch_name: string };

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function InventoryPage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const branchCode = session?.user.branchCode === 'ALL' ? '' : session?.user.branchCode ?? '';
  const [itemCode, setItemCode] = useState('');
  const [quantity, setQuantity] = useState('');
  const [movementType, setMovementType] = useState('PURCHASE_IN');
  const [toBranchCode, setToBranchCode] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const current = getSession();
    if (!current) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'KITCHEN_PREP', 'SUPER_ADMIN'].includes(current.user.role)) {
      router.replace('/backoffice');
      return;
    }
    apiRequest<Branch[]>('/branches').then(setBranches).catch(() => setBranches([]));
  }, [router]);

  async function loadInventory(code = branchCode) {
    if (!code) {
      setRows([]);
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const result = await apiRequest<InventoryRow[]>(`/inventory?branch_code=${encodeURIComponent(code)}`);
      setRows(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'โหลดสต็อกไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!branchCode) return;
    let active = true;
    apiRequest<InventoryRow[]>(`/inventory?branch_code=${encodeURIComponent(branchCode)}`)
      .then((result) => { if (active) setRows(result); })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : 'โหลดสต็อกไม่สำเร็จ');
      });
    return () => { active = false; };
  }, [branchCode]);

  async function submitMovement() {
    if (!branchCode || !itemCode || !quantity) {
      setMessage('กรุณาเลือกสาขา วัตถุดิบ และจำนวน');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      await apiRequest('/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          branch_code: branchCode,
          item_code: itemCode,
          qty_delta: movementType === 'WASTE_ADJ' ? -Math.abs(Number(quantity)) : Number(quantity),
          movement_type: movementType,
        }),
      });
      setQuantity('');
      setMessage('บันทึกความเคลื่อนไหวสต็อกสำเร็จ');
      await loadInventory(branchCode);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกสต็อกไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  async function submitTransfer() {
    if (!branchCode || !toBranchCode || !itemCode || !quantity) {
      setMessage('กรุณากรอกสาขาต้นทางปลายทาง วัตถุดิบ และจำนวน');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      await apiRequest('/inventory/transfers', {
        method: 'POST',
        body: JSON.stringify({
          from_branch_code: branchCode,
          to_branch_code: toBranchCode,
          item_code: itemCode,
          quantity: Number(quantity),
        }),
      });
      setQuantity('');
      setMessage('โอนสต็อกสำเร็จ');
      await loadInventory(branchCode);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'โอนสต็อกไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  const branchRows = rows.filter((row) => row.branch_code === branchCode);
  const selectedRow = branchRows.find((row) => row.item_code === itemCode);

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header>
        <p className="text-sm font-semibold text-[var(--text-secondary)]">BACK-OF-HOUSE</p>
        <h1 className="mt-1 text-2xl font-semibold">สต็อกและโอนย้าย</h1>
      </header>

      {message && <p className="mt-4 rounded-lg border px-3 py-2 text-sm" role="status">{message}</p>}

      <section className="dw-card mt-6 p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-sm font-semibold">วัตถุดิบ/บรรจุภัณฑ์
            <select aria-label="รายการสต็อก" className="mt-1 h-11 w-full rounded-lg border px-3" value={itemCode} onChange={(event) => setItemCode(event.target.value)}>
              <option value="">เลือกรายการ</option>
              {rows.map((row) => <option key={`${row.branch_code}-${row.item_code}`} value={row.item_code}>{row.item_name} ({row.recipe_unit})</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">จำนวน (หน่วยสูตร)
            <input aria-label="จำนวนสต็อก" type="number" min="0" step="0.001" className="mt-1 h-11 w-full rounded-lg border px-3" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          </label>
          <label className="text-sm font-semibold">ประเภท
            <select className="mt-1 h-11 w-full rounded-lg border px-3" value={movementType} onChange={(event) => setMovementType(event.target.value)}>
              <option value="PURCHASE_IN">รับเข้า</option>
              <option value="WASTE_ADJ">ปรับสูญเสีย</option>
            </select>
          </label>
        </div>
        {selectedRow && <p className="mt-3 text-sm text-[var(--text-secondary)]">คงเหลือ: <strong>{Number(selectedRow.on_hand_recipe_qty).toLocaleString('th-TH', { maximumFractionDigits: 3 })} {selectedRow.recipe_unit}</strong></p>}
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="dw-primary h-11 px-5 font-semibold" disabled={loading || !branchCode} onClick={submitMovement}>บันทึกการรับเข้า/ปรับ</button>
          <select aria-label="สาขาปลายทาง" className="h-11 rounded-lg border px-3" value={toBranchCode} onChange={(event) => setToBranchCode(event.target.value)}>
            <option value="">สาขาปลายทาง</option>
            {branches.filter((branch) => branch.branch_code !== branchCode).map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code} · {branch.branch_name}</option>)}
          </select>
          <button type="button" className="dw-card h-11 px-5 font-semibold" disabled={loading || !branchCode || !toBranchCode} onClick={submitTransfer}>โอนสาขา</button>
        </div>
      </section>

      <section className="dw-card mt-6 overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="bg-[var(--bg-subtle)]"><tr><th className="p-4">สาขา</th><th className="p-4">รหัส</th><th className="p-4">รายการ</th><th className="p-4">ประเภท</th><th className="p-4 text-right">คงเหลือ</th><th className="p-4 text-right">จุดสั่งซื้อ</th></tr></thead>
          <tbody>{loading ? <tr><td className="p-4" colSpan={6}>กำลังโหลด...</td></tr> : !branchCode || branchRows.length === 0 ? <tr><td className="p-4 text-[var(--text-secondary)]" colSpan={6}>{branchCode ? 'ไม่พบรายการสต็อก' : 'กรุณาเลือกสาขาจากเมนูหลัก'}</td></tr> : branchRows.map((row) => <tr key={row.inventory_id} className="border-t"><td className="p-4">{row.branch_code}</td><td className="p-4">{row.item_code}</td><td className="p-4 font-semibold">{row.item_name}</td><td className="p-4">{row.item_scope}</td><td className="p-4 text-right">{Number(row.on_hand_recipe_qty).toLocaleString('th-TH', { maximumFractionDigits: 3 })} {row.recipe_unit}</td><td className="p-4 text-right">{Number(row.reorder_point_qty).toLocaleString('th-TH', { maximumFractionDigits: 3 })}</td></tr>)}</tbody>
        </table>
      </section>
    </main>
  );
}
