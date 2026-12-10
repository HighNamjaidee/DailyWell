'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpenText, Calculator, Image as ImageIcon, LoaderCircle, Plus, Printer, Trash2, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';

export type CatalogCategory = { category_id: number; category_name: string; product_prefix: string; sort_order: number; is_active: boolean };
export type CatalogTag = { tag_id: number; tag_name: string; sort_order?: number; is_active?: boolean };
export type Ingredient = {
  ingredient_id: number | string;
  item_name: string;
  item_scope: 'INGREDIENT' | 'PACKAGING';
  purchase_unit?: string;
  purchase_cost_thb?: number | string;
  pack_to_recipe_qty?: number | string;
  recipe_unit: string;
  yield_percent?: number | string;
  image_url?: string | null;
};
export type BomSummary = { item_name: string; qty_per_unit: number | string; recipe_unit: string };
export type CatalogMenu = {
  menu_id: number | string;
  product_code: string;
  menu_name: string;
  category: string;
  category_id: number | null;
  pos_price_thb: number | string;
  delivery_price_thb?: number | string;
  target_gp_percent?: number | string;
  ingredient_and_packaging_cost?: number | string;
  image_url?: string | null;
  is_active: boolean;
  stock_deduction_enabled: boolean;
  serving_unit?: string;
  description?: string;
  seasons?: string[];
  prep_steps?: string[];
  tags: CatalogTag[];
  bom_items?: BomSummary[];
};

type BomRow = {
  bom_id: number;
  ingredient_id: number | string;
  item_name: string;
  item_scope: 'INGREDIENT' | 'PACKAGING';
  qty_per_unit: number | string;
  recipe_unit: string;
  waste_percent: number | string;
  purchase_cost_thb?: number | string;
  pack_to_recipe_qty?: number | string;
  yield_percent?: number | string;
};

type Draft = {
  menu_name: string;
  category_id: string;
  pos_price_thb: number;
  delivery_price_thb: number;
  target_gp_percent: number;
  image_url: string;
  is_active: boolean;
  stock_deduction_enabled: boolean;
  serving_unit: string;
  description: string;
  seasons: string[];
  prep_steps: string[];
  tags: number[];
};

