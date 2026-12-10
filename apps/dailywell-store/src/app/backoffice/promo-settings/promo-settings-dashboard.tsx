'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ArrowDown, ArrowUp, Check, Eye, Gift, ImagePlus, Plus, Save, ShieldCheck, Trash2,
} from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';

type Role = 'OWNER' | 'MANAGER' | 'CASHIER' | 'SUPER_ADMIN';
type PricingMode = 'FIXED_BUNDLE' | 'SELECTIVE_SLOTS';
type MenuItem = {
  menu_id: string;
  menu_name: string;
  pos_price_thb: number;
  category: string;
  image_url?: string | null;
  is_active?: boolean;
};
type MenuCost = { menu_id: string; ingredient_and_packaging_cost: number };
type Branch = { branch_code: string; branch_name: string };
type PromoSlot = {
  slot_index: number;
  scope_type: 'CATEGORY' | 'PRODUCT';
  menu_id: string;
  category_name: string;
  is_charged: boolean;
  required_qty: number;
  role_in_promo?: string;
};
type Promo = {
  promo_pkg_id?: number;
  promo_code: string;
  promo_name: string;
  promo_type: 'BUNDLE_DISCOUNT' | 'BUY_X_GET_Y_FREE';
  discount_type: 'FIXED_AMOUNT' | 'PERCENT' | 'SET_PRICE' | 'FREE_ITEM';
  discount_value: number;
  buy_qty: number;
  free_qty: number;
  fixed_bundle_price?: number | null;
  pricing_mode?: 'LEGACY' | PricingMode;
  show_on_customer_display?: boolean;
  is_active: boolean;
  branch_scope: string;
  items?: Array<{
    menu_id: string | null;
    role_in_promo: string;
    required_qty: number;
    slot_index?: number;
    scope_type?: 'CATEGORY' | 'PRODUCT';
    category_name?: string | null;
    is_charged?: boolean;
  }>;
};
type PromoForm = {
  promo_name: string;
  branch_scope: string;
  is_active: boolean;
  show_on_customer_display: boolean;
  pricing_mode: PricingMode;
  fixed_bundle_price: number;
};
type Slide = {
  slide_code: string;
  slide_order: number;
  badge: string;
  price_tag: string;
  title: string;
  subtitle: string;
  image_url: string;
  is_active: boolean;
};
type DisplaySettings = {
  branch_scope: string;
  slide_duration_seconds: number;
  recommended_menu_ids: string[];
  slides: Slide[];
};

