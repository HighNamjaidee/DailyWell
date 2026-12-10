'use client';

import Image from 'next/image';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Boxes, Check, FolderTree, Grid2X2, List, Plus, Search } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';
import { roleForView, useRoleView } from '@/lib/role-view';
import { RecipeEditorModal, type CatalogCategory, type CatalogMenu, type CatalogTag } from './recipe-editor-modal';
import { TaxonomyManagerModal } from './taxonomy-manager-modal';

const seasonFilters = [
  { key: 'YEAR_ROUND', label: 'ตลอดทั้งปี', icon: '🌿' },
  { key: 'SUMMER', label: 'ฤดูร้อน', icon: '☀️' },
  { key: 'RAINY', label: 'ฤดูฝน', icon: '🌧️' },
  { key: 'WINTER', label: 'ฤดูหนาว', icon: '❄️' },
];

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

function safeImageUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

function currency(value: unknown) {
  const amount = Number(value);
  return Number.isFinite(amount) ? `฿${amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '฿-';
}

function seasonLabels(values: string[] | undefined) {
  const selected = Array.isArray(values) && values.length ? values : ['YEAR_ROUND'];
  return selected.map((value) => seasonFilters.find((season) => season.key === value)?.label ?? value);
}

async function fetchCatalog() {
  const [menus, categories, tags] = await Promise.all([
    apiRequest<CatalogMenu[]>('/menu-items'),
    apiRequest<CatalogCategory[]>('/catalog/categories'),
    apiRequest<CatalogTag[]>('/catalog/tags'),
  ]);
  return [
    menus.map((menu) => ({
      ...menu,
      category: categories.find((category) => String(category.category_id) === String(menu.category_id))?.category_name ?? menu.category,
    })),
    categories,
    tags,
  ] as const;
}

export default function CatalogDashboard() {
  const [menus, setMenus] = useState<CatalogMenu[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [tags, setTags] = useState<CatalogTag[]>([]);
  const [message, setMessage] = useState('');
  const [loadingData, setLoadingData] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [seasonFilter, setSeasonFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedTags, setSelectedTags] = useState<number[]>([]);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMenu, setEditorMenu] = useState<CatalogMenu | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  const roleView = useRoleView();
  const actualRole = useSyncExternalStore(subscribeToSession, () => getSession()?.user.role, () => undefined);
  const role = roleForView(actualRole, roleView);
  const canEditCatalog = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role ?? '');
  const canViewFinancials = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role ?? '');

  async function load() {
    const [menuRows, categoryRows, tagRows] = await fetchCatalog();
    setMenus(menuRows);
    setCategories(categoryRows);
    setTags(tagRows);
  }

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => getSession() ? fetchCatalog() : null)
      .then((result) => {
        if (!active) return;
        if (!result) return;
        const [menuRows, categoryRows, tagRows] = result;
        setMenus(menuRows);
        setCategories(categoryRows);
        setTags(tagRows);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ');
      })
      .finally(() => { if (active) setLoadingData(false); });
    return () => { active = false; };
  }, []);

  function openNewMenu() {
    setEditorMenu(null);
    setEditorOpen(true);
  }

  function editMenu(menu: CatalogMenu) {
    setEditorMenu(menu);
    setEditorOpen(true);
  }

  async function finishEditor() {
    await load();
    setEditorOpen(false);
    setEditorMenu(null);
    setMessage('บันทึกเมนูเรียบร้อยแล้ว');
  }

  function toggleFilterTag(tagId: number) {
    setSelectedTags((current) => current.includes(tagId) ? current.filter((value) => value !== tagId) : [...current, tagId]);
  }

  function clearFilters() {
    setSearch('');
    setCategoryFilter('ALL');
    setSeasonFilter('ALL');
    setStatusFilter('ALL');
    setSelectedTags([]);
  }

  const filteredMenus = useMemo(() => menus.filter((menu) => {
    if (categoryFilter !== 'ALL' && String(menu.category_id ?? '') !== categoryFilter) return false;
    if (seasonFilter !== 'ALL' && !(menu.seasons?.length ? menu.seasons : ['YEAR_ROUND']).includes(seasonFilter)) return false;
    if (statusFilter === 'ON_SALE' && !menu.is_active) return false;
    if (statusFilter === 'PAUSED' && menu.is_active) return false;
    if (selectedTags.some((tagId) => !menu.tags.some((tag) => Number(tag.tag_id) === tagId))) return false;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [
      menu.product_code,
      menu.menu_name,
      menu.category,
      ...menu.tags.map((tag) => tag.tag_name),
      ...(menu.bom_items ?? []).map((item) => item.item_name),
    ].some((value) => String(value ?? '').toLowerCase().includes(query));
  }), [menus, categoryFilter, seasonFilter, statusFilter, selectedTags, search]);

  const activeMenuCount = menus.filter((menu) => menu.is_active).length;
  const hasFilters = search.trim() !== '' || categoryFilter !== 'ALL' || seasonFilter !== 'ALL' || statusFilter !== 'ALL' || selectedTags.length > 0;

  function renderMenuTags(menu: CatalogMenu) {
    return menu.tags.map((tag) => <span key={tag.tag_id} className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[10px] font-semibold text-[var(--text-secondary)]">{tag.tag_name}</span>);
  }

  function renderMenuPrice(menu: CatalogMenu) {
    const cost = Number(menu.ingredient_and_packaging_cost ?? 0);
    const price = Number(menu.pos_price_thb);
    const gp = price > 0 ? (price - cost) / price * 100 : 0;
    return (
      <div className="flex items-end justify-between gap-3 border-t border-[var(--border-soft)] pt-3">
        <div><p className="text-[11px] text-[var(--text-secondary)]">ต้นทุน {currency(cost)}</p><p className="mt-0.5 text-lg font-extrabold text-[var(--text-primary)]">{currency(price)}</p></div>
        <div className="text-right"><span className="rounded-lg bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-bold text-[var(--text-primary)]">GP {gp.toFixed(1)}%</span><p className="mt-1 text-[10px] text-[var(--text-secondary)]">ราคาแนะนำ {currency(cost / (1 - Math.min(Math.max(Number(menu.target_gp_percent ?? 49.47), 0), 95) / 100))}</p></div>
      </div>
    );
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-col gap-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--accent)]"><Boxes className="h-5 w-5" /></div>
          <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-secondary)]">การจัดการข้อมูล</p><h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">รายการอาหาร สูตร BOM และคำนวณราคา</h1><p className="mt-1 text-sm text-[var(--text-secondary)]">ค้นหา จัดหมวดหมู่ และดูแลสูตรอาหารของร้าน</p></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-soft)] pt-3 sm:justify-end sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
          <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-2"><div><p className="text-[11px] font-semibold text-[var(--text-secondary)]">ทั้งหมด</p><p className="text-lg font-extrabold text-[var(--text-primary)]">{menus.length}</p></div><div><p className="text-[11px] font-semibold text-[var(--text-secondary)]">เปิดขาย</p><p className="text-lg font-extrabold text-[var(--text-primary)]">{activeMenuCount}</p></div></div>
          {canEditCatalog && <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setTaxonomyOpen(true)} className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--text-primary)] transition hover:bg-[var(--accent-soft)] sm:px-4 sm:text-sm"><FolderTree className="h-4 w-4" />จัดการหมวดหมู่ &amp; ป้ายแท็ก</button>
            <button type="button" onClick={openNewMenu} className="dw-primary inline-flex h-11 items-center gap-2 px-4 text-sm font-bold"><Plus className="h-4 w-4" />เพิ่มสินค้า</button>
          </div>}
        </div>
      </header>

      {message && <p className="mb-5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-secondary)] shadow-sm" role="status">{message}</p>}

      <section className="dw-card mb-5 space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <label className="relative min-w-0 flex-1 xl:max-w-sm">
            <span className="sr-only">ค้นหาสินค้า สูตร หรือวัตถุดิบ</span><Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input aria-label="ค้นหาสินค้า สูตร หรือวัตถุดิบ" placeholder="ค้นหารหัสเมนู ชื่อเมนู หรือวัตถุดิบ..." onChange={(event) => setSearch(event.target.value)} value={search} className="h-11 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] pl-10 pr-3 text-sm outline-none focus:border-[var(--accent)]" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="กรองตามฤดูกาล" value={seasonFilter} onChange={(event) => setSeasonFilter(event.target.value)} className="h-10 rounded-xl border border-[var(--border-soft)] bg-[var(--accent-soft)] px-3 text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">
              <option value="ALL">ฤดูกาล: ทั้งหมด</option>{seasonFilters.map((season) => <option key={season.key} value={season.key}>{season.icon} {season.label}</option>)}
            </select>
            <select aria-label="กรองตามหมวดหมู่" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-10 max-w-48 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">
              <option value="ALL">ทุกหมวดหมู่</option>{categories.filter((category) => category.is_active || String(category.category_id) === categoryFilter).map((category) => <option key={category.category_id} value={category.category_id}>{category.category_name}</option>)}
            </select>
            <select aria-label="กรองตามสถานะการขาย" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">
              <option value="ALL">สถานะ: ทั้งหมด</option><option value="ON_SALE">เปิดขายอยู่</option><option value="PAUSED">พักการขาย</option>
            </select>
            <div role="group" aria-label="รูปแบบการแสดงผล" className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--accent-soft)] p-1">
              <button type="button" aria-label="แสดงแบบกริด" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')} className={`grid h-8 w-9 place-items-center rounded-lg transition ${viewMode === 'grid' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-secondary)]'}`}><Grid2X2 className="h-4 w-4" /></button>
              <button type="button" aria-label="แสดงแบบรายการ" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} className={`grid h-8 w-9 place-items-center rounded-lg transition ${viewMode === 'list' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm' : 'text-[var(--text-secondary)]'}`}><List className="h-4 w-4" /></button>
            </div>
            {hasFilters && <button type="button" onClick={clearFilters} className="h-9 px-2 text-xs font-semibold text-[var(--accent)] underline">ล้างตัวกรอง</button>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-soft)] pt-3">
          <span className="mr-1 text-xs font-bold text-[var(--text-secondary)]">กรองตาม Tag:</span>
          {tags.filter((tag) => tag.is_active !== false).map((tag) => {
            const active = selectedTags.includes(Number(tag.tag_id));
            return <button key={tag.tag_id} type="button" aria-pressed={active} onClick={() => toggleFilterTag(Number(tag.tag_id))} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${active ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]' : 'border-[var(--border-soft)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'}`}>{active && <Check className="h-3 w-3" />}{tag.tag_name}</button>;
          })}
          {!tags.length && <span className="text-xs text-[var(--text-muted)]">ยังไม่มี Tag</span>}
        </div>
      </section>

      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-bold text-[var(--text-primary)]">สินค้าและสูตรอาหาร</h2><p className="text-xs text-[var(--text-secondary)]">{loadingData ? 'กำลังโหลด...' : `${filteredMenus.length} จาก ${menus.length} รายการ`}</p></div>
      {loadingData ? (
        <div className="dw-card flex min-h-48 items-center justify-center text-sm text-[var(--text-secondary)]">กำลังโหลดแค็ตตาล็อก...</div>
      ) : filteredMenus.length === 0 ? (
        <div className="dw-card flex min-h-56 flex-col items-center justify-center p-8 text-center">
          <Boxes className="h-8 w-8 text-[var(--accent)]" /><h3 className="mt-3 font-bold text-[var(--text-primary)]">{menus.length ? 'ไม่พบรายการอาหารที่ตรงกับตัวกรอง' : 'ยังไม่มีรายการอาหาร'}</h3><p className="mt-1 text-sm text-[var(--text-secondary)]">{menus.length ? 'ลองเปลี่ยนตัวกรองหรือคำค้นหา' : 'เพิ่มสินค้าเพื่อเริ่มจัดการสูตรและหมวดหมู่'}</p>
        </div>
      ) : viewMode === 'grid' ? (
        <section aria-label="รายการอาหารแบบกริด" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filteredMenus.map((menu) => {
            const imageUrl = safeImageUrl(menu.image_url);
            const imageKey = `${menu.menu_id}:${imageUrl ?? ''}`;
            return (
              <button key={menu.menu_id} type="button" onClick={() => editMenu(menu)} className="dw-card group flex min-w-0 flex-col overflow-hidden text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
                <div className="relative flex h-40 items-center justify-center overflow-hidden bg-[var(--accent-soft)]">
                  {imageUrl && !failedImages.has(imageKey) ? <Image src={imageUrl} alt={menu.menu_name} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" unoptimized className="object-cover transition duration-500 group-hover:scale-105" onError={() => setFailedImages((current) => new Set(current).add(imageKey))} /> : <Boxes className="h-12 w-12 text-[var(--accent)]" />}
                  <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-2 p-3"><span className="rounded-lg bg-[var(--bg-surface)]/95 px-2.5 py-1 text-[11px] font-bold text-[var(--text-primary)]">{menu.product_code}</span><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${menu.is_active ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'bg-neutral-700/90 text-white'}`}>{menu.is_active ? '● เปิดขาย' : 'พักการขาย'}</span></div>
                  <span className="absolute bottom-3 left-3 max-w-[85%] truncate rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white">{menu.category || 'ไม่ระบุหมวดหมู่'}</span>
                </div>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex-1"><h3 className="font-bold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)]">{menu.menu_name}</h3><p className="mt-1 text-xs text-[var(--text-secondary)]">{menu.description || 'ดูรายละเอียดสูตรและส่วนผสม'}</p><div className="mt-3 flex flex-wrap gap-1.5">{seasonLabels(menu.seasons).map((label) => <span key={label} className="rounded-full bg-[var(--accent-soft)] px-2 py-1 text-[10px] font-bold text-[var(--text-secondary)]">{label}</span>)}</div><div className="mt-2 flex flex-wrap gap-1.5">{renderMenuTags(menu)}</div></div>
                  {canViewFinancials && renderMenuPrice(menu)}
                  {!canViewFinancials && <div className="flex items-center justify-between border-t border-[var(--border-soft)] pt-3 text-xs font-bold text-[var(--accent)]"><span>ดูสูตรและวิธีทำ</span><span aria-hidden="true">→</span></div>}
                </div>
              </button>
            );
          })}
        </section>
      ) : (
        <section aria-label="รายการอาหารแบบตาราง" className="dw-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead className="bg-[var(--accent-soft)] text-xs text-[var(--text-secondary)]"><tr><th className="px-4 py-3">เมนู / รหัส</th><th className="px-3 py-3">หมวดหมู่ & Tag</th><th className="px-3 py-3">ฤดูกาล / สถานะ</th>{canViewFinancials && <><th className="px-3 py-3 text-right">ต้นทุน</th><th className="px-3 py-3 text-right">ราคาขาย / GP</th></>}<th className="px-4 py-3 text-right">รายละเอียด</th></tr></thead>
              <tbody className="divide-y divide-[var(--border-soft)]">{filteredMenus.map((menu) => {
                const cost = Number(menu.ingredient_and_packaging_cost ?? 0);
                const price = Number(menu.pos_price_thb);
                const gp = price > 0 ? (price - cost) / price * 100 : 0;
                return <tr key={menu.menu_id} className="transition hover:bg-[var(--bg-subtle)]"><td className="px-4 py-3"><button type="button" onClick={() => editMenu(menu)} className="text-left"><span className="block text-xs font-semibold text-[var(--text-muted)]">{menu.product_code}</span><span className="mt-1 block font-bold text-[var(--text-primary)]">{menu.menu_name}</span></button></td><td className="px-3 py-3"><span className="font-semibold text-[var(--text-primary)]">{menu.category}</span><div className="mt-1 flex flex-wrap gap-1">{renderMenuTags(menu)}</div></td><td className="px-3 py-3"><div className="flex flex-wrap gap-1">{seasonLabels(menu.seasons).map((label) => <span key={label} className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">{label}</span>)}</div><span className={`mt-1 inline-block text-xs font-semibold ${menu.is_active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>{menu.is_active ? '● เปิดขายอยู่' : '○ พักการขาย'}</span></td>{canViewFinancials && <><td className="px-3 py-3 text-right font-semibold text-[var(--text-secondary)]">{currency(cost)}</td><td className="px-3 py-3 text-right"><span className="font-extrabold text-[var(--text-primary)]">{currency(price)}</span><span className="mt-1 block text-xs text-[var(--text-secondary)]">GP {gp.toFixed(1)}%</span></td></>}<td className="px-4 py-3 text-right"><button type="button" onClick={() => editMenu(menu)} className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]">ดูสูตร / คำนวณ</button></td></tr>;
              })}</tbody>
            </table>
          </div>
        </section>
      )}

      {editorOpen && <RecipeEditorModal key={editorMenu ? String(editorMenu.menu_id) : 'new-menu'} menu={editorMenu} categories={categories} tags={tags} role={role} onClose={() => setEditorOpen(false)} onSaved={finishEditor} />}
      {taxonomyOpen && <TaxonomyManagerModal categories={categories} tags={tags} menus={menus} onClose={() => setTaxonomyOpen(false)} onChanged={load} />}
    </main>
  );
}