type BomDraft = { ingredient_id: string; qty_per_unit: string; recipe_unit: string; waste_percent: string };
type Tab = 'bom' | 'steps' | 'details';
type Props = {
  menu: CatalogMenu | null;
  categories: CatalogCategory[];
  tags: CatalogTag[];
  role: string | undefined;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

const seasons = [
  { key: 'YEAR_ROUND', label: 'ตลอดทั้งปี', icon: '🌿' },
  { key: 'SUMMER', label: 'ฤดูร้อน', icon: '☀️' },
  { key: 'RAINY', label: 'ฤดูฝน', icon: '🌧️' },
  { key: 'WINTER', label: 'ฤดูหนาว', icon: '❄️' },
];

const fieldClass = 'mt-1.5 h-11 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]';

function numberValue(value: unknown, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function currency(value: number) {
  return `฿${value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function createDraft(menu: CatalogMenu | null, categories: CatalogCategory[]): Draft {
  const matchedCategory = categories.find((category) => category.category_name === menu?.category);
  return {
    menu_name: menu?.menu_name ?? '',
    category_id: menu?.category_id ? String(menu.category_id) : matchedCategory ? String(matchedCategory.category_id) : '',
    pos_price_thb: numberValue(menu?.pos_price_thb, 65),
    delivery_price_thb: numberValue(menu?.delivery_price_thb, 75),
    target_gp_percent: numberValue(menu?.target_gp_percent, 49.47),
    image_url: menu?.image_url ?? '',
    is_active: menu?.is_active ?? true,
    stock_deduction_enabled: menu?.stock_deduction_enabled ?? false,
    serving_unit: menu?.serving_unit ?? 'กล่อง',
    description: menu?.description ?? '',
    seasons: Array.isArray(menu?.seasons) && menu.seasons.length ? menu.seasons : ['YEAR_ROUND'],
    prep_steps: Array.isArray(menu?.prep_steps) ? menu.prep_steps : [],
    tags: menu?.tags.map((tag) => Number(tag.tag_id)) ?? [],
  };
}

function mapBomRows(rows: BomRow[]): BomDraft[] {
  return rows.map((row) => ({
    ingredient_id: String(row.ingredient_id),
    qty_per_unit: String(row.qty_per_unit),
    recipe_unit: row.recipe_unit,
    waste_percent: String(row.waste_percent ?? 0),
  }));
}

export function RecipeEditorModal({ menu, categories, tags, role, onClose, onSaved }: Props) {
  const isNew = menu === null;
  const canEditMenu = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role ?? '');
  const canEditBom = ['OWNER', 'SUPER_ADMIN'].includes(role ?? '');
  const canViewFinancials = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role ?? '');
  const [draft, setDraft] = useState(() => createDraft(menu, categories));
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [bom, setBom] = useState<BomDraft[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>('bom');
  const [activeStep, setActiveStep] = useState(0);
  const [loadingData, setLoadingData] = useState(true);
  const [dataLoadFailed, setDataLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    const bomRequest = menu
      ? apiRequest<BomRow[]>(`/menu-items/${encodeURIComponent(String(menu.menu_id))}/bom`)
      : Promise.resolve([]);
    Promise.all([apiRequest<Ingredient[]>('/ingredients'), bomRequest])
      .then(([ingredientRows, bomRows]) => {
        if (!active) return;
        setIngredients(ingredientRows);
        setBom(mapBomRows(bomRows));
        setLoadingData(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลสูตรไม่สำเร็จ');
        setDataLoadFailed(true);
        setLoadingData(false);
      });
    return () => { active = false; };
  }, [menu]);

  const ingredientById = useMemo(
    () => new Map(ingredients.map((ingredient) => [String(ingredient.ingredient_id), ingredient])),
    [ingredients],
  );
  const lineCosts = useMemo(() => bom.map((line) => {
    const ingredient = ingredientById.get(line.ingredient_id);
    if (!ingredient) return 0;
    const purchaseCost = numberValue(ingredient.purchase_cost_thb);
    const packQty = numberValue(ingredient.pack_to_recipe_qty);
    const yieldPercent = numberValue(ingredient.yield_percent, 100);
    const qty = numberValue(line.qty_per_unit);
    const waste = numberValue(line.waste_percent);
    if (packQty <= 0 || yieldPercent <= 0) return 0;
    return purchaseCost / packQty * qty / (yieldPercent / 100) * (1 + waste / 100);
  }), [bom, ingredientById]);
  const totalCost = lineCosts.reduce((sum, cost) => sum + cost, 0);
  const posGp = draft.pos_price_thb > 0 ? (draft.pos_price_thb - totalCost) / draft.pos_price_thb * 100 : 0;
  const deliveryGp = draft.delivery_price_thb > 0 ? (draft.delivery_price_thb - totalCost) / draft.delivery_price_thb * 100 : 0;
  const recommendedPrice = totalCost / (1 - Math.min(Math.max(draft.target_gp_percent, 0), 95) / 100);
  const tabItems: Array<{ key: Tab; label: string; icon: typeof Calculator }> = [
    { key: 'bom', label: 'ส่วนผสม BOM & ราคา', icon: Calculator },
    { key: 'steps', label: 'วิธีทำ', icon: BookOpenText },
    ...(canEditMenu ? [{ key: 'details' as const, label: 'รายละเอียดเมนู', icon: ImageIcon }] : []),
  ];

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateBom(index: number, patch: Partial<BomDraft>) {
    setBom((current) => current.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
  }

  function addBomLine() {
    if (!canEditBom) return;
    if (!ingredients.length) {
      setMessage('ยังไม่มีวัตถุดิบหรือบรรจุภัณฑ์ให้เลือก');
      return;
    }
    const ingredient = ingredients[0];
    setBom((current) => [...current, {
      ingredient_id: String(ingredient.ingredient_id),
      qty_per_unit: '1',
      recipe_unit: ingredient.recipe_unit,
      waste_percent: '0',
    }]);
  }

  function addStep() {
    updateDraft('prep_steps', [...draft.prep_steps, '']);
    setActiveStep(draft.prep_steps.length);
  }

  function moveStep(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= draft.prep_steps.length) return;
    const next = [...draft.prep_steps];
    [next[index], next[target]] = [next[target], next[index]];
    updateDraft('prep_steps', next);
    setActiveStep(target);
  }

  function ingredientToken(ingredientId: string) {
    const line = bom.find((item) => item.ingredient_id === ingredientId);
    const ingredient = ingredientById.get(ingredientId);
    if (!line || !ingredient) return '@วัตถุดิบ';
    return `@${ingredient.item_name} ${line.qty_per_unit}${line.recipe_unit}`;
  }

  function readableStep(template: string) {
    return template.replace(/\{\{ing:([^}]+)}}/g, (token, ingredientId: string) =>
      bom.some((line) => line.ingredient_id === ingredientId) ? ingredientToken(ingredientId) : '@รายการวัตถุดิบที่ถูกลบ');
  }

  function saveReadableStep(index: number, value: string) {
    let template = value;
    const ingredientIds = [...new Set(bom.map((line) => line.ingredient_id))]
      .sort((left, right) => ingredientToken(right).length - ingredientToken(left).length);
    for (const ingredientId of ingredientIds) {
      const mention = ingredientToken(ingredientId);
      if (mention !== '@วัตถุดิบ') template = template.split(mention).join(`{{ing:${ingredientId}}}`);
    }
    const next = [...draft.prep_steps];
    next[index] = template;
    updateDraft('prep_steps', next);
  }

  function insertIngredient(index: number, ingredientId: string) {
    const next = [...draft.prep_steps];
    next[index] = `${next[index] ?? ''}${next[index] ? ' ' : ''}{{ing:${ingredientId}}}`;
    updateDraft('prep_steps', next);
    setActiveStep(index);
  }

  async function save() {
    if (!canEditMenu) return;
    const category = categories.find((item) => String(item.category_id) === draft.category_id);
    if (!category) {
      setMessage('กรุณาเลือกหมวดหมู่');
      setActiveTab('details');
      return;
    }
    if (canEditBom && loadingData) {
      setMessage('รอโหลดรายการวัตถุดิบก่อนบันทึกสูตร');
      return;
    }
    if (canEditBom && dataLoadFailed) {
      setMessage('โหลดสูตรหรือรายการวัตถุดิบไม่สำเร็จ จึงไม่สามารถบันทึกสูตรได้');
      return;
    }
    if (draft.target_gp_percent < 0 || draft.target_gp_percent > 95) {
      setMessage('Target GP ต้องอยู่ระหว่าง 0–95%');
      setActiveTab('bom');
      return;
    }
    setSaving(true);
    setMessage('');
    const payload = {
      menu_name: draft.menu_name.trim(),
      category: category.category_name,
      category_id: category.category_id,
      serving_unit: draft.serving_unit.trim(),
      pos_price_thb: draft.pos_price_thb,
      delivery_price_thb: draft.delivery_price_thb,
      target_gp_percent: draft.target_gp_percent,
      image_url: draft.image_url.trim() || null,
      description: draft.description.trim(),
      is_active: draft.is_active,
      stock_deduction_enabled: draft.stock_deduction_enabled,
      seasons: draft.seasons,
      prep_steps: draft.prep_steps,
      tags: draft.tags,
      ...(canEditBom ? {
        bom: bom.map((line) => ({
          ingredient_id: Number(line.ingredient_id),
          qty_per_unit: Number(line.qty_per_unit),
          recipe_unit: line.recipe_unit,
          waste_percent: Number(line.waste_percent),
        })),
      } : {}),
    };
    try {
      if (menu) {
        await apiRequest(`/menu-items/${encodeURIComponent(String(menu.menu_id))}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/menu-items', { method: 'POST', body: JSON.stringify(payload) });
      }
      await onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกเมนูไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      data-recipe-print
      role="dialog"
      aria-modal="true"
      aria-labelledby="recipe-editor-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-2 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
      onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
    >
      <section className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-app)] shadow-2xl">
        <header className="flex shrink-0 flex-col gap-3 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)] text-[var(--accent)]"><BookOpenText className="h-5 w-5" /></div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {menu && <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2 py-1 font-bold">{menu.product_code}</span>}
                <span className={`rounded-full px-2.5 py-1 font-semibold ${draft.is_active ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]' : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'}`}>{draft.is_active ? '● เปิดขาย' : 'พักการขาย'}</span>
              </div>
              <h2 id="recipe-editor-title" className="mt-1 truncate text-lg font-extrabold text-[var(--text-primary)]">{draft.menu_name || (isNew ? 'เพิ่มเมนูใหม่' : menu?.menu_name)}</h2>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-xs font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--accent-soft)] print:hidden"><Printer className="h-4 w-4" />พิมพ์สูตรครัว</button>
            {canEditMenu && <button type="button" disabled={saving || loadingData} onClick={() => void save()} className="dw-primary inline-flex h-10 items-center gap-2 px-4 text-sm font-bold disabled:opacity-50 print:hidden">{saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}{saving ? 'กำลังบันทึก...' : 'บันทึกเมนู'}</button>}
            <button type="button" onClick={onClose} aria-label="ปิดหน้าต่างสูตร" className="grid h-10 w-10 place-items-center rounded-xl text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] print:hidden"><X className="h-5 w-5" /></button>
          </div>
        </header>

        <nav aria-label="แท็บรายละเอียดเมนู" className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--border-soft)] bg-[var(--accent-soft)]/70 px-4 sm:px-6 print:hidden">
          {tabItems.map(({ key, label, icon: Icon }) => (
            <button key={key} type="button" aria-current={activeTab === key ? 'page' : undefined} onClick={() => setActiveTab(key)} className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-xs font-bold transition sm:px-4 sm:text-sm ${activeTab === key ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}><Icon className="h-4 w-4" />{label}</button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 print:hidden">
          {message && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{message}</p>}
          {loadingData && <p className="mb-4 flex items-center gap-2 text-sm text-[var(--text-secondary)]"><LoaderCircle className="h-4 w-4 animate-spin" />กำลังโหลดสูตรและวัตถุดิบ...</p>}

          {activeTab === 'bom' && (
            <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,.8fr)]">
              <section className="dw-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-4 sm:px-5">
                  <div><h3 className="font-bold text-[var(--text-primary)]">ส่วนผสมและบรรจุภัณฑ์ (BOM)</h3><p className="mt-1 text-xs text-[var(--text-secondary)]">กำหนดปริมาณและหน่วยต่อหนึ่งเมนู</p></div>
                  {canEditBom && <button type="button" onClick={addBomLine} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"><Plus className="h-4 w-4" />เพิ่มรายการ</button>}
                </div>
                <div className="overflow-x-auto p-3 sm:p-4">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="text-[var(--text-secondary)]"><tr className="border-b border-[var(--border-soft)]"><th className="px-2 py-2">วัตถุดิบ</th><th className="px-2 py-2 text-right">ปริมาณ</th><th className="px-2 py-2">หน่วย</th>{canViewFinancials && <><th className="px-2 py-2 text-right">ต้นทุน/หน่วย</th><th className="px-2 py-2 text-right">รวม</th></>}{canEditBom && <th className="px-2 py-2" />}</tr></thead>
                    <tbody className="divide-y divide-[var(--border-soft)]">
                      {bom.map((line, index) => {
                        return (
                          <tr key={`${line.ingredient_id}-${index}`}>
                            <td className="px-2 py-2">
                              <select aria-label={`วัตถุดิบรายการ ${index + 1}`} disabled={!canEditBom} value={line.ingredient_id} onChange={(event) => {
                                const nextIngredient = ingredientById.get(event.target.value);
                                if (nextIngredient) updateBom(index, { ingredient_id: event.target.value, recipe_unit: nextIngredient.recipe_unit });
                              }} className="h-10 w-full min-w-48 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 text-xs disabled:opacity-80">
                                {ingredients.map((item) => <option key={item.ingredient_id} value={item.ingredient_id}>{item.item_name} · {item.item_scope === 'PACKAGING' ? 'บรรจุภัณฑ์' : 'วัตถุดิบ'}</option>)}
                              </select>
                            </td>
                            <td className="px-2 py-2"><input aria-label={`ปริมาณรายการ ${index + 1}`} disabled={!canEditBom} type="number" min="0.0001" step="any" value={line.qty_per_unit} onChange={(event) => updateBom(index, { qty_per_unit: event.target.value })} className="h-10 w-24 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2 text-right disabled:opacity-80" /></td>
                            <td className="px-2 py-2 text-[var(--text-secondary)]">{line.recipe_unit}</td>
                            {canViewFinancials && <><td className="px-2 py-2 text-right text-[var(--text-secondary)]">{currency(lineCosts[index] / Math.max(numberValue(line.qty_per_unit), 0.0001))}</td><td className="px-2 py-2 text-right font-bold text-[var(--text-primary)]">{currency(lineCosts[index])}</td></>}
                            {canEditBom && <td className="px-2 py-2 text-right"><button type="button" aria-label={`ลบวัตถุดิบรายการ ${index + 1}`} onClick={() => setBom((current) => current.filter((_, itemIndex) => itemIndex !== index))} className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button></td>}
                          </tr>
                        );
                      })}
                      {!bom.length && <tr><td colSpan={canViewFinancials ? (canEditBom ? 6 : 5) : (canEditBom ? 4 : 3)} className="px-3 py-10 text-center text-sm text-[var(--text-secondary)]">ยังไม่มีส่วนผสมในสูตร</td></tr>}
                    </tbody>
                  </table>
                </div>
                {canViewFinancials && <div className="m-4 mt-0 flex items-center justify-between rounded-xl border border-[var(--border-soft)] bg-[var(--accent-soft)] px-4 py-3"><span className="text-sm font-semibold text-[var(--text-secondary)]">ต้นทุนรวมต่อเมนู</span><strong className="text-xl font-extrabold text-[var(--text-primary)]">{currency(totalCost)}</strong></div>}
                {!canEditBom && <p className="px-5 pb-4 text-xs text-[var(--text-secondary)]">สิทธิ์ปัจจุบันดูสูตรได้ แต่แก้ไขส่วนผสมได้เฉพาะเจ้าของร้านและผู้ดูแลระบบ</p>}
              </section>

              {canViewFinancials ? (
                <div className="space-y-4">
                  <section className="dw-card space-y-4 p-5">
                    <div className="flex items-center justify-between gap-2"><h3 className="font-bold text-[var(--text-primary)]">ราคาขายแนะนำ</h3><span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-bold text-[var(--text-secondary)]">GP จากราคาขาย</span></div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)]">Target GP (%)<input type="number" min="0" max="95" step="0.5" disabled={!canEditMenu} className={fieldClass} value={draft.target_gp_percent} onChange={(event) => updateDraft('target_gp_percent', numberValue(event.target.value))} /></label>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--accent-soft)] p-4">
                      <div><p className="text-xs text-[var(--text-secondary)]">ราคาขายแนะนำ</p><p className="mt-1 text-2xl font-extrabold text-[var(--accent)]">{currency(recommendedPrice)}</p></div>
                      {canEditMenu && <button type="button" onClick={() => updateDraft('pos_price_thb', Math.ceil(recommendedPrice))} className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold text-[var(--text-primary)]">ใช้ราคานี้</button>}
                    </div>
                  </section>
                  <section className="dw-card space-y-4 p-5">
                    <h3 className="font-bold text-[var(--text-primary)]">ราคาขายจริงและกำไรขั้นต้น</h3>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)]">ราคาหน้าร้าน<input type="number" min="0" step="0.01" disabled={!canEditMenu} className={fieldClass} value={draft.pos_price_thb} onChange={(event) => updateDraft('pos_price_thb', numberValue(event.target.value))} /></label>
                    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-3"><div className="flex items-center justify-between gap-3 text-xs text-[var(--text-secondary)]"><span>กำไรขั้นต้น (GP)</span><strong className="text-base text-[var(--text-primary)]">{currency(draft.pos_price_thb - totalCost)} · {posGp.toFixed(1)}%</strong></div></div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)]">ราคา Delivery<input type="number" min="0" step="0.01" disabled={!canEditMenu} className={fieldClass} value={draft.delivery_price_thb} onChange={(event) => updateDraft('delivery_price_thb', numberValue(event.target.value))} /></label>
                    <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-3"><div className="flex items-center justify-between gap-3 text-xs text-[var(--text-secondary)]"><span>GP Delivery</span><strong className="text-base text-[var(--text-primary)]">{currency(draft.delivery_price_thb - totalCost)} · {deliveryGp.toFixed(1)}%</strong></div></div>
                  </section>
                </div>
              ) : (
                <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><span className="text-lg">🔒</span><p>ซ่อนต้นทุน ราคาขาย และกำไรขั้นต้นตามสิทธิ์การใช้งาน</p></div>
              )}
            </div>
          )}

          {activeTab === 'steps' && (
            <section className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div><h3 className="font-bold text-[var(--text-primary)]">วิธีทำและแท็กวัตถุดิบ (@)</h3><p className="mt-1 text-xs text-[var(--text-secondary)]">พิมพ์ขั้นตอน หรือเลือกวัตถุดิบเพื่อแทรกแท็กที่อัปเดตปริมาณตาม BOM</p></div>
                {canEditMenu && <button type="button" onClick={addStep} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--brand-950)] px-4 text-xs font-bold text-[var(--brand-50)] hover:opacity-90"><Plus className="h-4 w-4" />เพิ่มขั้นตอน</button>}
              </div>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-3">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">แทรกวัตถุดิบ:</span>
                {bom.map((line, index) => {
                  const ingredient = ingredientById.get(line.ingredient_id);
                  return ingredient && <button key={`${line.ingredient_id}-${index}`} type="button" disabled={!canEditMenu} onClick={() => insertIngredient(activeStep, line.ingredient_id)} className="rounded-full border border-[var(--border-soft)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-60">+ @{ingredient.item_name} ({line.qty_per_unit}{line.recipe_unit})</button>;
                })}
                {!bom.length && <span className="text-xs text-[var(--text-secondary)]">เพิ่ม BOM เพื่อเลือกวัตถุดิบ</span>}
              </div>
              <div className="space-y-3">
                {draft.prep_steps.map((step, index) => (
                  <article key={index} className="dw-card flex gap-3 p-4">
                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)]">{index + 1}</span>
                      {canEditMenu && <button type="button" aria-label={`ย้ายขั้นตอน ${index + 1} ขึ้น`} disabled={index === 0} onClick={() => moveStep(index, -1)} className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>}
                      {canEditMenu && <button type="button" aria-label={`ย้ายขั้นตอน ${index + 1} ลง`} disabled={index === draft.prep_steps.length - 1} onClick={() => moveStep(index, 1)} className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>}
                    </div>
                    <textarea aria-label={`วิธีทำขั้นตอน ${index + 1}`} disabled={!canEditMenu} rows={3} value={readableStep(step)} onFocus={() => setActiveStep(index)} onChange={(event) => saveReadableStep(index, event.target.value)} placeholder="อธิบายขั้นตอนการทำ..." className="min-h-20 flex-1 resize-y rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-80" />
                    {canEditMenu && <button type="button" aria-label={`ลบขั้นตอน ${index + 1}`} onClick={() => updateDraft('prep_steps', draft.prep_steps.filter((_, itemIndex) => itemIndex !== index))} className="shrink-0 rounded-lg p-2 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-700"><Trash2 className="h-4 w-4" /></button>}
                  </article>
                ))}
                {!draft.prep_steps.length && <div className="dw-card p-8 text-center text-sm text-[var(--text-secondary)]">ยังไม่มีวิธีทำ</div>}
              </div>
            </section>
          )}

          {activeTab === 'details' && (
            <section className="dw-card mx-auto max-w-3xl space-y-5 p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
                <label className="block text-sm font-semibold text-[var(--text-primary)]">ชื่อสินค้า / เมนู<input required maxLength={200} className={fieldClass} value={draft.menu_name} onChange={(event) => updateDraft('menu_name', event.target.value)} /></label>
                <label className="block text-sm font-semibold text-[var(--text-primary)]">หน่วยขาย<input maxLength={32} className={fieldClass} value={draft.serving_unit} onChange={(event) => updateDraft('serving_unit', event.target.value)} /></label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-[var(--text-primary)]">หมวดหมู่<select required className={fieldClass} value={draft.category_id} onChange={(event) => updateDraft('category_id', event.target.value)}><option value="">เลือกหมวดหมู่</option>{categories.filter((category) => category.is_active || String(category.category_id) === draft.category_id).map((category) => <option key={category.category_id} value={category.category_id}>{category.category_name}</option>)}</select></label>
                <label className="block text-sm font-semibold text-[var(--text-primary)]">สถานะจำหน่าย<select className={fieldClass} value={draft.is_active ? 'ON_SALE' : 'PAUSED'} onChange={(event) => updateDraft('is_active', event.target.value === 'ON_SALE')}><option value="ON_SALE">เปิดขายอยู่</option><option value="PAUSED">พักการขาย</option></select></label>
              </div>
              <fieldset className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-4">
                <legend className="px-1 text-sm font-bold text-[var(--text-primary)]">การตัดสต็อก</legend>
                <label className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                  <input aria-label="เปิดการตัดสต็อกตามสูตร BOM" type="checkbox" className="accent-[var(--accent)]" checked={draft.stock_deduction_enabled} onChange={(event) => updateDraft('stock_deduction_enabled', event.target.checked)} />
                  ตัดสต็อกตามสูตร BOM เมื่อยืนยันการขาย
                </label>
                <p className="mt-2 text-xs text-[var(--text-secondary)]">ปิดไว้เป็นค่าเริ่มต้น: ระบบจะไม่ตรวจและไม่ตัดสต็อกของสินค้านี้</p>
              </fieldset>
              <fieldset className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-4">
                <legend className="px-1 text-sm font-bold text-[var(--text-primary)]">ฤดูกาลที่มีขาย</legend>
                <p className="mb-3 text-xs text-[var(--text-secondary)]">เลือกได้หลายฤดูกาล ใช้เป็นตัวกรองในแค็ตตาล็อก</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {seasons.map((season) => <label key={season.key} className="flex items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"><input type="checkbox" className="accent-[var(--accent)]" checked={draft.seasons.includes(season.key)} onChange={(event) => {
                    const next = event.target.checked ? [...draft.seasons.filter((value) => value !== 'YEAR_ROUND'), season.key] : draft.seasons.filter((value) => value !== season.key);
                    updateDraft('seasons', next.length ? next : ['YEAR_ROUND']);
                  }} />{season.icon} {season.label}</label>)}
                </div>
              </fieldset>
              <label className="block text-sm font-semibold text-[var(--text-primary)]">คำอธิบาย<textarea rows={3} maxLength={2000} className={`${fieldClass} h-auto py-3`} value={draft.description} onChange={(event) => updateDraft('description', event.target.value)} /></label>
              <label className="block text-sm font-semibold text-[var(--text-primary)]">URL รูปเมนู<input type="url" maxLength={2048} className={fieldClass} value={draft.image_url} onChange={(event) => updateDraft('image_url', event.target.value)} placeholder="https://..." /></label>
              <fieldset>
                <legend className="text-sm font-semibold text-[var(--text-primary)]">ป้ายแท็กสินค้า</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {tags.filter((tag) => tag.is_active !== false).map((tag) => <label key={tag.tag_id} className="flex items-center gap-2 rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]"><input type="checkbox" className="accent-[var(--accent)]" checked={draft.tags.includes(Number(tag.tag_id))} onChange={(event) => updateDraft('tags', event.target.checked ? [...draft.tags, Number(tag.tag_id)] : draft.tags.filter((id) => id !== Number(tag.tag_id)))} />{tag.tag_name}</label>)}
                  {!tags.some((tag) => tag.is_active !== false) && <p className="text-xs text-[var(--text-secondary)]">ยังไม่มี Tag สร้าง Tag ได้จากหน้ารายการแค็ตตาล็อก</p>}
                </div>
              </fieldset>
            </section>
          )}
        </div>

        <article className="hidden print:block print:px-10 print:py-8">
          <h1 className="text-2xl font-bold">{draft.menu_name}</h1>
          <p className="mt-2 text-sm">{menu ? `รหัสสินค้า ${menu.product_code} · ` : ''}{categories.find((category) => String(category.category_id) === draft.category_id)?.category_name || menu?.category || '-'} · {draft.is_active ? 'เปิดขาย' : 'พักการขาย'}</p>
          {canViewFinancials && <p className="mt-2 text-sm">{`ราคาขาย ${currency(draft.pos_price_thb)} · ต้นทุน ${currency(totalCost)} · GP ${posGp.toFixed(1)}%`}</p>}
          {draft.description && <p className="mt-4 text-sm">{draft.description}</p>}
          <h2 className="mt-6 border-b pb-2 text-lg font-bold">ส่วนผสม BOM</h2>
          <ul className="mt-3 space-y-1 text-sm">{bom.map((line, index) => <li key={`${line.ingredient_id}-${index}`}>{ingredientById.get(line.ingredient_id)?.item_name || 'วัตถุดิบ'} · {line.qty_per_unit}{line.recipe_unit}{canViewFinancials ? ` · ${currency(lineCosts[index])}` : ''}</li>)}</ul>
          <h2 className="mt-6 border-b pb-2 text-lg font-bold">วิธีทำ</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-6 text-sm">{draft.prep_steps.map((step, index) => <li key={index}>{readableStep(step)}</li>)}</ol>
        </article>
      </section>
    </div>
  );
}
