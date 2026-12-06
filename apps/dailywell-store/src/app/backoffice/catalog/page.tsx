'use client';

import { useEffect, useState } from 'react';
import { apiRequest, getSession } from '@/lib/api';

export default function CatalogPage() {
  const [menus, setMenus] = useState<Record<string, unknown>[]>([]);
  const [ingredients, setIngredients] = useState<Record<string, unknown>[]>([]);
  const [inventory, setInventory] = useState<Record<string, unknown>[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!getSession()) return;
    Promise.all([
      apiRequest<Record<string, unknown>[]>('/menu-items'),
      apiRequest<Record<string, unknown>[]>('/ingredients'),
      apiRequest<Record<string, unknown>[]>('/inventory'),
    ]).then(([menuRows, ingredientRows, inventoryRows]) => {
      setMenus(menuRows);
      setIngredients(ingredientRows);
      setInventory(inventoryRows);
    }).catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'));
  }, []);

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">BACK-OF-HOUSE</p><h1 className="mt-1 text-2xl font-semibold">เมนูและวัตถุดิบ</h1></header>
      {message && <p className="mt-4 text-sm text-red-700" role="alert">{message}</p>}
      <section className="mt-8 grid gap-4 md:grid-cols-3">
        <article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">เมนู</p><strong className="mt-2 block text-2xl">{menus.length}</strong></article>
        <article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">วัตถุดิบ/บรรจุภัณฑ์</p><strong className="mt-2 block text-2xl">{ingredients.length}</strong></article>
        <article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">Inventory rows</p><strong className="mt-2 block text-2xl">{inventory.length}</strong></article>
      </section>
      <section className="mt-6"><div className="dw-card overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="p-4">รหัส</th><th className="p-4">ชื่อเมนู</th><th className="p-4">ราคา POS</th></tr></thead><tbody>{menus.map((menu) => <tr key={String(menu.menu_code)} className="border-b"><td className="p-4">{String(menu.menu_code)}</td><td className="p-4">{String(menu.menu_name)}</td><td className="p-4">฿{String(menu.pos_price_thb)}</td></tr>)}</tbody></table></div></section>
    </main>
  );
}