const GP_THRESHOLD = 49.47;
const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=1200&q=80';
const SAMPLE_IMAGES = [
  { label: 'ไอติมโฮมเมด', url: FALLBACK_IMAGE },
  { label: 'สลัดและน้ำสลัด', url: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=1200&q=80' },
  { label: 'มัทฉะและเครื่องดื่ม', url: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=1200&q=80' },
];

function freshForm(branchScope: string): PromoForm {
  return {
    promo_name: '',
    branch_scope: branchScope,
    is_active: true,
    show_on_customer_display: true,
    pricing_mode: 'FIXED_BUNDLE',
    fixed_bundle_price: 99,
  };
}

function freshSlots(menu: MenuItem[]): PromoSlot[] {
  const firstCategory = menu.find((item) => item.category)?.category ?? '';
  return [
    { slot_index: 0, scope_type: 'CATEGORY', menu_id: '', category_name: firstCategory, is_charged: true, required_qty: 1 },
    { slot_index: 1, scope_type: 'CATEGORY', menu_id: '', category_name: firstCategory, is_charged: true, required_qty: 1 },
    { slot_index: 2, scope_type: 'CATEGORY', menu_id: '', category_name: firstCategory, is_charged: false, required_qty: 1 },
  ];
}

function defaultSlides(menu: MenuItem[]): Slide[] {
  return menu.filter((item) => item.is_active !== false).slice(0, 3).map((item, index) => ({
    slide_code: `SLD-${String(index + 1).padStart(2, '0')}`,
    slide_order: index,
    badge: 'เมนูแนะนำประจำสัปดาห์',
    price_tag: `฿${Number(item.pos_price_thb).toLocaleString('th-TH')}`,
    title: item.menu_name,
    subtitle: item.category,
    image_url: item.image_url || SAMPLE_IMAGES[index % SAMPLE_IMAGES.length].url,
    is_active: true,
  }));
}

function formatBaht(value: number) {
  return `฿${value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function mapPromoToForm(promo: Promo, menu: MenuItem[]) {
  const slots = (promo.items ?? []).flatMap((item, index) => {
    const quantity = Math.max(1, Number(item.required_qty ?? 1));
    return Array.from({ length: quantity }, (_, unitIndex) => ({
      slot_index: index + unitIndex,
      scope_type: item.scope_type ?? 'PRODUCT',
      menu_id: item.menu_id ? String(item.menu_id) : '',
      category_name: item.category_name ?? '',
      is_charged: item.is_charged ?? item.role_in_promo !== 'FREE_REWARD',
      required_qty: 1,
      role_in_promo: item.role_in_promo,
    }));
  });
  const price = slots.reduce((total, slot) => {
    if (slot.scope_type === 'CATEGORY') {
      const candidates = menu.filter((item) => item.category === slot.category_name);
      return total + (candidates.length
        ? candidates.reduce((sum, item) => sum + Number(item.pos_price_thb), 0) / candidates.length
        : 0);
    }
    return total + Number(menu.find((item) => item.menu_id === slot.menu_id)?.pos_price_thb ?? 0);
  }, 0);
  const legacyBundlePrice = promo.discount_type === 'SET_PRICE'
    ? Number(promo.discount_value)
    : promo.discount_type === 'PERCENT'
      ? Math.max(0, price * (1 - Number(promo.discount_value) / 100))
      : Math.max(0, price - Number(promo.discount_value));
  return {
    form: {
      promo_name: promo.promo_name,
      branch_scope: promo.branch_scope,
      is_active: promo.is_active,
      show_on_customer_display: promo.show_on_customer_display ?? false,
      pricing_mode: promo.pricing_mode === 'SELECTIVE_SLOTS' ||
        (promo.pricing_mode === 'LEGACY' && promo.promo_type === 'BUY_X_GET_Y_FREE')
        ? 'SELECTIVE_SLOTS' as const
        : 'FIXED_BUNDLE' as const,
      fixed_bundle_price: Number(promo.fixed_bundle_price ?? legacyBundlePrice),
    },
    slots,
  };
}

export default function PromoSettingsDashboard() {
  const router = useRouter();
  const [role, setRole] = useState<Role | ''>('');
  const [userBranch, setUserBranch] = useState('');
  const [branchScope, setBranchScope] = useState('');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [activeTab, setActiveTab] = useState<'promos' | 'slides'>('promos');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [selectedPromoCode, setSelectedPromoCode] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [promoForm, setPromoForm] = useState<PromoForm>(freshForm('ALL'));
  const [slots, setSlots] = useState<PromoSlot[]>([]);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [slideDuration, setSlideDuration] = useState(4.5);
  const [recommendedMenuIds, setRecommendedMenuIds] = useState<string[]>([]);
  const [selectedSlideCode, setSelectedSlideCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadedSlidesBranch, setLoadedSlidesBranch] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);

  const isOwner = role === 'OWNER' || role === 'SUPER_ADMIN';
  const canEdit = isOwner || role === 'MANAGER';
  const selectedPromo = promos.find((promo) => promo.promo_code === selectedPromoCode);
  const canEditSelectedPromo = isOwner || (role === 'MANAGER' && selectedPromo?.branch_scope === userBranch);
  const currentSlide = slides.find((slide) => slide.slide_code === selectedSlideCode);
  const categories = useMemo(() => [...new Set(menu.map((item) => item.category).filter(Boolean))].sort(), [menu]);

  const setStatus = useCallback((text: string, isError = false) => {
    setNotice(text);
    setNoticeIsError(isError);
  }, []);

  const loadPromos = useCallback(async () => {
    const result = await apiRequest<Promo[]>('/promo-packages');
    const loadedPromos = Array.isArray(result) ? result : [];
    setPromos(loadedPromos);
    return loadedPromos;
  }, []);

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'].includes(session.user.role)) {
      router.replace('/backoffice');
      return;
    }
    const currentRole = session.user.role as Role;
    const currentBranch = session.user.branchCode || 'ALL';
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setRole(currentRole);
      setUserBranch(currentBranch);
      setBranchScope(currentBranch);
      setBranchFilter(currentBranch === 'ALL' ? 'ALL' : currentBranch);
    });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    if (!role) return;
    let active = true;
    Promise.all([
      apiRequest<Promo[]>('/promo-packages'),
      apiRequest<MenuItem[]>('/menu-items'),
      isOwner ? apiRequest<Branch[]>('/branches') : Promise.resolve([] as Branch[]),
    ]).then(async ([promoResult, menuResult, branchResult]) => {
      if (!active) return;
      const loadedMenu = Array.isArray(menuResult) ? menuResult : [];
      setPromos(Array.isArray(promoResult) ? promoResult : []);
      setMenu(loadedMenu);
      setBranches(Array.isArray(branchResult) ? branchResult : []);
      if (role !== 'CASHIER') {
        const costEntries = await Promise.all(loadedMenu.map(async (item) => {
          const cost = await apiRequest<MenuCost>(`/menu-items/${encodeURIComponent(item.menu_id)}/cost`);
          return [item.menu_id, Number(cost.ingredient_and_packaging_cost)] as const;
        }));
        if (active) setCosts(Object.fromEntries(costEntries));
      }
      if (active) setLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      setStatus(error instanceof Error ? error.message : 'โหลดข้อมูลโปรโมชันไม่สำเร็จ', true);
      setLoading(false);
    });
    return () => { active = false; };
  }, [isOwner, loadPromos, role, setStatus]);

  useEffect(() => {
    if (!role || !branchScope) return;
    let active = true;
    apiRequest<DisplaySettings>(`/promo-packages/customer-slides?branch_scope=${encodeURIComponent(branchScope)}`)
      .then((settings) => {
        if (!active) return;
        const loadedSlides = Array.isArray(settings.slides) && settings.slides.length
          ? settings.slides
          : defaultSlides(menu);
        setSlides(loadedSlides);
        setSlideDuration(Number(settings.slide_duration_seconds) || 4.5);
        setRecommendedMenuIds(Array.isArray(settings.recommended_menu_ids)
          ? settings.recommended_menu_ids.map(String)
          : []);
        const selectableSlides = role === 'CASHIER' ? loadedSlides.filter((slide) => slide.is_active) : loadedSlides;
        setSelectedSlideCode(selectableSlides[0]?.slide_code ?? '');
        setLoadedSlidesBranch(branchScope);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus(error instanceof Error ? error.message : 'โหลดสไลด์ไม่สำเร็จ', true);
        setLoadedSlidesBranch(branchScope);
      });
    return () => { active = false; };
  }, [branchScope, menu, role, setStatus]);

  const slotMetrics = (slot: PromoSlot) => {
    const products = slot.scope_type === 'CATEGORY'
      ? menu.filter((item) => item.category === slot.category_name)
      : menu.filter((item) => item.menu_id === slot.menu_id);
    const price = products.length
      ? products.reduce((sum, item) => sum + Number(item.pos_price_thb), 0) / products.length
      : 0;
    const productCosts = products.map((item) => costs[item.menu_id]);
    const cost = productCosts.length && productCosts.every(Number.isFinite)
      ? productCosts.reduce((sum, value) => sum + value, 0) / productCosts.length
      : null;
    return { price, cost, productCount: products.length };
  };

  const financials = useMemo(() => {
    const metrics = slots.map(slotMetrics);
    const normalPrice = metrics.reduce((sum, item) => sum + item.price, 0);
    const bomCost = metrics.every((item) => item.cost !== null)
      ? metrics.reduce((sum, item) => sum + (item.cost ?? 0), 0)
      : null;
    const finalPrice = promoForm.pricing_mode === 'FIXED_BUNDLE'
      ? Number(promoForm.fixed_bundle_price) || 0
      : slots.reduce((sum, slot, index) => sum + (slot.is_charged ? metrics[index].price : 0), 0);
    const gp = bomCost !== null && finalPrice > 0 ? ((finalPrice - bomCost) / finalPrice) * 100 : null;
    return { normalPrice, bomCost, finalPrice, gp };
  // slotMetrics reads the current catalog and BOM costs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [costs, menu, promoForm.fixed_bundle_price, promoForm.pricing_mode, slots]);

  const visiblePromos = promos.filter((promo) => {
    if (role === 'CASHIER' && !promo.is_active) return false;
    return branchFilter === 'ALL' || promo.branch_scope === 'ALL' || promo.branch_scope === branchFilter;
  });
  const visibleSlides = role === 'CASHIER' ? slides.filter((slide) => slide.is_active) : slides;

  function startNewPromo() {
    setIsCreating(true);
    setSelectedPromoCode('');
    setPromoForm(freshForm(branchScope));
    setSlots(freshSlots(menu));
    setActiveTab('promos');
    setStatus('');
  }

  function selectPromo(promo: Promo) {
    setIsCreating(false);
    setSelectedPromoCode(promo.promo_code);
    const draft = mapPromoToForm(promo, menu);
    setPromoForm(draft.form);
    setSlots(draft.slots);
    setStatus('');
  }

  function updateSlot(index: number, patch: Partial<PromoSlot>) {
    setSlots((current) => current.map((slot, position) => position === index
      ? { ...slot, ...patch, slot_index: position }
      : slot));
  }

  function changeSlotScope(index: number, scopeType: PromoSlot['scope_type']) {
    updateSlot(index, {
      scope_type: scopeType,
      menu_id: scopeType === 'PRODUCT' ? menu[0]?.menu_id ?? '' : '',
      category_name: scopeType === 'CATEGORY' ? categories[0] ?? '' : '',
    });
  }

  async function savePromo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!promoForm.promo_name.trim()) {
      setStatus('กรุณากรอกชื่อโปรโมชัน', true);
      return;
    }
    if (!slots.length || slots.some((slot) => slot.scope_type === 'PRODUCT' ? !slot.menu_id : !slot.category_name)) {
      setStatus('กรุณากำหนดสินค้าให้ครบทุกชิ้น', true);
      return;
    }
    if (promoForm.pricing_mode === 'SELECTIVE_SLOTS' && !slots.some((slot) => slot.is_charged)) {
      setStatus('กรุณาเลือกอย่างน้อย 1 ชิ้นที่คิดราคา', true);
      return;
    }
    if (promoForm.pricing_mode === 'FIXED_BUNDLE' && promoForm.fixed_bundle_price <= 0) {
      setStatus('ราคาเหมาชุดต้องมากกว่า 0 บาท', true);
      return;
    }
    if (role === 'MANAGER' && promoForm.branch_scope !== userBranch) {
      setStatus('ผู้จัดการแก้ไขโปรโมชันได้เฉพาะสาขาที่ดูแล', true);
      return;
    }

    const payload = {
      promo_name: promoForm.promo_name.trim(),
      branch_scope: promoForm.branch_scope,
      is_active: promoForm.is_active,
      show_on_customer_display: promoForm.show_on_customer_display,
      pricing_mode: promoForm.pricing_mode,
      fixed_bundle_price: promoForm.pricing_mode === 'FIXED_BUNDLE' ? promoForm.fixed_bundle_price : null,
      promo_type: promoForm.pricing_mode === 'FIXED_BUNDLE' ? 'BUNDLE_DISCOUNT' : 'BUY_X_GET_Y_FREE',
      discount_type: promoForm.pricing_mode === 'FIXED_BUNDLE' ? 'SET_PRICE' : 'FREE_ITEM',
      discount_value: promoForm.pricing_mode === 'FIXED_BUNDLE' ? promoForm.fixed_bundle_price : 0,
      buy_qty: slots.filter((slot) => slot.is_charged).length,
      free_qty: slots.filter((slot) => !slot.is_charged).length,
      items: slots.map((slot, index) => ({
        slot_index: index,
        scope_type: slot.scope_type,
        menu_id: slot.scope_type === 'PRODUCT' ? slot.menu_id : null,
        category_name: slot.scope_type === 'CATEGORY' ? slot.category_name : null,
        role_in_promo: promoForm.pricing_mode === 'FIXED_BUNDLE'
          ? 'REQUIRED'
          : slot.is_charged ? 'ELIGIBLE_BUY' : 'FREE_REWARD',
        required_qty: 1,
        is_charged: promoForm.pricing_mode === 'FIXED_BUNDLE' ? true : slot.is_charged,
        deduct_bom_stock: true,
      })),
    };

    setSaving(true);
    setStatus('');
    try {
      let createdPromoCode = '';
      if (isCreating) {
        const created = await apiRequest<Promo>('/promo-packages', { method: 'POST', body: JSON.stringify(payload) });
        createdPromoCode = created.promo_code;
      } else {
        await apiRequest(`/promo-packages/${encodeURIComponent(selectedPromoCode)}`, { method: 'PATCH', body: JSON.stringify(payload) });
      }
      const refreshed = await loadPromos();
      const savedPromo = isCreating
        ? refreshed.find((promo) => promo.promo_code === createdPromoCode)
        : refreshed.find((promo) => promo.promo_code === selectedPromoCode);
      if (savedPromo) {
        selectPromo(savedPromo);
        setStatus(`บันทึกโปรโมชัน ${savedPromo.promo_code} แล้ว`);
      } else {
        setIsCreating(false);
        setStatus('บันทึกโปรโมชันแล้ว');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'บันทึกโปรโมชันไม่สำเร็จ', true);
    } finally {
      setSaving(false);
    }
  }

  async function togglePromo(promo: Promo) {
    if (!canEdit || (role === 'MANAGER' && promo.branch_scope !== userBranch)) return;
    setSaving(true);
    setStatus('');
    try {
      await apiRequest(`/promo-packages/${encodeURIComponent(promo.promo_code)}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !promo.is_active }),
      });
      setPromos((current) => current.map((item) => item.promo_code === promo.promo_code
        ? { ...item, is_active: !item.is_active }
        : item));
      setStatus('อัปเดตสถานะโปรโมชันแล้ว');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'อัปเดตโปรโมชันไม่สำเร็จ', true);
    } finally {
      setSaving(false);
    }
  }

  function updateSlide(slideCode: string, patch: Partial<Slide>) {
    setSlides((current) => current.map((slide) => slide.slide_code === slideCode ? { ...slide, ...patch } : slide));
  }

  function addSlide() {
    let number = slides.length + 1;
    const existing = new Set(slides.map((slide) => slide.slide_code));
    while (existing.has(`SLD-${String(number).padStart(2, '0')}`)) number += 1;
    const slide: Slide = {
      slide_code: `SLD-${String(number).padStart(2, '0')}`,
      slide_order: slides.length,
      badge: 'เมนูแนะนำใหม่',
      price_tag: 'ราคาพิเศษ',
      title: 'เมนูแนะนำรายการใหม่',
      subtitle: '',
      image_url: FALLBACK_IMAGE,
      is_active: true,
    };
    setSlides((current) => [...current, slide]);
    setSelectedSlideCode(slide.slide_code);
  }

  function reorderSlide(index: number, offset: -1 | 1) {
    if (role === 'CASHIER') return;
    const destination = index + offset;
    if (destination < 0 || destination >= slides.length) return;
    const reordered = [...slides];
    [reordered[index], reordered[destination]] = [reordered[destination], reordered[index]];
    setSlides(reordered.map((slide, position) => ({ ...slide, slide_order: position })));
  }

  async function saveSlides() {
    if (!canEdit) return;
    setSaving(true);
    setStatus('');
    try {
      await apiRequest<DisplaySettings>('/promo-packages/customer-slides', {
        method: 'PUT',
        body: JSON.stringify({
          branch_scope: branchScope,
          slide_duration_seconds: slideDuration,
          recommended_menu_ids: recommendedMenuIds,
          slides: slides.map((slide, index) => ({ ...slide, slide_order: index })),
        }),
      });
      setStatus('บันทึกสไลด์และเมนูแนะนำแล้ว');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'บันทึกสไลด์ไม่สำเร็จ', true);
    } finally {
      setSaving(false);
    }
  }

  const inputClass = 'mt-1.5 h-11 w-full rounded-[var(--radius-elem)] border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]';
  const canCreate = role === 'OWNER' || role === 'SUPER_ADMIN';

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--text-secondary)]">BACK-OF-HOUSE · {branchScope || '...'}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">ตั้งค่าโปรโมชันและเมนูแนะนำ</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">ตั้งค่าโปรโมชันรายชิ้น คำนวณ BOM และจัดการสไลด์บนจอฝั่งลูกค้า</p>
        </div>
        {activeTab === 'slides' && isOwner && branches.length > 0 && (
          <label className="text-sm font-semibold">สาขาของสไลด์
            <select className={`${inputClass} min-w-64`} value={branchScope} onChange={(event) => setBranchScope(event.target.value)}>
              <option value="ALL">ทุกสาขา</option>
              {branches.map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code} · {branch.branch_name}</option>)}
            </select>
          </label>
        )}
      </header>

      <div className="dw-card dw-cut-rule mt-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <p className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 shrink-0 text-[var(--accent-hover)]" />
          {role === 'CASHIER'
            ? 'สิทธิ์ CASHIER: ดูได้เฉพาะโปรโมชันและสไลด์ที่เปิดใช้งาน'
            : role === 'MANAGER'
              ? `สิทธิ์ MANAGER: แก้ไขโปรโมชันและสไลด์ได้เฉพาะสาขา ${userBranch} · สร้างรายการใหม่ไม่ได้`
              : 'สิทธิ์ OWNER: สร้างและจัดการโปรโมชัน พร้อมดูต้นทุน BOM และ % GP'}
        </p>
        <span className="rounded-full border border-[var(--cut-border)] bg-[var(--cut-soft)] px-3 py-1 text-xs font-semibold">ตัดสต็อก BOM ครบทุกชิ้น · GP เป้าหมาย {GP_THRESHOLD}%</span>
      </div>

      {notice && <p role={noticeIsError ? 'alert' : 'status'} className={`mt-4 rounded-lg p-3 text-sm ${noticeIsError ? 'bg-red-50 text-red-800' : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'}`}>{notice}</p>}
      {loading ? <p className="mt-6 text-sm text-[var(--text-secondary)]">กำลังโหลดข้อมูลโปรโมชัน...</p> : (
        <>
          <nav className="dw-card mt-6 flex flex-wrap items-center justify-between gap-2 p-2" aria-label="เมนูตั้งค่าโปรโมชัน">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setActiveTab('promos')} className={`rounded-lg px-4 py-2.5 text-sm font-bold ${activeTab === 'promos' ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'}`}>
                <Gift className="mr-2 inline h-4 w-4" />ชุดโปรโมชันสินค้า <span className="ml-1 rounded-full bg-black/10 px-2 py-0.5 text-xs">{promos.length}</span>
              </button>
              <button type="button" onClick={() => setActiveTab('slides')} className={`rounded-lg px-4 py-2.5 text-sm font-bold ${activeTab === 'slides' ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'}`}>
                <Eye className="mr-2 inline h-4 w-4" />สไลด์โปรโมชันและเมนูแนะนำ <span className="ml-1 rounded-full bg-black/10 px-2 py-0.5 text-xs">{slides.length}</span>
              </button>
            </div>
            {activeTab === 'promos' && canCreate && (
              <button type="button" onClick={startNewPromo} className="dw-primary flex h-10 items-center gap-2 px-4 text-sm font-bold"><Plus className="h-4 w-4" />สร้างโปรโมชันใหม่</button>
            )}
            {activeTab === 'slides' && canCreate && (
              <button type="button" onClick={addSlide} className="dw-primary flex h-10 items-center gap-2 px-4 text-sm font-bold"><Plus className="h-4 w-4" />เพิ่มสไลด์ใหม่</button>
            )}
          </nav>

          {activeTab === 'promos' ? (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
              <section className="dw-card space-y-4 p-5 lg:col-span-6" aria-label="รายการชุดโปรโมชัน">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="text-lg font-bold">รายการชุดโปรโมชันทั้งหมด</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">ราคาโปรโมชันเทียบราคาปกติ พร้อมเงื่อนไขรายชิ้น</p></div>
                  {isOwner ? (
                    <select aria-label="กรองสาขา" className="h-10 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-xs font-semibold" value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)}>
                      <option value="ALL">ทุกสาขา</option>
                      {branches.map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code}</option>)}
                    </select>
                  ) : <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1 text-xs font-semibold">{userBranch}</span>}
                </div>
                <div className="dw-cut-rule" />
                {visiblePromos.length ? visiblePromos.map((promo) => {
                  const promoDraft = mapPromoToForm(promo, menu);
                  const savedSlots = promoDraft.slots;
                  const totalCost = savedSlots.reduce((sum, slot) => sum + (slot.scope_type === 'CATEGORY'
                    ? (menu.filter((item) => item.category === slot.category_name).reduce((sub, item) => sub + (costs[item.menu_id] ?? 0), 0) / Math.max(1, menu.filter((item) => item.category === slot.category_name).length))
                    : costs[slot.menu_id] ?? 0), 0);
                  const normalPrice = savedSlots.reduce((sum, slot) => sum + (slot.scope_type === 'CATEGORY'
                    ? (menu.filter((item) => item.category === slot.category_name).reduce((sub, item) => sub + Number(item.pos_price_thb), 0) / Math.max(1, menu.filter((item) => item.category === slot.category_name).length))
                    : Number(menu.find((item) => item.menu_id === slot.menu_id)?.pos_price_thb ?? 0)), 0);
                  const offerPrice = promo.pricing_mode === 'SELECTIVE_SLOTS'
                    ? savedSlots.reduce((sum, slot) => sum + (slot.is_charged
                      ? Number(menu.find((item) => item.menu_id === slot.menu_id)?.pos_price_thb ?? 0)
                      : 0), 0)
                    : Number(promo.fixed_bundle_price ?? promoDraft.form.fixed_bundle_price);
                  const gp = totalCost && offerPrice ? ((offerPrice - totalCost) / offerPrice) * 100 : 0;
                  const isSelected = selectedPromoCode === promo.promo_code;
                  return (
                    <article key={promo.promo_code} className={`rounded-xl border-2 p-4 transition ${isSelected ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border-soft)] bg-[var(--bg-surface)]'}`}>
                      <button type="button" onClick={() => selectPromo(promo)} className="w-full text-left">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-[var(--cut-border)] bg-[var(--cut-soft)] px-2.5 py-0.5 font-mono text-xs font-bold">{promo.promo_code}</span>
                          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-xs font-semibold">{promo.pricing_mode === 'SELECTIVE_SLOTS' ? 'คิดราคาเฉพาะชิ้นที่เลือก' : 'ตั้งราคาเหมาชุดใหม่'}</span>
                          <span className="text-xs text-[var(--text-secondary)]">{promo.branch_scope}</span>
                        </div>
                        <h3 className="mt-2 font-bold">{promo.promo_name}</h3>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {savedSlots.map((slot, index) => <span key={`${promo.promo_code}-${index}`} className={`rounded-md px-2 py-1 text-[11px] ${!slot.is_charged && promo.pricing_mode === 'SELECTIVE_SLOTS' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>ชิ้น {index + 1}: {slot.scope_type === 'CATEGORY' ? slot.category_name : menu.find((item) => item.menu_id === slot.menu_id)?.menu_name ?? 'สินค้า'}{!slot.is_charged && promo.pricing_mode === 'SELECTIVE_SLOTS' ? ' · ฟรี' : ''}</span>)}
                        </div>
                        <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
                          <div><strong className="text-lg text-[var(--accent-hover)]">{formatBaht(offerPrice)}</strong><span className="ml-2 text-xs text-[var(--text-muted)] line-through">ปกติ {formatBaht(normalPrice)}</span></div>
                          {role !== 'CASHIER' && <span className="rounded-md bg-[var(--bg-subtle)] px-2 py-1 text-xs font-bold">GP {gp.toFixed(1)}%</span>}
                        </div>
                      </button>
                      <div className="mt-3 flex items-center justify-between border-t border-[var(--border-soft)] pt-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${promo.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'}`}>{promo.is_active ? 'เปิดใช้งาน' : 'ปิดชั่วคราว'}</span>
                        {canEdit && <button type="button" disabled={saving || (role === 'MANAGER' && promo.branch_scope !== userBranch)} onClick={() => void togglePromo(promo)} className="rounded-lg border border-[var(--border-soft)] px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40">{promo.is_active ? 'ปิดชั่วคราว' : 'เปิดใช้งาน'}</button>}
                      </div>
                    </article>
                  );
                }) : <p className="py-8 text-center text-sm text-[var(--text-secondary)]">ไม่พบโปรโมชันในสาขานี้</p>}
              </section>

              {(selectedPromo || isCreating) && (
                <section className="dw-card dw-stacked space-y-5 p-5 sm:p-6 lg:col-span-6">
                  <div className="flex items-start justify-between gap-3">
                    <div><span className="rounded-full border border-[var(--cut-border)] bg-[var(--cut-soft)] px-2.5 py-1 text-xs font-bold">{isCreating ? 'รหัส PRM สร้างอัตโนมัติ' : `แก้ไข · ${selectedPromo?.promo_code}`}</span><h2 className="mt-2 text-lg font-bold">{isCreating ? 'สร้างชุดโปรโมชันใหม่' : selectedPromo?.promo_name}</h2></div>
                    <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={promoForm.is_active} disabled={!canEditSelectedPromo || saving} onChange={(event) => setPromoForm((current) => ({ ...current, is_active: event.target.checked }))} />เปิดใช้งาน</label>
                  </div>
                  {!canEditSelectedPromo && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">โปรโมชันนี้เป็นของทุกสาขาหรือสาขาอื่น ผู้จัดการสามารถแก้ไขได้เฉพาะ {userBranch}</p>}
                  <form onSubmit={savePromo} className={`space-y-4 ${!canEditSelectedPromo ? 'pointer-events-none opacity-60' : ''}`}>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="text-xs font-bold sm:col-span-2">ชื่อโปรโมชัน<input required className={inputClass} value={promoForm.promo_name} disabled={!canEditSelectedPromo} onChange={(event) => setPromoForm((current) => ({ ...current, promo_name: event.target.value }))} /></label>
                      <label className="text-xs font-bold">รหัสโปรโมชัน<input readOnly className={`${inputClass} cursor-not-allowed font-mono`} value={selectedPromo?.promo_code ?? 'PRM-สร้างอัตโนมัติ'} /></label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-bold">สาขาที่ร่วมรายการ<select className={inputClass} value={promoForm.branch_scope} disabled={!canEditSelectedPromo || role === 'MANAGER'} onChange={(event) => setPromoForm((current) => ({ ...current, branch_scope: event.target.value }))}><option value="ALL">ทุกสาขา</option>{branches.map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code} · {branch.branch_name}</option>)}</select></label>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-soft)] p-3 text-xs font-semibold"><input type="checkbox" checked={promoForm.show_on_customer_display} disabled={!canEditSelectedPromo} onChange={(event) => setPromoForm((current) => ({ ...current, show_on_customer_display: event.target.checked }))} />แสดงโปรโมชันบนจอฝั่งลูกค้า</label>
                    </div>

                    <div className="rounded-xl border border-[var(--border-soft)] p-3.5">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div><h3 className="text-sm font-bold">1. กำหนดสินค้าในชุดทีละชิ้น</h3><p className="mt-1 text-[11px] text-[var(--text-secondary)]">เลือกสินค้าราย SKU หรือให้ลูกค้าเลือกจากหมวดหมู่</p></div>
                        <button type="button" disabled={!canEditSelectedPromo} onClick={() => setSlots((current) => [...current, { slot_index: current.length, scope_type: 'CATEGORY', menu_id: '', category_name: categories[0] ?? '', is_charged: false, required_qty: 1 }])} className="rounded-lg border border-[var(--border-soft)] px-3 py-2 text-xs font-bold disabled:opacity-40"><Plus className="mr-1 inline h-4 w-4" />เพิ่มชิ้นที่ {slots.length + 1}</button>
                      </div>
                      <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
                        {slots.map((slot, index) => {
                          const metric = slotMetrics(slot);
                          return <div key={`${index}-${slot.scope_type}`} className="rounded-lg bg-[var(--bg-subtle)] p-3">
                            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold">ชิ้นที่ {index + 1} <span className="ml-2 font-normal text-[var(--text-secondary)]">ปกติ {formatBaht(metric.price)} · BOM {metric.cost === null ? '—' : formatBaht(metric.cost)}</span></span>
                              <div className="flex items-center gap-2">
                                {promoForm.pricing_mode === 'SELECTIVE_SLOTS' && <label className="flex items-center gap-1 text-[11px] font-semibold"><input type="checkbox" checked={slot.is_charged} disabled={!canEditSelectedPromo} onChange={(event) => updateSlot(index, { is_charged: event.target.checked })} />{slot.is_charged ? 'คิดราคา' : 'แถมฟรี'}</label>}
                                {slots.length > 1 && <button type="button" disabled={!canEditSelectedPromo} aria-label={`ลบชิ้นที่ ${index + 1}`} onClick={() => setSlots((current) => current.filter((_, position) => position !== index).map((item, position) => ({ ...item, slot_index: position })))} className="rounded p-1 text-red-700 disabled:opacity-40"><Trash2 className="h-4 w-4" /></button>}
                              </div>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-12">
                              <select aria-label={`ขอบเขตชิ้นที่ ${index + 1}`} className={`${inputClass} sm:col-span-4`} value={slot.scope_type} disabled={!canEditSelectedPromo} onChange={(event) => changeSlotScope(index, event.target.value as PromoSlot['scope_type'])}>
                                <option value="CATEGORY">เลือกตามหมวดหมู่</option><option value="PRODUCT">เลือกรายการสินค้า</option>
                              </select>
                              {slot.scope_type === 'CATEGORY'
                                ? <select aria-label={`หมวดหมู่ชิ้นที่ ${index + 1}`} className={`${inputClass} sm:col-span-8`} value={slot.category_name} disabled={!canEditSelectedPromo} onChange={(event) => updateSlot(index, { category_name: event.target.value })}>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select>
                                : <select aria-label={`สินค้า SKU ชิ้นที่ ${index + 1}`} className={`${inputClass} sm:col-span-8`} value={slot.menu_id} disabled={!canEditSelectedPromo} onChange={(event) => updateSlot(index, { menu_id: event.target.value })}>{menu.filter((item) => item.is_active !== false).map((item) => <option key={item.menu_id} value={item.menu_id}>{item.menu_id} · {item.menu_name}</option>)}</select>}
                            </div>
                          </div>;
                        })}
                      </div>
                    </div>

                    <fieldset className="space-y-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-3.5" disabled={!canEditSelectedPromo}>
                      <legend className="px-1 text-sm font-bold">2. วิธีคิดราคาโปรโมชัน</legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {([
                          ['FIXED_BUNDLE', 'ตั้งราคาเหมาชุดใหม่', 'กำหนดราคาขายรวมชุดใหม่'],
                          ['SELECTIVE_SLOTS', 'คิดราคาเฉพาะชิ้นที่เลือก', 'เลือกรายชิ้นที่คิดราคาและแถมฟรี'],
                        ] as const).map(([mode, label, description]) => <button key={mode} type="button" onClick={() => setPromoForm((current) => ({ ...current, pricing_mode: mode }))} className={`rounded-lg border-2 p-3 text-left ${promoForm.pricing_mode === mode ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border-soft)] bg-[var(--bg-surface)]'}`}>
                          <strong className="block text-xs">{label}</strong><span className="mt-1 block text-[11px] text-[var(--text-secondary)]">{description}</span>
                        </button>)}
                      </div>
                      {promoForm.pricing_mode === 'FIXED_BUNDLE' && <label className="block max-w-xs text-xs font-bold">ราคาเหมาชุดใหม่สุทธิ<input type="number" min={1} step="0.01" className={inputClass} value={promoForm.fixed_bundle_price} onChange={(event) => setPromoForm((current) => ({ ...current, fixed_bundle_price: Number(event.target.value) }))} /></label>}
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-[var(--bg-surface)] p-3 text-xs">
                        <div><span className="text-[var(--text-secondary)]">ราคาขายชุด</span><strong className="mt-1 block">{formatBaht(financials.finalPrice)}</strong><span className="text-[10px] text-[var(--text-muted)]">ปกติ {formatBaht(financials.normalPrice)}</span></div>
                        <div><span className="text-[var(--text-secondary)]">ต้นทุน BOM</span><strong className="mt-1 block">{financials.bomCost === null ? '—' : formatBaht(financials.bomCost)}</strong><span className="text-[10px] text-[var(--text-muted)]">รวมชิ้นแถมฟรี</span></div>
                        <div><span className="text-[var(--text-secondary)]">GP</span><strong className={`mt-1 block ${financials.gp !== null && financials.gp < GP_THRESHOLD ? 'text-amber-700' : 'text-emerald-700'}`}>{financials.gp === null ? '—' : `${financials.gp.toFixed(2)}%`}</strong><span className="text-[10px] text-[var(--text-muted)]">{financials.gp !== null && financials.gp >= GP_THRESHOLD ? 'ผ่านเกณฑ์' : 'เป้าหมาย ≥ 49.47%'}</span></div>
                      </div>
                    </fieldset>
                    <button type="submit" disabled={!canEditSelectedPromo || saving} className="dw-primary flex h-12 w-full items-center justify-center gap-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'กำลังบันทึก...' : 'บันทึกโปรโมชัน'}</button>
                  </form>
                </section>
              )}
            </div>
          ) : (
            <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
              <section className="dw-card space-y-4 p-5 lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="text-lg font-bold">ลำดับสไลด์หน้าจอลูกค้า</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">จัดลำดับและเปิด/ปิดการแสดงผลสไลด์</p></div>
                  <label className="text-xs font-semibold">เลื่อนทุก<select className="ml-2 h-9 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2" value={slideDuration} disabled={!canEdit} onChange={(event) => setSlideDuration(Number(event.target.value))}><option value={3.5}>3.5 วิ</option><option value={4.5}>4.5 วิ</option><option value={6}>6.0 วิ</option></select></label>
                </div>
                {branchScope !== loadedSlidesBranch ? <p className="text-sm text-[var(--text-secondary)]">กำลังโหลดสไลด์...</p> : visibleSlides.length ? visibleSlides.map((slide) => {
                  const index = slides.findIndex((item) => item.slide_code === slide.slide_code);
                  return <article key={slide.slide_code} className={`flex items-center gap-3 rounded-xl border-2 p-3 ${selectedSlideCode === slide.slide_code ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border-soft)]'}`}>
                    <button type="button" onClick={() => setSelectedSlideCode(slide.slide_code)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <Image src={slide.image_url || FALLBACK_IMAGE} alt="" width={56} height={56} unoptimized onError={(event) => { if (!event.currentTarget.dataset.fallback) { event.currentTarget.dataset.fallback = 'true'; event.currentTarget.src = FALLBACK_IMAGE; } else event.currentTarget.style.visibility = 'hidden'; }} className="h-14 w-14 rounded-lg object-cover" />
                      <span className="min-w-0"><span className="block truncate text-xs font-bold">{slide.title}</span><span className="mt-1 block truncate text-[11px] text-[var(--text-secondary)]">{slide.price_tag}</span><span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${slide.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-700'}`}>{slide.is_active ? 'เผยแพร่' : 'ปิดชั่วคราว'}</span></span>
                    </button>
                    {role !== 'CASHIER' && <div className="flex flex-col gap-1">
                      <button type="button" aria-label="เลื่อนขึ้น" disabled={!canEdit || index === 0} onClick={() => reorderSlide(index, -1)} className="rounded border border-[var(--border-soft)] p-1 disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                      <button type="button" aria-label="เลื่อนลง" disabled={!canEdit || index === slides.length - 1} onClick={() => reorderSlide(index, 1)} className="rounded border border-[var(--border-soft)] p-1 disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                    </div>}
                    {canEdit && <button type="button" aria-label={slide.is_active ? 'ปิดสไลด์' : 'เปิดสไลด์'} onClick={() => updateSlide(slide.slide_code, { is_active: !slide.is_active })} className="rounded-lg border border-[var(--border-soft)] px-2 py-1 text-[10px] font-bold">{slide.is_active ? 'ปิด' : 'เปิด'}</button>}
                    {isOwner && <button type="button" aria-label="ลบสไลด์" onClick={() => {
                      const remainingSlides = slides.filter((item) => item.slide_code !== slide.slide_code);
                      setSlides(remainingSlides.map((item, position) => ({ ...item, slide_order: position })));
                      if (selectedSlideCode === slide.slide_code) setSelectedSlideCode(remainingSlides[0]?.slide_code ?? '');
                    }} className="rounded p-1 text-red-700"><Trash2 className="h-4 w-4" /></button>}
                  </article>;
                }) : <p className="py-6 text-center text-sm text-[var(--text-secondary)]">ยังไม่มีสไลด์ที่เปิดใช้งาน</p>}

                <div className="border-t border-[var(--border-soft)] pt-4">
                  <h3 className="font-bold">เมนูแนะนำสำหรับหน้าพรีวิว</h3>
                  <div className="mt-3 max-h-56 space-y-2 overflow-auto">
                    {menu.filter((item) => item.is_active !== false).map((item) => <label key={item.menu_id} className="flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--bg-subtle)] p-2.5 text-xs">
                      <input type="checkbox" checked={recommendedMenuIds.includes(item.menu_id)} disabled={!canEdit} onChange={(event) => setRecommendedMenuIds((current) => event.target.checked ? [...new Set([...current, item.menu_id])] : current.filter((id) => id !== item.menu_id))} />
                      <span className="min-w-0 flex-1 truncate font-semibold">{item.menu_name}</span><span className="text-[var(--text-secondary)]">{formatBaht(Number(item.pos_price_thb))}</span>
                    </label>)}
                  </div>
                </div>
              </section>

              <section className="dw-card dw-stacked space-y-4 p-5 sm:p-6 lg:col-span-7">
                <div className="flex items-center justify-between gap-2"><div><span className="rounded-full border border-[var(--cut-border)] bg-[var(--cut-soft)] px-2.5 py-1 text-xs font-bold">Live Preview</span><h2 className="mt-2 text-lg font-bold">ตัวอย่างหน้าจอฝั่งลูกค้า</h2></div><span className="text-xs text-[var(--text-secondary)]">ภาพเต็มพื้นที่</span></div>
                {currentSlide ? <>
                  <div className="relative flex h-64 flex-col justify-between overflow-hidden rounded-2xl bg-neutral-900 text-white sm:h-72">
                    <Image key={currentSlide.image_url} src={currentSlide.image_url || FALLBACK_IMAGE} alt="" fill sizes="(max-width: 640px) 100vw, 66vw" unoptimized onError={(event) => { if (!event.currentTarget.dataset.fallback) { event.currentTarget.dataset.fallback = 'true'; event.currentTarget.src = FALLBACK_IMAGE; } else event.currentTarget.style.visibility = 'hidden'; }} className="absolute inset-0 h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-black/45" />
                    <div className="relative z-10 flex justify-between gap-2 p-4"><span className="rounded-full border border-white/25 bg-black/45 px-3 py-1 text-xs font-bold">{currentSlide.badge}</span><span className="rounded-full bg-black/55 px-3 py-1 text-xs font-bold">{currentSlide.price_tag}</span></div>
                    <div className="relative z-10 space-y-1 p-4"><h3 className="text-lg font-bold">{currentSlide.title}</h3><p className="text-xs text-white/90">{currentSlide.subtitle}</p></div>
                  </div>
                  <div className={!canEdit ? 'pointer-events-none opacity-60' : ''}>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-bold">Badge<input className={inputClass} value={currentSlide.badge} onChange={(event) => updateSlide(currentSlide.slide_code, { badge: event.target.value })} /></label>
                      <label className="text-xs font-bold">Price Tag<input className={inputClass} value={currentSlide.price_tag} onChange={(event) => updateSlide(currentSlide.slide_code, { price_tag: event.target.value })} /></label>
                    </div>
                    <label className="mt-3 block text-xs font-bold">หัวข้อโปรโมชัน / เมนูแนะนำ<input className={inputClass} value={currentSlide.title} onChange={(event) => updateSlide(currentSlide.slide_code, { title: event.target.value })} /></label>
                    <label className="mt-3 block text-xs font-bold">คำอธิบายย่อย<textarea rows={2} className={`${inputClass} h-auto py-3`} value={currentSlide.subtitle} onChange={(event) => updateSlide(currentSlide.slide_code, { subtitle: event.target.value })} /></label>
                    <label className="mt-3 block text-xs font-bold">Image URL<input type="url" placeholder="https://..." className={`${inputClass} font-mono`} value={currentSlide.image_url} onChange={(event) => updateSlide(currentSlide.slide_code, { image_url: event.target.value })} /></label>
                    <div className="mt-2 flex flex-wrap gap-2">{SAMPLE_IMAGES.map((sample) => <button key={sample.label} type="button" onClick={() => updateSlide(currentSlide.slide_code, { image_url: sample.url })} className="rounded-lg border border-[var(--border-soft)] px-2.5 py-1.5 text-[11px] font-semibold">{sample.label}</button>)}</div>
                  </div>
                </> : <div className="rounded-xl bg-[var(--bg-subtle)] p-8 text-center text-sm text-[var(--text-secondary)]"><ImagePlus className="mx-auto mb-2 h-6 w-6" />เลือกหรือเพิ่มสไลด์เพื่อแก้ไขรายละเอียด</div>}
                {canEdit && <button type="button" disabled={saving} onClick={() => void saveSlides()} className="dw-primary flex h-12 w-full items-center justify-center gap-2 text-sm font-bold disabled:opacity-50"><Check className="h-4 w-4" />{saving ? 'กำลังบันทึก...' : 'บันทึกและอัปเดตจอฝั่งลูกค้า'}</button>}
              </section>
            </div>
          )}
        </>
      )}
    </main>
  );
}
