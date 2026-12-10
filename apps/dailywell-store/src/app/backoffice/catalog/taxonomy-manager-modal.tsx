'use client';

import { useState } from 'react';
import { Check, FolderTree, LoaderCircle, Pencil, Plus, Tag, X } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import type { CatalogCategory, CatalogMenu, CatalogTag } from './recipe-editor-modal';

type Props = {
  categories: CatalogCategory[];
  tags: CatalogTag[];
  menus: CatalogMenu[];
  onClose: () => void;
  onChanged: () => Promise<void>;
};

type Tab = 'categories' | 'tags';

export function TaxonomyManagerModal({ categories, tags, menus, onClose, onChanged }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('categories');
  const [categoryName, setCategoryName] = useState('');
  const [categoryPrefix, setCategoryPrefix] = useState('');
  const [tagName, setTagName] = useState('');
  const [editingCategory, setEditingCategory] = useState<CatalogCategory | null>(null);
  const [editingTag, setEditingTag] = useState<CatalogTag | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrefix, setEditPrefix] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function showError(reason: unknown, fallback: string) {
    setError(reason instanceof Error ? reason.message : fallback);
    setMessage('');
  }

  async function createCategory(event: React.FormEvent) {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name || !/^[A-Z][A-Z0-9]{0,19}$/.test(categoryPrefix.trim().toUpperCase())) {
      setError('กรุณาระบุตัวย่อภาษาอังกฤษหรือตัวเลข โดยขึ้นต้นด้วยตัวอักษร');
      return;
    }
    if (categories.some((category) => category.category_name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError('มีหมวดหมู่นี้อยู่แล้ว');
      setMessage('');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest('/catalog/categories', { method: 'POST', body: JSON.stringify({ category_name: name, product_prefix: categoryPrefix.trim().toUpperCase(), sort_order: categories.length }) });
      setCategoryName('');
      setCategoryPrefix('');
      await onChanged();
      setMessage(`เพิ่มหมวดหมู่ "${name}" แล้ว`);
    } catch (reason) {
      showError(reason, 'เพิ่มหมวดหมู่ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function createTag(event: React.FormEvent) {
    event.preventDefault();
    const rawName = tagName.trim().replace(/^#+/, '');
    if (!rawName) return;
    const name = `#${rawName}`;
    if (tags.some((tag) => tag.tag_name.replace(/^#+/, '').toLocaleLowerCase() === rawName.toLocaleLowerCase())) {
      setError('มีป้ายแท็กนี้อยู่แล้ว');
      setMessage('');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest('/catalog/tags', { method: 'POST', body: JSON.stringify({ tag_name: name, sort_order: tags.length }) });
      setTagName('');
      await onChanged();
      setMessage(`เพิ่มป้ายแท็ก "${name}" แล้ว`);
    } catch (reason) {
      showError(reason, 'เพิ่มป้ายแท็กไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory(category: CatalogCategory) {
    const name = editName.trim();
    if (!name) {
      setError('กรุณาระบุชื่อหมวดหมู่');
      return;
    }
    if (!/^[A-Z][A-Z0-9]{0,19}$/.test(editPrefix.trim().toUpperCase())) {
      setError('กรุณาระบุตัวย่อภาษาอังกฤษหรือตัวเลข โดยขึ้นต้นด้วยตัวอักษร');
      return;
    }
    if (categories.some((item) => item.category_id !== category.category_id && item.category_name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError('มีหมวดหมู่นี้อยู่แล้ว');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/catalog/categories/${category.category_id}`, { method: 'PATCH', body: JSON.stringify({ category_name: name, product_prefix: editPrefix.trim().toUpperCase() }) });
      setEditingCategory(null);
      await onChanged();
      setMessage('แก้ไขชื่อหมวดหมู่แล้ว');
    } catch (reason) {
      showError(reason, 'แก้ไขหมวดหมู่ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function saveTag(tag: CatalogTag) {
    const rawName = editName.trim().replace(/^#+/, '');
    if (!rawName) {
      setError('กรุณาระบุชื่อป้ายแท็ก');
      return;
    }
    const name = `#${rawName}`;
    if (tags.some((item) => item.tag_id !== tag.tag_id && item.tag_name.replace(/^#+/, '').toLocaleLowerCase() === rawName.toLocaleLowerCase())) {
      setError('มีป้ายแท็กนี้อยู่แล้ว');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/catalog/tags/${tag.tag_id}`, { method: 'PATCH', body: JSON.stringify({ tag_name: name }) });
      setEditingTag(null);
      await onChanged();
      setMessage('แก้ไขชื่อป้ายแท็กแล้ว');
    } catch (reason) {
      showError(reason, 'แก้ไขป้ายแท็กไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function setCategoryActive(category: CatalogCategory, isActive: boolean) {
    const usageCount = menus.filter((menu) => Number(menu.category_id) === Number(category.category_id)).length;
    if (!isActive && categories.filter((item) => item.is_active).length <= 1) {
      setError('ต้องมีหมวดหมู่ที่เปิดใช้งานอย่างน้อย 1 หมวดหมู่');
      return;
    }
    if (!isActive && usageCount > 0) {
      setError('ไม่สามารถปิดใช้งานหมวดหมู่ที่ยังมีเมนูใช้อยู่ได้');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/catalog/categories/${category.category_id}`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });
      await onChanged();
      setMessage(isActive ? 'เปิดใช้งานหมวดหมู่แล้ว' : 'ปิดใช้งานหมวดหมู่แล้ว');
    } catch (reason) {
      showError(reason, 'เปลี่ยนสถานะหมวดหมู่ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function setTagActive(tag: CatalogTag, isActive: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiRequest(`/catalog/tags/${tag.tag_id}`, { method: 'PATCH', body: JSON.stringify({ is_active: isActive }) });
      await onChanged();
      setMessage(isActive ? 'เปิดใช้งานป้ายแท็กแล้ว' : 'ปิดใช้งานป้ายแท็กแล้ว');
    } catch (reason) {
      showError(reason, 'เปลี่ยนสถานะป้ายแท็กไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  const inputClass = 'h-10 min-w-0 flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]';

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="taxonomy-modal-title" className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] shadow-2xl">
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-5 py-4 sm:px-6">
          <div>
            <h2 id="taxonomy-modal-title" className="text-base font-extrabold text-[var(--text-primary)] sm:text-lg">จัดการหมวดหมู่สินค้า &amp; ป้ายแท็ก</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">สร้าง แก้ไข และจัดการหมวดหมู่กับป้ายแท็กที่ใช้ในรายการอาหาร</p>
          </div>
          <button type="button" aria-label="ปิดหน้าต่างจัดการหมวดหมู่และป้ายแท็ก" onClick={onClose} className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]"><X className="h-5 w-5" /></button>
        </header>

        <div role="tablist" aria-label="ประเภทข้อมูลที่จัดการ" className="flex shrink-0 gap-2 border-b border-[var(--border-soft)] bg-[var(--accent-soft)]/70 px-5 sm:px-6">
          <button type="button" role="tab" aria-selected={activeTab === 'categories'} onClick={() => { setActiveTab('categories'); setError(''); setMessage(''); }} className={`flex items-center gap-2 border-b-2 px-3 py-3 text-xs font-bold transition sm:text-sm ${activeTab === 'categories' ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}><FolderTree className="h-4 w-4" />หมวดหมู่สินค้า</button>
          <button type="button" role="tab" aria-selected={activeTab === 'tags'} onClick={() => { setActiveTab('tags'); setError(''); setMessage(''); }} className={`flex items-center gap-2 border-b-2 px-3 py-3 text-xs font-bold transition sm:text-sm ${activeTab === 'tags' ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}`}><Tag className="h-4 w-4" />ป้ายแท็ก</button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="rounded-xl border border-[var(--border-soft)] bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--text-primary)]">{message}</p>}

          {activeTab === 'categories' ? (
            <div role="tabpanel" aria-label="หมวดหมู่สินค้า" className="space-y-4">
              <form onSubmit={createCategory} className="space-y-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <label htmlFor="new-category-input" className="block text-xs font-bold text-[var(--text-primary)]">สร้างหมวดหมู่สินค้าใหม่</label>
                <div className="flex gap-2">
                  <input id="new-category-input" maxLength={120} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="เช่น เครื่องดื่มสมุนไพร, ขนมคลีนโฮมเมด..." className={inputClass} />
                  <input aria-label="ตัวย่อหมวดหมู่ใหม่" maxLength={20} value={categoryPrefix} onChange={(event) => setCategoryPrefix(event.target.value.toUpperCase())} placeholder="เช่น ICE" className={inputClass} />
                  <button type="submit" aria-label="เพิ่มหมวดหมู่" disabled={busy || !categoryName.trim() || !categoryPrefix.trim()} className="dw-primary flex h-10 shrink-0 items-center gap-1.5 px-3 text-xs font-bold disabled:opacity-50 sm:px-4"><Plus className="h-4 w-4" /><span className="hidden sm:inline">เพิ่มหมวดหมู่</span><span className="sm:hidden">เพิ่ม</span></button>
                </div>
              </form>

              <div className="overflow-hidden rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] shadow-sm">
                <div className="flex items-center justify-between border-b border-[var(--border-soft)] bg-[var(--accent-soft)] px-4 py-3 text-xs font-bold text-[var(--text-primary)]"><span>รายการหมวดหมู่ทั้งหมด</span><span className="text-[var(--text-secondary)]">{categories.length} หมวดหมู่</span></div>
                <div className="divide-y divide-[var(--border-soft)]">
                  {categories.map((category) => {
                    const usageCount = menus.filter((menu) => Number(menu.category_id) === Number(category.category_id)).length;
                    const isEditing = editingCategory?.category_id === category.category_id;
                    return (
                      <div key={category.category_id} className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-[var(--bg-subtle)]">
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void saveCategory(category); }}>
                              <input aria-label={`แก้ไขชื่อหมวดหมู่ ${category.category_name}`} maxLength={120} value={editName} onChange={(event) => setEditName(event.target.value)} className={inputClass} />
                              <input aria-label={`แก้ไขตัวย่อหมวดหมู่ ${category.category_name}`} maxLength={20} value={editPrefix} onChange={(event) => setEditPrefix(event.target.value.toUpperCase())} className={inputClass} />
                              <button type="submit" aria-label="บันทึกชื่อหมวดหมู่" disabled={busy} className="rounded-lg p-2 text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"><Check className="h-4 w-4" /></button>
                              <button type="button" aria-label="ยกเลิกแก้ไขหมวดหมู่" onClick={() => setEditingCategory(null)} className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"><X className="h-4 w-4" /></button>
                            </form>
                          ) : (
                            <><div className={`truncate text-sm font-bold ${category.is_active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>{category.category_name}</div><div className="mt-1 text-[11px] text-[var(--text-secondary)]">ตัวย่อ {category.product_prefix} · ใช้งานใน {usageCount} เมนู{category.is_active ? '' : ' · ปิดใช้งาน'}</div></>
                          )}
                        </div>
                        {!isEditing && <div className="flex shrink-0 items-center gap-1">
                          <button type="button" aria-label={`แก้ไขหมวดหมู่ ${category.category_name}`} disabled={busy} onClick={() => { setEditingCategory(category); setEditName(category.category_name); setEditPrefix(category.product_prefix); setError(''); setMessage(''); }} className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] disabled:opacity-50"><Pencil className="h-4 w-4" /></button>
                          <button type="button" disabled={busy || (category.is_active && (usageCount > 0 || categories.filter((item) => item.is_active).length <= 1))} title={category.is_active && usageCount > 0 ? 'ยังมีเมนูใช้งานหมวดหมู่นี้' : undefined} onClick={() => void setCategoryActive(category, !category.is_active)} className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${category.is_active ? 'text-red-600 hover:bg-red-50' : 'text-[var(--accent)] hover:bg-[var(--accent-soft)]'}`}>{category.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}</button>
                        </div>}
                      </div>
                    );
                  })}
                  {!categories.length && <p className="px-4 py-6 text-center text-sm text-[var(--text-secondary)]">ยังไม่มีหมวดหมู่สินค้า</p>}
                </div>
              </div>
            </div>
          ) : (
            <div role="tabpanel" aria-label="ป้ายแท็ก" className="space-y-4">
              <form onSubmit={createTag} className="space-y-2.5 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <label htmlFor="new-tag-master-input" className="block text-xs font-bold text-[var(--text-primary)]">สร้างป้ายแท็กใหม่ (ระบบเติมเครื่องหมาย # ให้อัตโนมัติ)</label>
                <div className="flex gap-2">
                  <input id="new-tag-master-input" maxLength={119} value={tagName} onChange={(event) => setTagName(event.target.value)} placeholder="เช่น #คีโต, #โปรตีนสูง, #เมนูใหม่..." className={inputClass} />
                  <button type="submit" aria-label="เพิ่มป้ายแท็ก" disabled={busy || !tagName.trim()} className="dw-primary flex h-10 shrink-0 items-center gap-1.5 px-3 text-xs font-bold disabled:opacity-50 sm:px-4"><Plus className="h-4 w-4" /><span className="hidden sm:inline">เพิ่มป้ายแท็ก</span><span className="sm:hidden">เพิ่ม</span></button>
                </div>
              </form>

              <div className="space-y-3 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]"><span>ป้ายแท็กทั้งหมดในระบบ</span><span className="text-[var(--text-secondary)]">{tags.length} ป้ายแท็ก</span></div>
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => {
                    const usageCount = menus.filter((menu) => menu.tags?.some((menuTag) => Number(menuTag.tag_id) === Number(tag.tag_id))).length;
                    const isEditing = editingTag?.tag_id === tag.tag_id;
                    return isEditing ? (
                      <form key={tag.tag_id} className="flex w-full gap-2" onSubmit={(event) => { event.preventDefault(); void saveTag(tag); }}>
                        <input aria-label={`แก้ไขชื่อป้ายแท็ก ${tag.tag_name}`} maxLength={119} value={editName} onChange={(event) => setEditName(event.target.value)} className={inputClass} />
                        <button type="submit" aria-label="บันทึกชื่อป้ายแท็ก" disabled={busy} className="rounded-lg p-2 text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"><Check className="h-4 w-4" /></button>
                        <button type="button" aria-label="ยกเลิกแก้ไขป้ายแท็ก" onClick={() => setEditingTag(null)} className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]"><X className="h-4 w-4" /></button>
                      </form>
                    ) : (
                      <div key={tag.tag_id} className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--border-soft)] px-3 py-1.5 text-xs font-bold ${tag.is_active === false ? 'bg-[var(--bg-subtle)] text-[var(--text-muted)]' : 'bg-[var(--accent-soft)] text-[var(--text-primary)]'}`}>
                        <span>{tag.tag_name}</span><span className="text-[10px] font-medium text-[var(--text-secondary)]">({usageCount})</span>
                        {tag.is_active === false && <span className="text-[10px] font-medium">ปิดใช้งาน</span>}
                        <button type="button" aria-label={`แก้ไขป้ายแท็ก ${tag.tag_name}`} disabled={busy} onClick={() => { setEditingTag(tag); setEditName(tag.tag_name.replace(/^#+/, '')); setError(''); setMessage(''); }} className="ml-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label={`${tag.is_active === false ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}ป้ายแท็ก ${tag.tag_name}`} disabled={busy} onClick={() => void setTagActive(tag, tag.is_active === false)} className={`ml-0.5 disabled:opacity-50 ${tag.is_active === false ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)] hover:text-red-600'}`}>{tag.is_active === false ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}</button>
                      </div>
                    );
                  })}
                  {!tags.length && <p className="py-2 text-sm text-[var(--text-secondary)]">ยังไม่มีป้ายแท็ก</p>}
                </div>
              </div>
            </div>
          )}
          {busy && <div className="flex items-center justify-center gap-2 py-1 text-xs text-[var(--text-secondary)]"><LoaderCircle className="h-4 w-4 animate-spin" />กำลังบันทึก...</div>}
        </div>
      </section>
    </div>
  );
}
