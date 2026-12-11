"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Carrot,
  ClipboardList,
  Download,
  Package,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { apiRequest, getSession } from "@/lib/api";

type Season = "YEAR_ROUND" | "SUMMER" | "RAINY" | "WINTER";
type Ingredient = {
  ingredient_id: string | number;
  item_name: string;
  item_scope: "INGREDIENT" | "PACKAGING";
  purchase_unit: string;
  recipe_unit: string;
  purchase_cost_thb?: number | string;
  pack_to_recipe_qty?: number | string;
  yield_percent?: number | string;
  image_url?: string | null;
  category: string;
  supplier: string;
  seasons: Season[];
  auto_deduct_on_sale: boolean;
};
type InventoryRow = {
  inventory_id: number;
  branch_code: string;
  ingredient_id: string | number;
  item_name: string;
  item_scope: string;
  recipe_unit: string;
  on_hand_recipe_qty: number | string;
  reorder_point_qty: number | string;
  storage_location: string;
};
type MenuBomItem = {
  ingredient_id: string | number;
  item_name: string;
  qty_per_unit: number | string;
  recipe_unit: string;
};
type Menu = {
  menu_id: string | number;
  menu_name: string;
  bom_items?: MenuBomItem[];
};
type IngredientForm = {
  ingredient_id: string;
  item_name: string;
  category: string;
  supplier: string;
  seasons: Season[];
  image_url: string;
  purchase_unit: string;
  purchase_cost_thb: string;
  pack_to_recipe_qty: string;
  recipe_unit: string;
  yield_percent: string;
  auto_deduct_on_sale: boolean;
  reorder_point_qty: string;
  storage_location: string;
};
type StockForm = {
  item: Ingredient;
  movement_type: "PURCHASE_IN" | "SALE_DEDUCT" | "WASTE_ADJ";
  qty: string;
  note: string;
  reorder_point_qty: string;
  storage_location: string;
};

const categories = [
  "โปรตีนและเนื้อสัตว์",
  "ผักและผลไม้สด",
  "ซอส เบส และเครื่องปรุง",
  "ผลิตภัณฑ์นมและโยเกิร์ต",
  "ชุดวัตถุดิบปิ่นโต",
];
const suppliers = [
  "แม็คโคร (Makro)",
  "เกษตรกรท้องถิ่น / ตลาดสด",
  "โครงการหลวง",
  "ผลิตเองในครัว (In-house)",
];
const seasonOptions: { value: Season; label: string; icon: string }[] = [
  { value: "YEAR_ROUND", label: "ทั้งปี", icon: "🌿" },
  { value: "SUMMER", label: "ร้อน", icon: "☀️" },
  { value: "RAINY", label: "ฝน", icon: "🌧️" },
  { value: "WINTER", label: "หนาว", icon: "❄️" },
];

function subscribeToSession(callback: () => void) {
  window.addEventListener("dailywell-session-change", callback);
  return () => window.removeEventListener("dailywell-session-change", callback);
}

