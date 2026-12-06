"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Carrot, Package, Pencil, Plus, Search, X } from "lucide-react";
import { apiRequest, getSession } from "@/lib/api";

type Scope = "INGREDIENT" | "PACKAGING";
type Ingredient = {
  item_code: string;
  item_name: string;
  item_scope: Scope;
  purchase_unit: string;
  recipe_unit: string;
  purchase_cost_thb?: number | string;
  pack_to_recipe_qty?: number | string;
  yield_percent?: number | string;
  image_url?: string | null;
};
type FormValues = {
  shopCode: string;
  userCode: string;
  item_code: string;
  item_name: string;
  purchase_unit: string;
  purchase_cost_thb: string;
  pack_to_recipe_qty: string;
  recipe_unit: string;
  yield_percent: string;
  image_url: string;
};

function subscribeToSession(callback: () => void) {
  window.addEventListener("dailywell-session-change", callback);
  return () => window.removeEventListener("dailywell-session-change", callback);
}

function validImageUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function ItemIcon({ item }: { item: Ingredient }) {
  const [failedUrl, setFailedUrl] = useState("");
  const Icon = item.item_scope === "INGREDIENT" ? Carrot : Package;
  const url = item.image_url?.trim() || "";
  return (
    <span className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--bg-subtle)]">
      {url && failedUrl !== url && validImageUrl(url) ? (
        <Image
          src={url}
          alt=""
          fill
          sizes="40px"
          unoptimized
          className="object-cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <Icon className="h-5 w-5 text-[var(--text-secondary)]" />
      )}
    </span>
  );
}