function validImageUrl(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function unitCost(item: Ingredient) {
  const purchaseCost = Number(item.purchase_cost_thb ?? 0);
  const packQty = Number(item.pack_to_recipe_qty ?? 0);
  const yieldPercent = Number(item.yield_percent ?? 0);
  const usableQty = packQty * (yieldPercent / 100);
  return usableQty > 0 ? purchaseCost / usableQty : 0;
}

function money(value: number, digits = 2) {
  return `฿${value.toLocaleString("th-TH", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

function quantity(value: number | string | null | undefined) {
  return Number(value ?? 0).toLocaleString("th-TH", { maximumFractionDigits: 3 });
}

function itemCode(id: string | number) {
  return `ING-${String(id).padStart(3, "0")}`;
}

function getStockState(row?: InventoryRow) {
  const onHand = Number(row?.on_hand_recipe_qty ?? 0);
  const reorderPoint = Number(row?.reorder_point_qty ?? 0);
  if (onHand <= 0) return "OUT";
  if (onHand <= reorderPoint) return "LOW";
  return "NORMAL";
}

function IngredientImage({ item }: { item: Ingredient }) {
  const [failedUrl, setFailedUrl] = useState("");
  const imageUrl = item.image_url?.trim() ?? "";
  const Icon = item.item_scope === "PACKAGING" ? Package : Carrot;
  return (
    <span className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)]">
      {imageUrl && failedUrl !== imageUrl && validImageUrl(imageUrl) ? (
        <Image
          src={imageUrl}
          alt=""
          fill
          sizes="44px"
          unoptimized
          className="object-cover"
          onError={() => setFailedUrl(imageUrl)}
        />
      ) : (
        <Icon className="h-5 w-5 text-[var(--text-secondary)]" />
      )}
    </span>
  );
}

function initialIngredientForm(item?: Ingredient, stock?: InventoryRow): IngredientForm {
  return {
    ingredient_id: item ? String(item.ingredient_id) : "",
    item_name: item?.item_name ?? "",
    category: item?.category ?? "ผักและผลไม้สด",
    supplier: item?.supplier ?? "แม็คโคร (Makro)",
    seasons: item?.seasons?.length ? item.seasons : ["YEAR_ROUND"],
    image_url: item?.image_url ?? "",
    purchase_unit: item?.purchase_unit ?? "kg",
    purchase_cost_thb: String(item?.purchase_cost_thb ?? 100),
    pack_to_recipe_qty: String(item?.pack_to_recipe_qty ?? 1000),
    recipe_unit: item?.recipe_unit ?? "g",
    yield_percent: String(item?.yield_percent ?? 100),
    auto_deduct_on_sale: item?.auto_deduct_on_sale ?? true,
    reorder_point_qty: String(stock?.reorder_point_qty ?? 0),
    storage_location: stock?.storage_location ?? "",
  };
}

export function IngredientManagement() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const [catalog, setCatalog] = useState<{
    shopCode: string;
    userCode: string;
    items: Ingredient[];
  } | null>(null);
  const [inventory, setInventory] = useState<{
    shopCode: string;
    userCode: string;
    branchCode: string;
    rows: InventoryRow[];
  } | null>(null);
  const [inventoryErrorState, setInventoryErrorState] = useState<{
    shopCode: string;
    userCode: string;
    branchCode: string;
    message: string;
  } | null>(null);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [menuError, setMenuError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [seasonFilter, setSeasonFilter] = useState("ALL");
  const [supplierFilter, setSupplierFilter] = useState("ALL");
  const [stockFilter, setStockFilter] = useState("ALL");
  const [catalogReload, setCatalogReload] = useState(0);
  const [inventoryReload, setInventoryReload] = useState(0);
  const [form, setForm] = useState<IngredientForm | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [stockForm, setStockForm] = useState<StockForm | null>(null);
  const [savingStock, setSavingStock] = useState(false);
  const [stockFormError, setStockFormError] = useState("");
  const [usageItem, setUsageItem] = useState<Ingredient | null>(null);
  const [busyIngredientId, setBusyIngredientId] = useState<string | null>(null);

  const role = session?.user.role;
  const canEdit = role === "OWNER" || role === "SUPER_ADMIN";
  const canViewCost = ["OWNER", "MANAGER", "SUPER_ADMIN"].includes(role ?? "");
  const canManageStock = ["OWNER", "MANAGER", "KITCHEN_PREP", "SUPER_ADMIN"].includes(role ?? "");
  const canEditStockSettings = ["OWNER", "MANAGER", "SUPER_ADMIN"].includes(role ?? "");
  const branchCode = session?.user.branchCode ?? "";
  const branchReady = Boolean(branchCode && branchCode !== "ALL");

  useEffect(() => {
    const current = getSession();
    if (!current) {
      router.replace("/login");
      return;
    }
    if (!["OWNER", "MANAGER", "KITCHEN_PREP", "SUPER_ADMIN"].includes(current.user.role)) {
      router.replace("/backoffice");
      return;
    }
    let active = true;
    apiRequest<Ingredient[]>("/ingredients")
      .then((items) => {
        if (!active) return;
        setCatalog({
          shopCode: current.user.shopCode,
          userCode: current.user.userCode,
          items: Array.isArray(items) ? items : [],
        });
        setCatalogError("");
      })
      .catch((error: unknown) => {
        if (active) setCatalogError(error instanceof Error ? error.message : "โหลดรายการวัตถุดิบไม่สำเร็จ");
      });
    return () => { active = false; };
  }, [router, session?.user.role, session?.user.shopCode, session?.user.userCode, catalogReload]);

  useEffect(() => {
    const current = getSession();
    if (!current || !branchReady) return;
    let active = true;
    apiRequest<InventoryRow[]>(`/inventory?branch_code=${encodeURIComponent(branchCode)}`)
      .then((rows) => {
        if (!active) return;
        setInventory({
          shopCode: current.user.shopCode,
          userCode: current.user.userCode,
          branchCode,
          rows: Array.isArray(rows) ? rows : [],
        });
        setInventoryErrorState(null);
      })
      .catch((error: unknown) => {
        if (active) setInventoryErrorState({
          shopCode: current.user.shopCode,
          userCode: current.user.userCode,
          branchCode,
          message: error instanceof Error ? error.message : "โหลดสต็อกวัตถุดิบไม่สำเร็จ",
        });
      });
    return () => { active = false; };
  }, [branchCode, branchReady, inventoryReload, session?.user.shopCode, session?.user.userCode]);

  useEffect(() => {
    if (!session?.user.shopCode || !session.user.userCode) return;
    let active = true;
    apiRequest<Menu[]>("/menu-items")
      .then((result) => { if (active) setMenus(Array.isArray(result) ? result : []); })
      .catch((error: unknown) => {
        if (active) setMenuError(error instanceof Error ? error.message : "โหลดข้อมูลสูตรอาหารไม่สำเร็จ");
      });
    return () => { active = false; };
  }, [session?.user.shopCode, session?.user.userCode]);

  const currentCatalog = catalog && session &&
    catalog.shopCode === session.user.shopCode &&
    catalog.userCode === session.user.userCode
    ? catalog
    : null;
  const items = (currentCatalog?.items ?? []).filter((item) => item.item_scope === "INGREDIENT");
  const currentInventory = inventory && session &&
    inventory.shopCode === session.user.shopCode &&
    inventory.userCode === session.user.userCode &&
    inventory.branchCode === branchCode
    ? inventory
    : null;
  const currentInventoryError = inventoryErrorState &&
    inventoryErrorState.shopCode === session?.user.shopCode &&
    inventoryErrorState.userCode === session?.user.userCode &&
    inventoryErrorState.branchCode === branchCode
    ? inventoryErrorState.message
    : "";
  const inventoryLoading = branchReady && !currentInventory && !currentInventoryError;
  const stockById = useMemo(
    () => new Map((currentInventory?.rows ?? []).map((row) => [String(row.ingredient_id), row])),
    [currentInventory],
  );
  const getInventoryRow = (item: Ingredient) => stockById.get(String(item.ingredient_id));

  const filteredItems = items.filter((item) => {
    const query = search.trim().toLocaleLowerCase();
    if (query && !`${item.item_name} ${itemCode(item.ingredient_id)} ${item.supplier}`.toLocaleLowerCase().includes(query)) return false;
    if (categoryFilter !== "ALL" && item.category !== categoryFilter) return false;
    if (seasonFilter !== "ALL" && !item.seasons.includes(seasonFilter as Season)) return false;
    if (supplierFilter !== "ALL" && item.supplier !== supplierFilter) return false;
    if (stockFilter !== "ALL" && currentInventory && getStockState(getInventoryRow(item)) !== stockFilter) return false;
    return true;
  });

  const lowStockCount = items.filter((item) => getStockState(getInventoryRow(item)) === "LOW").length;
  const outStockCount = items.filter((item) => getStockState(getInventoryRow(item)) === "OUT").length;
  const stockValue = items.reduce((total, item) => {
    return total + Number(getInventoryRow(item)?.on_hand_recipe_qty ?? 0) * unitCost(item);
  }, 0);
  const availableCount = items.filter((item) => Number(getInventoryRow(item)?.on_hand_recipe_qty ?? 0) > 0).length;
  const currentStock = stockForm ? getInventoryRow(stockForm.item) : undefined;
  const currentFormStock = form
    ? stockById.get(form.ingredient_id)
    : undefined;
  const usableQty = form
    ? Number(form.pack_to_recipe_qty || 0) * Number(form.yield_percent || 0) / 100
    : 0;
  const calculatedUnitCost = form && usableQty > 0
    ? Number(form.purchase_cost_thb || 0) / usableQty
    : 0;
  const recipeUsages = usageItem
    ? menus.flatMap((menu) => (menu.bom_items ?? [])
      .filter((line) => String(line.ingredient_id) === String(usageItem.ingredient_id))
      .map((line) => ({ menu, line })))
    : [];

  function openForm(item?: Ingredient) {
    setFormError("");
    setNotice("");
    setEditing(Boolean(item));
    setForm(initialIngredientForm(item, item ? getInventoryRow(item) : undefined));
  }

  async function saveIngredient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = getSession();
    if (!form || !currentCatalog || !current || !canEdit ||
      current.user.shopCode !== currentCatalog.shopCode ||
      current.user.userCode !== currentCatalog.userCode) {
      setFormError("บัญชีหรือร้านเปลี่ยนแล้ว กรุณาโหลดข้อมูลใหม่");
      return;
    }
    if (form.image_url.trim() && !validImageUrl(form.image_url.trim())) {
      setFormError("URL รูปต้องเป็น HTTP หรือ HTTPS");
      return;
    }
    if (!form.seasons.length) {
      setFormError("เลือกฤดูกาลอย่างน้อย 1 รายการ");
      return;
    }
    const details = {
      item_name: form.item_name.trim(),
      category: form.category,
      supplier: form.supplier,
      seasons: form.seasons,
      image_url: form.image_url.trim() || null,
      purchase_unit: form.purchase_unit.trim(),
      purchase_cost_thb: Number(form.purchase_cost_thb),
      pack_to_recipe_qty: Number(form.pack_to_recipe_qty),
      recipe_unit: form.recipe_unit.trim(),
      yield_percent: Number(form.yield_percent),
      auto_deduct_on_sale: form.auto_deduct_on_sale,
    };
    if (!Number.isFinite(details.purchase_cost_thb) ||
      !Number.isFinite(details.pack_to_recipe_qty) ||
      !Number.isFinite(details.yield_percent) ||
      details.pack_to_recipe_qty <= 0 ||
      details.yield_percent <= 0 ||
      details.yield_percent > 100) {
      setFormError("ตรวจสอบราคา ปริมาณต่อแพ็ก และ Yield ให้ถูกต้อง");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      const saved = await apiRequest<Ingredient>(
        editing && form.ingredient_id
          ? `/ingredients/${encodeURIComponent(form.ingredient_id)}`
          : "/ingredients",
        {
          method: editing && form.ingredient_id ? "PATCH" : "POST",
          body: JSON.stringify(editing && form.ingredient_id
            ? details
            : { ...details, item_scope: "INGREDIENT" }),
        },
      );
      const latest = getSession();
      if (!latest || latest.user.shopCode !== current.user.shopCode || latest.user.userCode !== current.user.userCode) return;
      const savedId = String(saved.ingredient_id);
      setCatalog((previous) => previous &&
        previous.shopCode === current.user.shopCode &&
        previous.userCode === current.user.userCode
        ? {
            ...previous,
            items: [
              ...previous.items.filter((item) => String(item.ingredient_id) !== savedId),
              saved,
            ].sort((first, second) => first.item_name.localeCompare(second.item_name)),
          }
        : previous);
      setForm((previous) => previous ? { ...previous, ingredient_id: savedId } : previous);
      setEditing(true);

      if (branchReady) {
        try {
          await apiRequest("/inventory/settings", {
            method: "PATCH",
            body: JSON.stringify({
              branch_code: branchCode,
              ingredient_id: savedId,
              reorder_point_qty: Number(form.reorder_point_qty || 0),
              storage_location: form.storage_location.trim(),
            }),
          });
          setInventoryReload((value) => value + 1);
        } catch (error) {
          setFormError(`บันทึกข้อมูลวัตถุดิบแล้ว แต่บันทึกการตั้งค่าคลังไม่สำเร็จ: ${error instanceof Error ? error.message : "เกิดข้อผิดพลาด"}`);
          return;
        }
      }
      setForm(null);
      setNotice(editing ? "อัปเดตข้อมูลวัตถุดิบแล้ว" : "เพิ่มวัตถุดิบแล้ว");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "บันทึกวัตถุดิบไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAutoDeduct(item: Ingredient) {
    if (!canEdit || busyIngredientId) return;
    const nextValue = !item.auto_deduct_on_sale;
    setBusyIngredientId(String(item.ingredient_id));
    setCatalogError("");
    try {
      const saved = await apiRequest<Ingredient>(
        `/ingredients/${encodeURIComponent(String(item.ingredient_id))}`,
        { method: "PATCH", body: JSON.stringify({ auto_deduct_on_sale: nextValue }) },
      );
      setCatalog((previous) => previous ? {
        ...previous,
        items: previous.items.map((row) => String(row.ingredient_id) === String(saved.ingredient_id) ? saved : row),
      } : previous);
      setNotice(nextValue
        ? `เปิดตัดสต็อกอัตโนมัติสำหรับ "${item.item_name}" แล้ว`
        : `ปิดตัดสต็อกอัตโนมัติสำหรับ "${item.item_name}" แล้ว`);
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : "เปลี่ยนการตั้งค่าตัดสต็อกไม่สำเร็จ");
    } finally {
      setBusyIngredientId(null);
    }
  }

  function openStockMovement(item?: Ingredient) {
    if (!branchReady) {
      setNotice("กรุณาเลือกสาขาจากเมนูหลักก่อนจัดการสต็อก");
      return;
    }
    if (!canManageStock || !items.length) return;
    const selected = item ?? items[0];
    if (!selected) return;
    const stock = getInventoryRow(selected);
    setStockFormError("");
    setStockForm({
      item: selected,
      movement_type: "PURCHASE_IN",
      qty: "",
      note: "",
      reorder_point_qty: String(stock?.reorder_point_qty ?? 0),
      storage_location: stock?.storage_location ?? "",
    });
  }

  async function saveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = getSession();
    if (!stockForm || !current || !branchReady || !canManageStock) {
      setStockFormError("กรุณาเลือกสาขาและตรวจสอบสิทธิ์ก่อนบันทึก");
      return;
    }
    const qty = Number(stockForm.qty);
    const reorderPoint = Number(stockForm.reorder_point_qty);
    if (!Number.isFinite(reorderPoint) || reorderPoint < 0 || stockForm.storage_location.length > 120) {
      setStockFormError("ตรวจสอบจุดสั่งซื้อและตำแหน่งจัดเก็บ");
      return;
    }
    if (stockForm.qty.trim() && (!Number.isFinite(qty) || qty <= 0)) {
      setStockFormError("จำนวนที่ทำรายการต้องมากกว่า 0");
      return;
    }
    if (!stockForm.qty.trim() && !canEditStockSettings) {
      setStockFormError("ไม่มีสิทธิ์แก้ไขจุดสั่งซื้อหรือตำแหน่งจัดเก็บ");
      return;
    }
    const onHand = Number(currentStock?.on_hand_recipe_qty ?? 0);
    if (stockForm.movement_type !== "PURCHASE_IN" && qty > onHand) {
      setStockFormError("จำนวนที่เบิกหรือบันทึกของเสียเกินสต็อกคงเหลือ");
      return;
    }
    setSavingStock(true);
    setStockFormError("");
    let settingsSaved = false;
    try {
      if (canEditStockSettings) {
        await apiRequest("/inventory/settings", {
          method: "PATCH",
          body: JSON.stringify({
            branch_code: branchCode,
            ingredient_id: String(stockForm.item.ingredient_id),
            reorder_point_qty: reorderPoint,
            storage_location: stockForm.storage_location.trim(),
          }),
        });
        settingsSaved = true;
      }
      if (stockForm.qty.trim()) {
        const negative = stockForm.movement_type !== "PURCHASE_IN";
        try {
          await apiRequest("/inventory/movements", {
            method: "POST",
            body: JSON.stringify({
              branch_code: branchCode,
              ingredient_id: String(stockForm.item.ingredient_id),
              qty_delta: negative ? -qty : qty,
              movement_type: stockForm.movement_type,
              note: stockForm.note.trim() || null,
            }),
          });
        } catch (error) {
          if (settingsSaved) {
            throw new Error(`บันทึกการตั้งค่าคลังแล้ว แต่การเคลื่อนไหวสต็อกไม่สำเร็จ: ${error instanceof Error ? error.message : "เกิดข้อผิดพลาด"}`);
          }
          throw error;
        }
      }
      setStockForm(null);
      setNotice(stockForm.qty.trim()
        ? settingsSaved ? "บันทึกการตั้งค่าคลังและความเคลื่อนไหวสต็อกแล้ว" : "บันทึกความเคลื่อนไหวสต็อกแล้ว"
        : "อัปเดตจุดสั่งซื้อและตำแหน่งจัดเก็บแล้ว");
      setInventoryReload((value) => value + 1);
    } catch (error) {
      setStockFormError(error instanceof Error ? error.message : "บันทึกสต็อกไม่สำเร็จ");
    } finally {
      setSavingStock(false);
    }
  }

  function exportCsv() {
    const escapeCell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
    const headers = ["รหัส", "ชื่อวัตถุดิบ", "หมวดหมู่", "ฤดูกาล", "แหล่งซื้อ", "ราคาซื้อ/แพ็ก", "ปริมาณ/แพ็ก", "หน่วยสูตร", "Yield", "ต้นทุนสุทธิ/หน่วย", "คงเหลือ", "จุดสั่งซื้อ", "ตำแหน่งจัดเก็บ"];
    const rows = filteredItems.map((item) => {
      const stock = getInventoryRow(item);
      return [
        itemCode(item.ingredient_id),
        item.item_name,
        item.category,
        item.seasons.map((season) => seasonOptions.find((option) => option.value === season)?.label ?? season).join(" / "),
        item.supplier,
        Number(item.purchase_cost_thb ?? 0),
        Number(item.pack_to_recipe_qty ?? 0),
        item.recipe_unit,
        `${Number(item.yield_percent ?? 0)}%`,
        unitCost(item).toFixed(4),
        Number(stock?.on_hand_recipe_qty ?? 0),
        Number(stock?.reorder_point_qty ?? 0),
        stock?.storage_location ?? "",
      ].map(escapeCell).join(",");
    });
    const blob = new Blob(["\uFEFF", [headers.map(escapeCell).join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "DailyWell_Ingredients_Inventory.csv";
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice("ส่งออกรายการวัตถุดิบเป็น CSV แล้ว");
  }

  const inputClass = "mt-1 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium outline-none focus:border-[var(--accent)]";
  const stockStatusLabel = (state: string) => state === "OUT" ? "หมดสต็อก" : state === "LOW" ? "ใกล้หมด" : "ปกติ";

  return (
    <main className="mx-auto min-h-full max-w-7xl space-y-5 px-4 py-4 sm:px-6 sm:py-6">
      <section className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-4 shadow-[var(--shadow-card)] sm:p-5 lg:flex-row lg:items-center">
        <div className="flex items-center gap-3.5">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)] text-2xl">🥬</div>
          <div>
            <p className="text-xs font-bold text-[var(--accent-hover)]">การจัดการข้อมูล</p>
            <h1 className="text-lg font-extrabold leading-tight sm:text-xl">จัดการวัตถุดิบ ราคาทุนสุทธิ และคลังสินค้า</h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">คำนวณ % Yield จัดการสต็อกรายสาขา และดูวัตถุดิบที่ใช้ในสูตร</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {branchReady && (
            <div className="flex items-center gap-4 px-2 text-center">
              <div><p className="text-[11px] font-bold text-[var(--text-secondary)]">ทั้งหมด</p><p className="text-lg font-extrabold">{items.length}</p></div>
              <span className="h-7 w-px bg-[var(--border-soft)]" />
              <div><p className="text-[11px] font-bold text-[var(--text-secondary)]">พร้อมใช้</p><p className="text-lg font-extrabold text-emerald-700">{availableCount}</p></div>
            </div>
          )}
          {canManageStock && (
            <button type="button" onClick={() => openStockMovement()} disabled={!items.length} className="flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-bold transition hover:bg-[var(--accent-soft)] disabled:opacity-50 sm:text-sm">
              <Package className="h-4 w-4" /> รับเข้า / ปรับสต็อก
            </button>
          )}
          {canEdit && (
            <button type="button" onClick={() => openForm()} disabled={!currentCatalog} className="dw-primary flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold disabled:opacity-50 sm:text-sm">
              <Plus className="h-4 w-4" /> เพิ่มวัตถุดิบ
            </button>
          )}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiCard label="รายการวัตถุดิบทั้งหมด" value={currentCatalog ? String(items.length) : "—"} caption="รายการในแคตตาล็อก" icon="🥬" />
        <KpiCard label="มูลค่าวัตถุดิบคงคลังรวม" value={!canViewCost ? "—" : currentInventory ? money(stockValue) : "—"} caption={branchReady ? "ตามต้นทุนสุทธิต่อหน่วย" : "เลือกสาขาเพื่อดูคลัง"} icon="💰" />
        <KpiCard label="วัตถุดิบใกล้หมด (Low Stock)" value={branchReady && currentInventory ? String(lowStockCount) : "—"} caption="ต่ำกว่าจุดสั่งซื้อ" icon="⚠️" tone="amber" onClick={() => setStockFilter("LOW")} active={stockFilter === "LOW"} disabled={!branchReady || !currentInventory} />
        <KpiCard label="สินค้าหมดสต็อก (Out of Stock)" value={branchReady && currentInventory ? String(outStockCount) : "—"} caption="คลิกเพื่อกรอง" icon="⛔" tone="red" onClick={() => setStockFilter("OUT")} active={stockFilter === "OUT"} disabled={!branchReady || !currentInventory} />
      </section>

      {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm"><span>{notice}</span><button type="button" aria-label="ปิดการแจ้งเตือน" onClick={() => setNotice("")}><X className="h-4 w-4" /></button></div>}
      {catalogError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">{catalogError} <button type="button" className="ml-2 underline" onClick={() => setCatalogReload((value) => value + 1)}>ลองอีกครั้ง</button></p>}
      {currentInventoryError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">โหลดสต็อกไม่สำเร็จ: {currentInventoryError} <button type="button" className="ml-2 underline" onClick={() => setInventoryReload((value) => value + 1)}>ลองอีกครั้ง</button></p>}
      {!branchReady && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">กรุณาเลือกสาขาจากเมนูหลักเพื่อดูยอดคงเหลือและจัดการคลังสินค้า</p>}

      <section className="space-y-3.5 rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <label className="relative w-full max-w-md">
            <span className="sr-only">ค้นหาวัตถุดิบ</span>
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ค้นหารหัส ชื่อวัตถุดิบ หรือแหล่งซื้อ..." className="h-9 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-app)] pl-10 pr-4 text-sm outline-none focus:border-[var(--accent)]" />
          </label>
          <div className="flex flex-wrap gap-2">
            <select aria-label="กรองหมวดหมู่วัตถุดิบ" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-9 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-app)] px-3 text-xs font-bold sm:text-sm">
              <option value="ALL">หมวดหมู่: ทั้งหมด</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
            <select aria-label="กรองฤดูกาล" value={seasonFilter} onChange={(event) => setSeasonFilter(event.target.value)} className="h-9 rounded-xl border border-[var(--border-soft)] bg-[var(--accent-soft)] px-3 text-xs font-bold sm:text-sm">
              <option value="ALL">ฤดูกาล: ทั้งหมด</option>{seasonOptions.map((option) => <option key={option.value} value={option.value}>{option.icon} {option.label}</option>)}
            </select>
            <select aria-label="กรองแหล่งซื้อ" value={supplierFilter} onChange={(event) => setSupplierFilter(event.target.value)} className="h-9 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-app)] px-3 text-xs font-bold sm:text-sm">
              <option value="ALL">แหล่งซื้อ: ทั้งหมด</option>{suppliers.map((supplier) => <option key={supplier} value={supplier}>{supplier}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-soft)] pt-2.5">
          <div className="flex flex-wrap gap-1.5" aria-label="ตัวกรองสถานะสต็อก">
            {[
              ["ALL", "ทั้งหมด"],
              ["NORMAL", "● สต็อกปกติ"],
              ["LOW", "⚠ ใกล้หมด (ต่ำกว่าจุดสั่งซื้อ)"],
              ["OUT", "✕ สินค้าหมดสต็อก"],
            ].map(([value, label]) => (
              <button key={value} type="button" disabled={value !== "ALL" && (!branchReady || !currentInventory)} aria-pressed={stockFilter === value} onClick={() => setStockFilter(value)} className={`rounded-full border px-3 py-1 text-[12px] leading-4 transition disabled:opacity-50 ${stockFilter === value ? "border-[var(--dw-shell-brand-dark)] bg-[var(--dw-shell-brand-dark)] font-extrabold text-white" : "border-[var(--border-soft)] bg-[var(--bg-app)] font-bold hover:bg-[var(--accent-soft)]"}`}>{label}</button>
            ))}
          </div>
          <button type="button" onClick={exportCsv} className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-[var(--accent-hover)] transition hover:bg-[var(--accent-soft)]"><Download className="h-3.5 w-3.5" /> ส่งออกรายการ (CSV)</button>
        </div>
      </section>

      <section className="overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        <div className="max-h-[62vh] overflow-auto">
          <table className="w-full min-w-[1120px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)] shadow-sm">
              <tr>
                <th className="bg-[var(--bg-subtle)] px-4 py-3.5 font-extrabold">รหัส / ชื่อวัตถุดิบ</th>
                <th className="bg-[var(--bg-subtle)] px-3 py-3.5 font-extrabold">หมวดหมู่ &amp; ฤดูกาล</th>
                <th className="bg-[var(--bg-subtle)] px-3 py-3.5 font-extrabold">แหล่งซื้อหลัก</th>
                {canViewCost && <>
                  <th className="bg-[var(--bg-subtle)] px-3 py-3.5 text-right font-extrabold">ราคาซื้อยกแพ็ก</th>
                  <th className="bg-[var(--bg-subtle)] px-3 py-3.5 text-right font-extrabold">ต้นทุนสุทธิ/หน่วยสูตร</th>
                </>}
                <th className="bg-[var(--bg-subtle)] px-3 py-3.5 text-right font-extrabold">คงเหลือในคลัง</th>
                <th className="bg-[var(--bg-subtle)] px-3 py-3.5 text-center font-extrabold">ใช้ในสูตร</th>
                <th className="bg-[var(--bg-subtle)] px-4 py-3.5 text-center font-extrabold">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-soft)]">
              {filteredItems.map((item) => {
                const stock = getInventoryRow(item);
                const state = getStockState(stock);
                const stateClass = state === "OUT" ? "bg-red-100 text-red-800" : state === "LOW" ? "bg-amber-100 text-amber-900" : "bg-emerald-50 text-emerald-800";
                return (
                  <tr
                    key={item.ingredient_id}
                    tabIndex={canEdit ? 0 : undefined}
                    aria-label={canEdit ? `แก้ไขวัตถุดิบ ${item.item_name}` : undefined}
                    title={canEdit ? "คลิกแถวเพื่อแก้ไขวัตถุดิบ" : undefined}
                    onClick={canEdit ? () => openForm(item) : undefined}
                    onKeyDown={(event) => {
                      if (!canEdit || event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openForm(item);
                      }
                    }}
                    className={`group transition hover:bg-[var(--bg-subtle)] ${canEdit ? "cursor-pointer focus-visible:bg-[var(--bg-subtle)]" : ""}`}
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <IngredientImage item={item} />
                        <div className="min-w-0"><p className="font-mono text-[11px] font-bold text-[var(--text-secondary)]">{itemCode(item.ingredient_id)}</p><p className="font-extrabold leading-snug">{item.item_name}</p></div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <p className="text-xs font-semibold">{item.category}</p>
                      <div className="mt-1 flex flex-wrap gap-1">{item.seasons.map((season) => {
                        const option = seasonOptions.find((entry) => entry.value === season);
                        return <span key={season} className="rounded-full border border-[var(--border-soft)] bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-bold">{option?.icon} {option?.label ?? season}</span>;
                      })}</div>
                    </td>
                    <td className="px-3 py-3.5 text-xs text-[var(--text-secondary)]">{item.supplier}</td>
                    {canViewCost && <>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right"><p className="text-xs font-bold">{money(Number(item.purchase_cost_thb ?? 0))}</p><p className="text-[11px] text-[var(--text-secondary)]">ต่อ {quantity(item.pack_to_recipe_qty)} {item.recipe_unit} (Yield {Number(item.yield_percent ?? 0)}%)</p></td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right"><p className="font-mono text-sm font-extrabold text-[var(--accent-hover)]">{money(unitCost(item), 3)}</p><p className="text-[10px] text-[var(--text-secondary)]">ต่อ 1 {item.recipe_unit}</p></td>
                    </>}
                    <td className="whitespace-nowrap px-3 py-3.5 text-right">
                      <div className="flex flex-col items-end gap-1">
                        {branchReady && currentInventory ? <>
                          <p className={`text-sm font-extrabold ${state === "OUT" ? "text-red-600" : state === "LOW" ? "text-amber-700" : ""}`}>{quantity(stock?.on_hand_recipe_qty)} {item.recipe_unit}</p>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${stateClass}`}>{stockStatusLabel(state)}{state === "LOW" ? ` (ขั้นต่ำ ${quantity(stock?.reorder_point_qty)})` : state === "NORMAL" && stock?.storage_location ? ` (${stock.storage_location})` : ""}</span>
                        </> : <p className="text-xs text-[var(--text-secondary)]">{branchReady && inventoryLoading ? "กำลังโหลดสต็อก..." : "—"}</p>}
                        <button type="button" disabled={!canEdit || busyIngredientId === String(item.ingredient_id)} aria-pressed={item.auto_deduct_on_sale} title={item.auto_deduct_on_sale ? "ปิดตัดสต็อกอัตโนมัติ" : "เปิดตัดสต็อกอัตโนมัติ"} onClick={(event) => { event.stopPropagation(); void toggleAutoDeduct(item); }} className={`rounded-full border px-2 py-0.5 text-[10px] font-bold disabled:opacity-50 ${item.auto_deduct_on_sale ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-stone-200 bg-stone-100 text-stone-600"}`}>{item.auto_deduct_on_sale ? "⚡ ตัดสต็อกอัตโนมัติ" : "✋ ตัดสต็อกด้วยมือ"}</button>
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-center">
                      <button type="button" onClick={(event) => { event.stopPropagation(); setUsageItem(item); }} className="inline-flex items-center gap-1 rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-bold transition hover:bg-[var(--accent-soft)]"><ClipboardList className="h-3.5 w-3.5" />{menus.length ? `${(item ? menus.reduce((count, menu) => count + (menu.bom_items ?? []).filter((line) => String(line.ingredient_id) === String(item.ingredient_id)).length, 0) : 0)} สูตร` : "ดูสูตร"}</button>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <div className="inline-flex items-center justify-center gap-1.5">
                        {canManageStock && <button type="button" title="รับเข้า / เบิกใช้สต็อก" onClick={(event) => { event.stopPropagation(); openStockMovement(item); }} className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--border-soft)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-bold transition hover:bg-[var(--accent)]">± สต็อก</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!currentCatalog ? (
            <p className="p-6 text-center text-sm text-[var(--text-secondary)]">{catalogError ? "ไม่สามารถแสดงรายการวัตถุดิบได้" : "กำลังโหลดวัตถุดิบ..."}</p>
          ) : !filteredItems.length ? (
            <p className="p-10 text-center text-sm text-[var(--text-secondary)]"><span className="mb-2 block text-3xl">🥬</span><strong className="text-[var(--text-primary)]">ไม่พบรายการวัตถุดิบที่ตรงกับเงื่อนไข</strong></p>
          ) : null}
          {inventoryLoading && <p className="border-t border-[var(--border-soft)] p-2 text-center text-label text-[var(--text-secondary)]">กำลังโหลดสต็อกสาขา...</p>}
        </div>
      </section>

      {form && currentCatalog && canEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-labelledby="ingredient-form-title" onKeyDown={(event) => { if (event.key === "Escape" && !saving) setForm(null); }}>
          <form onSubmit={saveIngredient} className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-app)] shadow-2xl">
            <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-4 sm:px-6">
              <div><p className="text-label font-bold uppercase tracking-wider text-[var(--accent-hover)]">ฐานข้อมูลวัตถุดิบกลาง</p><h2 id="ingredient-form-title" className="text-lg font-extrabold">{editing ? `แก้ไขวัตถุดิบ: ${form.item_name || itemCode(form.ingredient_id)}` : "เพิ่มวัตถุดิบใหม่"}</h2></div>
              <button type="button" aria-label="ปิด" disabled={saving} onClick={() => setForm(null)} className="rounded-xl p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"><X className="h-5 w-5" /></button>
            </header>
            <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
              <section className="space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5">
                <h3 className="border-b border-[var(--border-soft)] pb-2 text-sm font-extrabold">1. ข้อมูลทั่วไปและแหล่งวัตถุดิบ</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">รหัสวัตถุดิบ (SKU)<input readOnly value={form.ingredient_id ? itemCode(form.ingredient_id) : "สร้างอัตโนมัติ"} className={inputClass} /></label>
                  <label className="text-xs font-bold text-[var(--text-secondary)] sm:col-span-2">ชื่อวัตถุดิบ<input required maxLength={200} value={form.item_name} onChange={(event) => setForm({ ...form, item_name: event.target.value })} placeholder="เช่น อกไก่ซูวีหั่นเต๋า" className={inputClass} /></label>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">หมวดหมู่วัตถุดิบ<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className={inputClass}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">แหล่งซื้อ / ซัพพลายเออร์หลัก<select value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} className={inputClass}>{suppliers.map((supplier) => <option key={supplier}>{supplier}</option>)}</select></label>
                </div>
                <div>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">URL รูปภาพวัตถุดิบ</label>
                  <div className="mt-1 flex items-center gap-3">
                    <IngredientImage item={{ ...form, ingredient_id: form.ingredient_id || "new", item_scope: "INGREDIENT" }} />
                    <input type="url" maxLength={2048} value={form.image_url} onChange={(event) => setForm({ ...form, image_url: event.target.value })} placeholder="https://example.com/ingredient.jpg" className={inputClass.replace("mt-1 ", "")} />
                  </div>
                </div>
                <fieldset>
                  <legend className="mb-1.5 text-xs font-bold text-[var(--text-secondary)]">ฤดูกาลที่มีวัตถุดิบ</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {seasonOptions.map((option) => <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-app)] px-3 py-2 text-xs font-bold">
                      <input type="checkbox" checked={form.seasons.includes(option.value)} onChange={(event) => {
                        const next = event.target.checked
                          ? [...form.seasons, option.value]
                          : form.seasons.filter((season) => season !== option.value);
                        setForm({ ...form, seasons: next.length ? next : ["YEAR_ROUND"] });
                      }} className="h-4 w-4 accent-[var(--accent)]" />{option.icon} {option.label}
                    </label>)}
                  </div>
                </fieldset>
              </section>

              <section className="space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5">
                <div className="border-b border-[var(--border-soft)] pb-2"><h3 className="text-sm font-extrabold">2. การคำนวณราคาทุนและ % Yield</h3><p className="mt-0.5 text-label text-[var(--text-secondary)]">คำนวณต้นทุนสุทธิต่อหน่วยสูตรหลังหักส่วนสูญเสีย</p></div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">ราคาซื้อยกแพ็ก (฿)<input required type="number" min="0" max="99999999.9999" step="0.0001" value={form.purchase_cost_thb} onChange={(event) => setForm({ ...form, purchase_cost_thb: event.target.value })} className={inputClass} /></label>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">ปริมาณต่อแพ็ก<input required type="number" min="0.0001" max="99999999.9999" step="0.0001" value={form.pack_to_recipe_qty} onChange={(event) => setForm({ ...form, pack_to_recipe_qty: event.target.value })} className={inputClass} /></label>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">หน่วยซื้อ<input required maxLength={32} value={form.purchase_unit} onChange={(event) => setForm({ ...form, purchase_unit: event.target.value })} className={inputClass} /></label>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">หน่วยใช้ในสูตร<input required maxLength={32} value={form.recipe_unit} onChange={(event) => setForm({ ...form, recipe_unit: event.target.value })} className={inputClass} /></label>
                  <label className="relative text-xs font-bold text-[var(--text-secondary)] sm:col-span-2">% Yield (เนื้อสุทธิ)<input required type="number" min="0.01" max="100" step="0.01" value={form.yield_percent} onChange={(event) => setForm({ ...form, yield_percent: event.target.value })} className={inputClass} /><span className="absolute bottom-3 right-3 text-xs">%</span></label>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)] p-3.5">
                  <p className="text-xs font-bold">ปริมาณสุทธิที่ใช้ได้จริง: <span className="font-mono font-extrabold text-[var(--accent-hover)]">{quantity(usableQty)} {form.recipe_unit}</span></p>
                  <p className="text-right text-xs text-[var(--text-secondary)]">ต้นทุนสุทธิต่อหน่วยสูตร <strong className="ml-1 font-mono text-lg text-[var(--text-primary)]">{money(calculatedUnitCost, 3)}</strong></p>
                </div>
              </section>

              <section className="space-y-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-5">
                <h3 className="border-b border-[var(--border-soft)] pb-2 text-sm font-extrabold">3. การควบคุมสต็อกและจุดสั่งซื้อ</h3>
                {branchReady ? <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs"><p className="font-bold text-[var(--text-secondary)]">ยอดคงเหลือปัจจุบัน</p><p className="mt-1 text-sm font-extrabold">{quantity(currentFormStock?.on_hand_recipe_qty)} {form.recipe_unit}</p></div>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">จุดสั่งซื้อขั้นต่ำ<input type="number" min="0" step="0.001" value={form.reorder_point_qty} onChange={(event) => setForm({ ...form, reorder_point_qty: event.target.value })} className={inputClass} /></label>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">จุดจัดเก็บในครัว<input maxLength={120} value={form.storage_location} onChange={(event) => setForm({ ...form, storage_location: event.target.value })} placeholder="เช่น ตู้แช่เย็น A1" className={inputClass} /></label>
                </div> : <p className="rounded-xl bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-secondary)]">เลือกสาขาจากเมนูหลักเพื่อกำหนดจุดสั่งซื้อและตำแหน่งจัดเก็บ</p>}
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)] p-3.5">
                  <span><span className="block text-xs font-extrabold">⚡ ตัดสต็อกอัตโนมัติตอนขาย</span><span className="mt-0.5 block text-label text-[var(--text-secondary)]">ใช้กับเมนูที่เปิดการตัดสต็อกและมีวัตถุดิบนี้ในสูตร BOM</span></span>
                  <input type="checkbox" checked={form.auto_deduct_on_sale} onChange={(event) => setForm({ ...form, auto_deduct_on_sale: event.target.checked })} className="h-5 w-5 shrink-0 accent-[var(--accent)]" />
                </label>
              </section>
              {formError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{formError}</p>}
            </div>
            <footer className="flex shrink-0 justify-end gap-2.5 border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-3.5 sm:px-6">
              <button type="button" disabled={saving} onClick={() => setForm(null)} className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-bold sm:text-sm">ยกเลิก</button>
              <button type="submit" disabled={saving} className="dw-primary rounded-xl px-5 py-2 text-xs font-extrabold disabled:opacity-50 sm:text-sm">{saving ? "กำลังบันทึก..." : "✓ บันทึกข้อมูลวัตถุดิบ"}</button>
            </footer>
          </form>
        </div>
      )}

      {stockForm && currentCatalog && branchReady && canManageStock && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-labelledby="stock-form-title">
          <form onSubmit={saveStock} className="w-full max-w-lg overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-app)] shadow-2xl">
            <header className="flex items-center justify-between bg-[var(--dw-shell-brand-dark)] px-6 py-4 text-white">
              <div><p className="text-[11px] font-bold text-emerald-200">Stock Movement · {branchCode}</p><h2 id="stock-form-title" className="text-base font-extrabold">บันทึกความเคลื่อนไหวสต็อก</h2></div>
              <button type="button" aria-label="ปิด" onClick={() => setStockForm(null)} className="rounded-lg p-1.5 hover:bg-white/15"><X className="h-5 w-5" /></button>
            </header>
            <div className="space-y-4 p-6">
              <label className="block text-xs font-bold text-[var(--text-secondary)]">เลือกรายการวัตถุดิบ<select value={String(stockForm.item.ingredient_id)} onChange={(event) => {
                const item = items.find((entry) => String(entry.ingredient_id) === event.target.value);
                if (!item) return;
                const stock = getInventoryRow(item);
                setStockForm({ ...stockForm, item, reorder_point_qty: String(stock?.reorder_point_qty ?? 0), storage_location: stock?.storage_location ?? "" });
              }} className={inputClass}>{items.map((item) => <option key={item.ingredient_id} value={String(item.ingredient_id)}>[{itemCode(item.ingredient_id)}] {item.item_name} · คงเหลือ {quantity(getInventoryRow(item)?.on_hand_recipe_qty)} {item.recipe_unit}</option>)}</select></label>
              <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1">
                {[
                  ["PURCHASE_IN", "+ รับเข้าคลัง"],
                  ["SALE_DEDUCT", "− เบิกใช้"],
                  ["WASTE_ADJ", "🗑️ ของเสีย"],
                ].map(([type, label]) => <button key={type} type="button" aria-pressed={stockForm.movement_type === type} onClick={() => setStockForm({ ...stockForm, movement_type: type as StockForm["movement_type"] })} className={`rounded-xl py-2 text-xs font-extrabold transition ${stockForm.movement_type === type ? "bg-[var(--accent)] text-[var(--on-accent)] shadow-sm" : "hover:bg-[var(--bg-surface)]"}`}>{label}</button>)}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-[var(--text-secondary)]">จำนวนที่ทำรายการ ({stockForm.item.recipe_unit})<input type="number" min="0" step="0.001" value={stockForm.qty} onChange={(event) => setStockForm({ ...stockForm, qty: event.target.value })} placeholder="เว้นว่างหากแก้เฉพาะค่าคลัง" className={inputClass} /></label>
                <label className="text-xs font-bold text-[var(--text-secondary)]">หมายเหตุ / เลขที่บิลซื้อ<input maxLength={500} value={stockForm.note} onChange={(event) => setStockForm({ ...stockForm, note: event.target.value })} placeholder="เช่น รับของจากแม็คโครรอบเช้า" className={inputClass} /></label>
                {canEditStockSettings && <>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">จุดสั่งซื้อขั้นต่ำ<input type="number" min="0" step="0.001" value={stockForm.reorder_point_qty} onChange={(event) => setStockForm({ ...stockForm, reorder_point_qty: event.target.value })} className={inputClass} /></label>
                  <label className="text-xs font-bold text-[var(--text-secondary)]">ตำแหน่งจัดเก็บ<input maxLength={120} value={stockForm.storage_location} onChange={(event) => setStockForm({ ...stockForm, storage_location: event.target.value })} className={inputClass} /></label>
                </>}
              </div>
              <div className="flex items-center justify-between rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-3.5 text-xs">
                <div><p className="text-[var(--text-secondary)]">ยอดปัจจุบัน</p><p className="font-extrabold">{quantity(currentStock?.on_hand_recipe_qty)} {stockForm.item.recipe_unit}</p></div>
                <span className="font-extrabold text-[var(--accent-hover)]">→</span>
                <div className="text-right"><p className="text-[var(--text-secondary)]">ยอดหลังบันทึก</p><p className="font-extrabold">{quantity(Number(currentStock?.on_hand_recipe_qty ?? 0) + (stockForm.movement_type === "PURCHASE_IN" ? 1 : -1) * Number(stockForm.qty || 0))} {stockForm.item.recipe_unit}</p></div>
              </div>
              {stockFormError && <p role="alert" className="text-sm text-red-700">{stockFormError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setStockForm(null)} disabled={savingStock} className="rounded-xl border border-[var(--border-soft)] px-4 py-2 text-xs font-bold">ยกเลิก</button>
                <button type="submit" disabled={savingStock || (!stockForm.qty.trim() && !canEditStockSettings)} className="dw-primary rounded-xl px-5 py-2 text-xs font-extrabold disabled:opacity-50">{savingStock ? "กำลังบันทึก..." : stockForm.qty.trim() ? "ยืนยันบันทึกสต็อก" : "บันทึกตั้งค่าคลัง"}</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {usageItem && currentCatalog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-labelledby="bom-usage-title">
          <section className="w-full max-w-lg overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-app)] shadow-2xl">
            <header className="flex items-center justify-between border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-6 py-4">
              <div><p className="text-label font-bold uppercase text-[var(--accent-hover)]">BOM Impact Analysis</p><h2 id="bom-usage-title" className="text-base font-extrabold">เมนูที่ใช้ “{usageItem.item_name}”</h2></div>
              <button type="button" aria-label="ปิด" onClick={() => setUsageItem(null)} className="rounded-lg p-1.5"><X className="h-5 w-5" /></button>
            </header>
            <div className="max-h-[65vh] space-y-2.5 overflow-y-auto p-5">
              {menuError ? <p role="alert" className="text-sm text-red-700">{menuError}</p> : recipeUsages.length === 0 ? <p className="py-8 text-center text-xs text-[var(--text-secondary)]">ยังไม่มีเมนูที่ผูกวัตถุดิบนี้ในตาราง BOM</p> : recipeUsages.map(({ menu, line }, index) => {
                const perServe = Number(line.qty_per_unit);
                const serves = perServe > 0 ? Math.floor(Number(getInventoryRow(usageItem)?.on_hand_recipe_qty ?? 0) / perServe) : 0;
                return <div key={`${menu.menu_id}-${index}`} className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-3.5">
                  <div><p className="font-mono text-label font-bold text-[var(--accent-hover)]">{menu.menu_id}</p><p className="text-sm font-extrabold">{menu.menu_name}</p><p className="mt-0.5 text-xs text-[var(--text-secondary)]">ใช้ <strong>{quantity(perServe)} {line.recipe_unit}</strong> / เสิร์ฟ{canViewCost ? ` (${money(perServe * unitCost(usageItem))})` : ""}</p></div>
                  <div className="shrink-0 text-right"><p className="text-micro text-[var(--text-secondary)]">สต็อกพอทำได้</p><p className="text-sm font-extrabold text-[var(--accent-hover)]">{branchReady ? currentInventory ? `${quantity(serves)} เสิร์ฟ` : inventoryLoading ? "กำลังโหลด..." : "—" : "เลือกสาขา"}</p></div>
                </div>;
              })}
            </div>
            <footer className="flex justify-end border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-3"><button type="button" onClick={() => setUsageItem(null)} className="rounded-xl border border-[var(--border-soft)] px-4 py-2 text-xs font-bold">ปิด</button></footer>
          </section>
        </div>
      )}
    </main>
  );
}

function KpiCard({
  label,
  value,
  caption,
  icon,
  tone = "green",
  onClick,
  active = false,
  disabled = false,
}: {
  label: string;
  value: string;
  caption: string;
  icon: string;
  tone?: "green" | "amber" | "red";
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  const valueClass = tone === "amber" ? "text-amber-700" : tone === "red" ? "text-red-600" : "text-[var(--accent-hover)]";
  const content = <>
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-bold text-[var(--text-secondary)]">{label}</p><span className="text-lg" aria-hidden="true">{icon}</span></div>
    <div className="mt-1.5 flex items-baseline justify-between gap-2"><strong className={`text-2xl font-extrabold ${valueClass}`}>{value}</strong><span className="text-right text-[11px] font-semibold text-[var(--text-secondary)]">{caption}</span></div>
  </>;
  const className = "w-full rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 text-left shadow-[var(--shadow-card)]";
  return onClick
    ? <button type="button" onClick={onClick} disabled={disabled} aria-pressed={active} className={`${className} transition hover:bg-[var(--bg-subtle)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60`}>{content}</button>
    : <article className={className}>{content}</article>;
}