export function IngredientCatalog({ scope }: { scope: Scope }) {
  const router = useRouter();
  const session = useSyncExternalStore(
    subscribeToSession,
    getSession,
    () => null,
  );
  const [data, setData] = useState<{
    shopCode: string;
    userCode: string;
    items: Ingredient[];
  } | null>(null);
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState<FormValues | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const title = scope === "INGREDIENT" ? "วัตถุดิบ" : "บรรจุภัณฑ์";
  const role = session?.user.role;
  const canEdit = role === "OWNER" || role === "SUPER_ADMIN";
  const canViewCost = ["OWNER", "MANAGER", "SUPER_ADMIN"].includes(role ?? "");

  useEffect(() => {
    const current = getSession();
    if (!current) {
      router.replace("/login");
      return;
    }
    if (
      !["OWNER", "MANAGER", "KITCHEN_PREP", "SUPER_ADMIN"].includes(
        current.user.role,
      )
    ) {
      router.replace("/backoffice");
      return;
    }
    let active = true;
    apiRequest<Ingredient[]>("/ingredients")
      .then((items) => {
        if (active) {
          setData({
            shopCode: current.user.shopCode,
            userCode: current.user.userCode,
            items: Array.isArray(items) ? items : [],
          });
          setError("");
        }
      })
      .catch(() => {
        if (active) setError("ไม่สามารถโหลดรายการได้");
      });
    return () => {
      active = false;
    };
  }, [
    router,
    session?.user.shopCode,
    session?.user.userCode,
    session?.user.role,
    reload,
  ]);

  const currentData =
    data &&
    session &&
    data.shopCode === session.user.shopCode &&
    data.userCode === session.user.userCode
      ? data
      : null;
  const items = (currentData?.items ?? []).filter(
    (item) =>
      item.item_scope === scope &&
      `${item.item_code} ${item.item_name}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );

  function openForm(item?: Ingredient) {
    if (!currentData) return;
    setEditing(Boolean(item));
    setFormError("");
    setNotice("");
    setForm(
      item
        ? {
            shopCode: currentData.shopCode,
            userCode: currentData.userCode,
            item_code: item.item_code,
            item_name: item.item_name,
            purchase_unit: item.purchase_unit,
            purchase_cost_thb: String(item.purchase_cost_thb ?? ""),
            pack_to_recipe_qty: String(item.pack_to_recipe_qty ?? ""),
            recipe_unit: item.recipe_unit,
            yield_percent: String(item.yield_percent ?? ""),
            image_url: item.image_url ?? "",
          }
        : {
            shopCode: currentData.shopCode,
            userCode: currentData.userCode,
            item_code: "",
            item_name: "",
            purchase_unit: scope === "INGREDIENT" ? "kg" : "pack",
            purchase_cost_thb: "0",
            pack_to_recipe_qty: scope === "INGREDIENT" ? "1000" : "1",
            recipe_unit: scope === "INGREDIENT" ? "g" : "ชิ้น",
            yield_percent: "100",
            image_url: "",
          },
    );
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = getSession();
    if (
      !form ||
      !current ||
      !currentData ||
      current.user.shopCode !== currentData.shopCode ||
      current.user.userCode !== currentData.userCode ||
      form.shopCode !== current.user.shopCode ||
      form.userCode !== current.user.userCode ||
      !["OWNER", "SUPER_ADMIN"].includes(current.user.role)
    ) {
      setFormError("บัญชีหรือร้านเปลี่ยนแล้ว กรุณาโหลดข้อมูลใหม่");
      return;
    }
    if (form.image_url.trim() && !validImageUrl(form.image_url.trim())) {
      setFormError("URL รูปต้องเป็น HTTP หรือ HTTPS");
      return;
    }
    const details = {
      item_name: form.item_name,
      purchase_unit: form.purchase_unit,
      purchase_cost_thb: Number(form.purchase_cost_thb),
      pack_to_recipe_qty: Number(form.pack_to_recipe_qty),
      recipe_unit: form.recipe_unit,
      yield_percent: Number(form.yield_percent),
      image_url: form.image_url.trim() || null,
    };
    setSaving(true);
    setFormError("");
    try {
      const saved = await apiRequest<Ingredient>(
        editing
          ? `/ingredients/${encodeURIComponent(form.item_code)}`
          : "/ingredients",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(
            editing
              ? details
              : {
                  ...details,
                  item_code: form.item_code.trim(),
                  item_scope: scope,
                },
          ),
        },
      );
      const latest = getSession();
      if (
        !latest ||
        latest.user.shopCode !== current.user.shopCode ||
        latest.user.userCode !== current.user.userCode
      )
        return;
      setData((previous) =>
        previous &&
        previous.shopCode === current.user.shopCode &&
        previous.userCode === current.user.userCode
          ? {
              ...previous,
              items: [
                ...previous.items.filter(
                  (item) => item.item_code !== saved.item_code,
                ),
                saved,
              ].sort((first, second) =>
                first.item_code.localeCompare(second.item_code),
              ),
            }
          : previous,
      );
      setForm(null);
      setNotice(editing ? "บันทึกรายการแล้ว" : "เพิ่มรายการแล้ว");
    } catch (caught) {
      setFormError(
        caught instanceof Error ? caught.message : "บันทึกรายการไม่สำเร็จ",
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "mt-1.5 h-10 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm outline-none focus:border-[var(--accent)]";
  return (
    <main className="mx-auto min-h-screen max-w-7xl px-5 py-6 md:px-10 md:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--text-secondary)]">
            แคตตาล็อก
          </p>
          <h1 className="mt-1 text-2xl font-semibold">{title}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="relative">
            <span className="sr-only">ค้นหา{title}</span>
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`ค้นหา${title}`}
              className="h-10 w-56 max-w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm"
            />
          </label>
          {canEdit && (
            <button
              type="button"
              disabled={!currentData}
              onClick={() => openForm()}
              className="dw-primary flex h-10 items-center gap-2 px-3 text-sm font-semibold disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              เพิ่ม{title}
            </button>
          )}
        </div>
      </header>
      {notice && (
        <p
          role="status"
          className="mt-4 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm"
        >
          {notice}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center gap-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button
            type="button"
            className="underline"
            onClick={() => setReload((value) => value + 1)}
          >
            ลองอีกครั้ง
          </button>
        </div>
      )}
      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">รายการ{title}</h2>
          <span className="text-xs text-[var(--text-secondary)]">
            {currentData ? `${items.length} รายการ` : "-"}
          </span>
        </div>
        <div className="dw-card overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="p-4">รายการ</th>
                <th className="p-4">หน่วยซื้อ</th>
                <th className="p-4">หน่วยใช้</th>
                {canViewCost && (
                  <>
                    <th className="p-4 text-right">ต้นทุน / หน่วยซื้อ</th>
                    <th className="p-4 text-right">ปริมาณ / หน่วยซื้อ</th>
                    <th className="p-4 text-right">Yield</th>
                  </>
                )}
                {canEdit && <th className="p-4" aria-label="แก้ไข" />}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr
                  key={item.item_code}
                  className="border-t border-[var(--border-soft)]"
                >
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <ItemIcon item={item} />
                      <div>
                        <p className="font-semibold">{item.item_name}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {item.item_code}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="p-4">{item.purchase_unit}</td>
                  <td className="p-4">{item.recipe_unit}</td>
                  {canViewCost && (
                    <>
                      <td className="p-4 text-right">
                        {item.purchase_cost_thb == null
                          ? "-"
                          : `฿${Number(item.purchase_cost_thb).toLocaleString("th-TH", { maximumFractionDigits: 4 })}`}
                      </td>
                      <td className="p-4 text-right">
                        {item.pack_to_recipe_qty == null
                          ? "-"
                          : Number(item.pack_to_recipe_qty).toLocaleString(
                              "th-TH",
                              { maximumFractionDigits: 4 },
                            )}
                      </td>
                      <td className="p-4 text-right">
                        {item.yield_percent == null
                          ? "-"
                          : `${Number(item.yield_percent).toLocaleString("th-TH", { maximumFractionDigits: 2 })}%`}
                      </td>
                    </>
                  )}
                  {canEdit && (
                    <td className="p-4 text-right">
                      <button
                        type="button"
                        title="แก้ไข"
                        aria-label={`แก้ไข ${item.item_name}`}
                        onClick={() => openForm(item)}
                        className="rounded-lg border border-[var(--border-soft)] p-2"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!currentData ? (
            <p className="p-5 text-sm text-[var(--text-secondary)]">
              {error ? "ไม่สามารถแสดงรายการได้" : "กำลังโหลดรายการ..."}
            </p>
          ) : (
            items.length === 0 && (
              <p className="p-5 text-sm text-[var(--text-secondary)]">
                ไม่พบรายการ{title}
              </p>
            )
          )}
        </div>
      </section>
      {form &&
        currentData &&
        canEdit &&
        form.shopCode === currentData.shopCode &&
        form.userCode === currentData.userCode && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ingredient-form-title"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !saving) setForm(null);
            }}
          >
            <form
              onSubmit={save}
              className="dw-card my-auto w-full max-w-lg space-y-4 p-5"
            >
              <div className="flex items-center justify-between gap-3">
                <h2
                  id="ingredient-form-title"
                  className="text-lg font-semibold"
                >
                  {editing ? "แก้ไข" : "เพิ่ม"}
                  {title}
                </h2>
                <button
                  type="button"
                  aria-label="ปิด"
                  disabled={saving}
                  onClick={() => setForm(null)}
                  className="rounded-lg p-2"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold">
                  รหัส
                  <input
                    required
                    maxLength={40}
                    disabled={editing}
                    value={form.item_code}
                    onChange={(event) =>
                      setForm({ ...form, item_code: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm font-semibold">
                  ชื่อ
                  <input
                    required
                    maxLength={200}
                    value={form.item_name}
                    onChange={(event) =>
                      setForm({ ...form, item_name: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm font-semibold">
                  หน่วยซื้อ
                  <input
                    required
                    maxLength={32}
                    value={form.purchase_unit}
                    onChange={(event) =>
                      setForm({ ...form, purchase_unit: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm font-semibold">
                  หน่วยใช้
                  <input
                    required
                    maxLength={32}
                    value={form.recipe_unit}
                    onChange={(event) =>
                      setForm({ ...form, recipe_unit: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm font-semibold">
                  ต้นทุน / หน่วยซื้อ
                  <input
                    required
                    type="number"
                    min="0"
                    max="99999999.9999"
                    step="0.0001"
                    value={form.purchase_cost_thb}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        purchase_cost_thb: event.target.value,
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm font-semibold">
                  ปริมาณ / หน่วยซื้อ
                  <input
                    required
                    type="number"
                    min="0.0001"
                    max="99999999.9999"
                    step="0.0001"
                    value={form.pack_to_recipe_qty}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        pack_to_recipe_qty: event.target.value,
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm font-semibold">
                  Yield (%)
                  <input
                    required
                    type="number"
                    min="0.01"
                    max="100"
                    step="0.01"
                    value={form.yield_percent}
                    onChange={(event) =>
                      setForm({ ...form, yield_percent: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">
                  URL รูป
                  <input
                    type="url"
                    maxLength={2048}
                    value={form.image_url}
                    onChange={(event) =>
                      setForm({ ...form, image_url: event.target.value })
                    }
                    placeholder="https://example.com/image.png"
                    className={inputClass}
                  />
                </label>
              </div>
              {formError && (
                <p role="alert" className="text-sm text-red-700">
                  {formError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setForm(null)}
                  className="rounded-lg border border-[var(--border-soft)] px-4 py-2 text-sm"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="dw-primary px-4 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? "กำลังบันทึก..." : "บันทึก"}
                </button>
              </div>
            </form>
          </div>
        )}
    </main>
  );
}
