'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bluetooth, Printer, RotateCcw, Save, Square, Trash2, Upload } from 'lucide-react';
import QRCode from 'qrcode';
import { apiRequest, getSession } from '@/lib/api';
import { BT58Printer } from '@/lib/bt58-printer';
import { createReceiptCanvas, receiptSettingsStorageKey, type ReceiptPrintData, type ReceiptSettings } from '@/lib/receipt-print';

type PaperWidth = '80mm' | '58mm';
type VatMode = 'NONE' | 'INCLUDED' | 'EXCLUDED';
type Settings = ReceiptSettings & {
  autoPrintAfterPayment: boolean;
  paperWidth: PaperWidth;
  docTitle: string;
  storeName: string;
  branchName: string;
  address: string;
  phone: string;
  taxId: string;
  showLogo: boolean;
  showTaxId: boolean;
  showQueueNumber: boolean;
  receiptPrefix: string;
  vatMode: VatMode;
  serviceCharge: number;
  showCashier: boolean;
  showItemSku: boolean;
  showItemNotes: boolean;
  showMemberPoints: boolean;
  footerNote: string;
  wifiInfo: string;
  showFooterQr: boolean;
  qrSourceType: 'URL' | 'UPLOAD';
  footerQrUrl: string;
  uploadedQrDataUrl: string;
  uploadedQrFileName: string;
  footerQrLabel: string;
};

const DEFAULTS: Settings = {
  autoPrintAfterPayment: false,
  paperWidth: '80mm',
  docTitle: 'ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ',
  storeName: 'Daily Well',
  branchName: 'สาขาหลัก',
  address: '',
  phone: '',
  taxId: '',
  showLogo: true,
  showTaxId: true,
  showQueueNumber: true,
  receiptPrefix: 'INV-2612-',
  vatMode: 'INCLUDED',
  serviceCharge: 0,
  showCashier: true,
  showItemSku: true,
  showItemNotes: true,
  showMemberPoints: true,
  footerNote: 'ขอบคุณที่เลือกดูแลสุขภาพกับ Daily Well\nพบกันใหม่มื้อหน้านะครับ',
  wifiInfo: '',
  showFooterQr: true,
  qrSourceType: 'URL',
  footerQrUrl: 'https://line.me/R/ti/p/@dailywell',
  uploadedQrDataUrl: '',
  uploadedQrFileName: '',
  footerQrLabel: 'สแกนเพิ่มเพื่อน LINE OA สะสมแต้ม',
};

const ITEMS = [
  { sku: 'SL-01', name: 'สลัดอกไก่ซูวีอะโวคาโด', qty: 1, price: 119, note: 'แยกน้ำสลัดงาคั่ว' },
  { sku: 'DR-25', name: 'น้ำจิ้มซีฟู้ดพริกป่นคั่ว', qty: 1, price: 59, note: '' },
  { sku: 'RN-02', name: 'ไอศกรีมกรีกโยเกิร์ตมังคุด', qty: 1, price: 75, note: '' },
];

function storageKey(shopCode: string, branchCode: string) {
  return receiptSettingsStorageKey(shopCode, branchCode);
}

function money(value: number) {
  return value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function BillSettingsPage() {
  const router = useRouter();
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [branches, setBranches] = useState<Array<{ branch_code: string; branch_name: string; address: string | null; phone: string | null }>>([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [shopCode, setShopCode] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [connectingPrinter, setConnectingPrinter] = useState(false);
  const [printingTestReceipt, setPrintingTestReceipt] = useState(false);
  const [printerCharacteristic, setPrinterCharacteristic] = useState<Awaited<ReturnType<typeof BT58Printer.connect>> | null>(null);
  const [savedPrinter, setSavedPrinter] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const printerAutoConnectAttempted = useRef(false);
  const printAbortController = useRef<AbortController | null>(null);

  useEffect(() => {
    const session = getSession();
    if (!session) { router.replace('/login'); return; }
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role)) { router.replace('/backoffice'); return; }
    setShopCode(session.user.shopCode);
    apiRequest<{ shop_name?: string; brand_name?: string }>('/tenants/current/profile')
      .then((profile) => setSettings((current) => ({
        ...current,
        storeName: profile.brand_name || profile.shop_name || current.storeName,
      })))
      .catch(() => undefined);
    apiRequest<Array<{ branch_code: string; branch_name: string; address: string | null; phone: string | null }>>('/branches')
      .then((list) => {
        const result = Array.isArray(list) ? list : [];
        setBranches(result);
        const branchCode = session.user.branchCode !== 'ALL'
          ? session.user.branchCode
          : result[0]?.branch_code ?? '';
        setSelectedBranch(branchCode);
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลสาขาไม่สำเร็จ'));
  }, [router]);

  useEffect(() => {
    if (printerAutoConnectAttempted.current) return;
    const session = getSession();
    if (!session || !['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role)) return;
    printerAutoConnectAttempted.current = true;
    if (!BT58Printer.hasSavedConnection()) return;
    setSavedPrinter(true);
    setConnectingPrinter(true);
    BT58Printer.reconnectSaved()
      .then((characteristic) => {
        if (characteristic) {
          setPrinterCharacteristic(characteristic);
          setMessage('เชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้อัตโนมัติแล้ว');
        } else {
          setMessage('ไม่พบเครื่องพิมพ์ที่บันทึกไว้ กด “เชื่อมต่อเครื่องพิมพ์” เพื่อเลือกใหม่');
        }
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? `เชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้อัตโนมัติไม่สำเร็จ: ${error.message}` : 'เชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้อัตโนมัติไม่สำเร็จ');
      })
      .finally(() => setConnectingPrinter(false));
  }, []);

  useEffect(() => {
    if (!shopCode || !selectedBranch) return;
    const saved = window.localStorage.getItem(storageKey(shopCode, selectedBranch));
    if (saved) {
      try {
        setSettings({ ...DEFAULTS, ...JSON.parse(saved) });
        return;
      } catch { window.localStorage.removeItem(storageKey(shopCode, selectedBranch)); }
    }
    const branch = branches.find((item) => item.branch_code === selectedBranch);
    setSettings((current) => ({
      ...DEFAULTS,
      storeName: current.storeName,
      branchName: branch?.branch_name || current.branchName,
      address: branch?.address || '',
      phone: branch?.phone || '',
    }));
  }, [shopCode, selectedBranch, branches]);

  useEffect(() => {
    let active = true;
    if (settings.qrSourceType === 'UPLOAD' && settings.uploadedQrDataUrl) {
      setQrDataUrl(settings.uploadedQrDataUrl);
    } else {
      QRCode.toDataURL(settings.footerQrUrl || 'https://line.me/R/ti/p/@dailywell', { width: 180, margin: 1 })
        .then((url) => { if (active) setQrDataUrl(url); })
        .catch(() => { if (active) setQrDataUrl(''); });
    }
    return () => { active = false; };
  }, [settings.qrSourceType, settings.uploadedQrDataUrl, settings.footerQrUrl]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  function loadPreset(preset: 'dailywell' | 'besties') {
    if (preset === 'dailywell') {
      setSettings((current) => ({
        ...current,
        storeName: 'Daily Well',
        branchName: 'สาขาหลัก (หน้ามหาวิทยาลัย)',
        address: 'หน้ามหาวิทยาลัย สาขาหลัก เมือง สุพรรณบุรี 72000',
        phone: '082-921-9912',
        taxId: '0725568001429',
        footerNote: 'ขอบคุณที่เลือกดูแลสุขภาพกับ Daily Well\nพบกันใหม่มื้อหน้านะครับ',
        footerQrUrl: 'https://line.me/R/ti/p/@dailywell',
        footerQrLabel: 'สแกนเพิ่มเพื่อน LINE OA สะสมแต้ม',
      }));
    } else {
      setSettings((current) => ({
        ...current,
        storeName: "Bestie's House คาเฟ่ไอติมโฮมเมด",
        branchName: 'สาขาสนามชัย',
        address: '86 ม.4 สนามชัย เมือง สุพรรณบุรี 72000',
        phone: '082-921-9912',
        taxId: '0725567008911',
        footerNote: "ขอบคุณที่แวะมาเติมความหวานที่ Bestie's House",
        footerQrUrl: 'https://www.instagram.com/your_bestie_icream',
        footerQrLabel: 'สแกนติดตามร้านบน Instagram',
      }));
    }
  }

  function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { setMessage('กรุณาเลือกไฟล์รูปภาพ'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      setSettings((current) => ({
        ...current,
        qrSourceType: 'UPLOAD',
        uploadedQrDataUrl: String(reader.result || ''),
        uploadedQrFileName: file.name,
      }));
    };
    reader.readAsDataURL(file);
  }

  async function save() {
    if (!shopCode || !selectedBranch) { setMessage('กรุณาเลือกสาขา'); return; }
    setSaving(true);
    try {
      window.localStorage.setItem(storageKey(shopCode, selectedBranch), JSON.stringify(settings));
      setMessage('บันทึกการตั้งค่ารูปแบบบิลเรียบร้อยแล้ว');
    } catch {
      setMessage('บันทึกไม่สำเร็จ เนื่องจากข้อมูลรูปภาพ QR มีขนาดใหญ่เกินพื้นที่เก็บในเครื่อง');
    } finally { setSaving(false); }
  }

  function reset() {
    setSettings({ ...DEFAULTS });
    setMessage('คืนค่าการตั้งค่าเป็นค่าเริ่มต้นแล้ว');
  }

  async function connectPrinter() {
    if (connectingPrinter) return;
    setConnectingPrinter(true);
    setMessage('กำลังเชื่อมต่อเครื่องพิมพ์ Bluetooth...');
    try {
      const characteristic = await BT58Printer.connect();
      setPrinterCharacteristic(characteristic);
      setSavedPrinter(true);
      setMessage('เชื่อมต่อและบันทึกเครื่องพิมพ์แล้ว ครั้งถัดไปจะลองเชื่อมต่ออัตโนมัติ');
    } catch (error) {
      setPrinterCharacteristic(null);
      setMessage(error instanceof Error ? error.message : 'เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ');
    } finally {
      setConnectingPrinter(false);
    }
  }

  async function forgetPrinter() {
    try {
      await BT58Printer.forgetSavedConnection(printerCharacteristic);
      setPrinterCharacteristic(null);
      setSavedPrinter(false);
      setMessage('ลบการเชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้แล้ว');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ลบการเชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ');
    }
  }

  async function printTestReceipt() {
    if (!printerCharacteristic || printAbortController.current) {
      if (!printerCharacteristic) setMessage('กรุณาเชื่อมต่อเครื่องพิมพ์ Bluetooth ก่อน');
      return;
    }
    const controller = new AbortController();
    printAbortController.current = controller;
    setPrintingTestReceipt(true);
    setMessage('กำลังพิมพ์ใบเสร็จทดสอบ...');
    try {
      let printQrDataUrl = '';
      if (settings.showFooterQr) {
        if (settings.qrSourceType === 'UPLOAD') {
          if (!settings.uploadedQrDataUrl) throw new Error('กรุณาเลือกรูป QR Code ก่อนพิมพ์');
          printQrDataUrl = settings.uploadedQrDataUrl;
        } else {
          printQrDataUrl = await QRCode.toDataURL(
            settings.footerQrUrl || 'https://line.me/R/ti/p/@dailywell',
            { width: 180, margin: 1 },
          );
        }
      }
      const sampleReceipt: ReceiptPrintData = {
        receiptCode: `${settings.receiptPrefix}0042`,
        orderType: 'ทานที่ร้าน (โต๊ะ 3)',
        customerName: 'โต๊ะ 3',
        cashierName: 'ทดสอบ',
        paymentMethod: 'เงินสด',
        items: ITEMS.map((item) => ({
          sku: item.sku,
          name: item.name,
          qty: item.qty,
          unitPrice: item.price,
          note: item.note,
        })),
        subtotal,
        discount,
        discountLabel: 'ส่วนลดสมาชิก Gold (5%)',
        serviceAmount,
        serviceLabel: `ค่าบริการ (${settings.serviceCharge}%)`,
        vatAmount,
        vatLabel: settings.vatMode === 'INCLUDED' ? 'VAT 7% (รวมในราคา)' : 'VAT 7%',
        netTotal: net,
        cashReceived: cash,
        change,
        pointsEarned: Math.floor(net / 25),
      };
      const canvas = await createReceiptCanvas(settings, sampleReceipt, printQrDataUrl);
      await BT58Printer.printCanvas(printerCharacteristic, canvas, controller.signal);
      setMessage('ส่งใบเสร็จทดสอบพร้อมรูปและ QR Code ไปยังเครื่องพิมพ์แล้ว');
    } catch (error) {
      if (BT58Printer.isPrintCancelled(error)) {
        try {
          await BT58Printer.stopPrint(printerCharacteristic);
          setMessage('หยุดพิมพ์แล้ว');
        } catch (stopError) {
          setMessage(stopError instanceof Error ? `หยุดส่งข้อมูลแล้ว แต่เครื่องพิมพ์ไม่รับคำสั่งหยุด: ${stopError.message}` : 'หยุดส่งข้อมูลแล้ว แต่เครื่องพิมพ์ไม่รับคำสั่งหยุด');
        }
        return;
      }
      setPrinterCharacteristic(null);
      setMessage(error instanceof Error ? error.message : 'พิมพ์ทดสอบไม่สำเร็จ กรุณาเชื่อมต่อเครื่องพิมพ์อีกครั้ง');
    } finally {
      if (printAbortController.current === controller) printAbortController.current = null;
      setPrintingTestReceipt(false);
    }
  }

  function stopPrinting() {
    if (!printAbortController.current || printAbortController.current.signal.aborted) return;
    printAbortController.current.abort();
    setMessage('กำลังส่งคำสั่งหยุดพิมพ์...');
  }

  const subtotal = ITEMS.reduce((sum, item) => sum + item.price * item.qty, 0);
  const discount = 13;
  const serviceAmount = (subtotal - discount) * settings.serviceCharge / 100;
  const beforeVat = subtotal - discount + serviceAmount;
  const vatAmount = settings.vatMode === 'INCLUDED'
    ? beforeVat - beforeVat / 1.07
    : settings.vatMode === 'EXCLUDED' ? beforeVat * 0.07 : 0;
  const net = settings.vatMode === 'EXCLUDED' ? beforeVat + vatAmount : beforeVat;
  const cash = Math.ceil(net / 100) * 100;
  const change = cash - net;
  const is58 = settings.paperWidth === '58mm';

  const inputClass = 'mt-1.5 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm outline-none focus:border-[var(--accent)]';
  const toggleClass = 'flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-3 text-sm';

  return (
    <main className="min-h-screen px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--text-secondary)]">ศูนย์ควบคุมระบบ</p>
          <h1 className="mt-1 text-2xl font-semibold">ตั้งค่ารูปแบบบิลและใบเสร็จรับเงิน</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={reset} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold"><RotateCcw className="h-4 w-4" />คืนค่าเริ่มต้น</button>
          <button type="button" onClick={connectPrinter} disabled={connectingPrinter || printingTestReceipt} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold disabled:cursor-wait disabled:opacity-60">
            <Bluetooth className={`h-4 w-4 ${connectingPrinter ? 'animate-pulse' : ''}`} />
            {connectingPrinter ? 'กำลังเชื่อมต่อ...' : printerCharacteristic ? 'เชื่อมต่อแล้ว' : 'เชื่อมต่อและบันทึกเครื่องพิมพ์'}
          </button>
          {savedPrinter && <button type="button" onClick={forgetPrinter} disabled={connectingPrinter || printingTestReceipt} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold text-red-700 disabled:opacity-50"><Trash2 className="h-4 w-4" />ลบเครื่องพิมพ์ที่บันทึก</button>}
          <button type="button" onClick={printTestReceipt} disabled={!printerCharacteristic || connectingPrinter || printingTestReceipt} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50">
            <Printer className={`h-4 w-4 ${printingTestReceipt ? 'animate-pulse' : ''}`} />
            {printingTestReceipt ? 'กำลังพิมพ์...' : 'พิมพ์ทดสอบบิล'}
          </button>
          {printingTestReceipt && <button type="button" onClick={stopPrinting} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold text-red-700"><Square className="h-4 w-4 fill-current" />หยุดพิมพ์</button>}
          <button type="button" onClick={save} disabled={saving} className="dw-primary flex h-11 items-center gap-2 px-5 text-sm font-semibold"><Save className="h-4 w-4" />{saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}</button>
        </div>
      </header>

      {message && <p role="status" className="mt-4 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-4 py-3 text-sm">{message}</p>}

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(340px,5fr)]">
        <div className="space-y-5">
          <section className="dw-card p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-semibold text-[var(--accent)]">โหลดข้อมูลต้นแบบตามร้านค้า</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">เลือกดึงชื่อร้าน ที่อยู่ และเบอร์โทรอัตโนมัติ</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => loadPreset('dailywell')} className="dw-primary h-9 px-3 text-xs font-semibold">Daily Well</button>
                <button type="button" onClick={() => loadPreset('besties')} className="dw-card h-9 px-3 text-xs font-semibold">Bestie’s House</button>
              </div>
            </div>
          </section>

          {branches.length > 1 && (
            <label className="dw-card block p-4 text-sm font-semibold">
              สาขาที่แก้ไข
              <select className={inputClass} value={selectedBranch} onChange={(event) => setSelectedBranch(event.target.value)}>
                {branches.map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code} · {branch.branch_name}</option>)}
              </select>
            </label>
          )}

          <section className="dw-card p-5 sm:p-6">
            <div className="border-b border-[var(--border-soft)] pb-4">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">1 · ขนาดกระดาษและข้อมูลหัวบิล</p>
              <h2 className="mt-1 font-semibold">Header & Paper</h2>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">ขนาดหน้ากว้างกระดาษความร้อน</span>
                <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1">
                  {(['80mm', '58mm'] as PaperWidth[]).map((width) => (
                    <button key={width} type="button" onClick={() => update('paperWidth', width)} className={settings.paperWidth === width ? 'dw-primary h-9 text-xs font-semibold' : 'h-9 rounded-lg text-xs font-semibold'}>
                      {width === '80mm' ? '80 mm (มาตรฐาน)' : '58 mm (พกพา)'}
                    </button>
                  ))}
                </div>
              </div>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">ประเภทหัวเอกสาร
                <select className={inputClass} value={settings.docTitle} onChange={(event) => update('docTitle', event.target.value)}>
                  <option>ใบเสร็จรับเงิน / ใบกำกับภาษีอย่างย่อ</option>
                  <option>ใบเสร็จรับเงิน (RECEIPT)</option>
                  <option>ใบสรุปรายการสั่งซื้อ (ORDER SLIP)</option>
                </select>
              </label>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">ชื่อร้านค้าบนหัวบิล
                <input className={inputClass} value={settings.storeName} onChange={(event) => update('storeName', event.target.value)} />
              </label>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">ชื่อสาขา
                <input className={inputClass} value={settings.branchName} onChange={(event) => update('branchName', event.target.value)} />
              </label>
              <label className="text-xs font-semibold text-[var(--text-secondary)] sm:col-span-2">ที่อยู่ร้านค้า
                <input className={inputClass} value={settings.address} onChange={(event) => update('address', event.target.value)} />
              </label>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">เบอร์โทรศัพท์
                <input className={inputClass} value={settings.phone} onChange={(event) => update('phone', event.target.value)} />
              </label>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">เลขประจำตัวผู้เสียภาษี
                <input className={`${inputClass} font-mono`} value={settings.taxId} onChange={(event) => update('taxId', event.target.value)} />
              </label>
            </div>
            <div className="mt-4 grid gap-2 border-t border-[var(--border-soft)] pt-4 sm:grid-cols-3">
              {([
                ['showLogo', 'แสดงโลโก้ร้าน'],
                ['showTaxId', 'แสดงเลขผู้เสียภาษี'],
                ['showQueueNumber', 'แสดงหมายเลขคิว'],
              ] as const).map(([key, label]) => (
                <label key={key} className={toggleClass}><span>{label}</span><input type="checkbox" checked={settings[key]} onChange={(event) => update(key, event.target.checked)} /></label>
              ))}
            </div>
          </section>

          <section className="dw-card p-5 sm:p-6">
            <div className="border-b border-[var(--border-soft)] pb-4">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">2 · เลขที่ใบเสร็จ ภาษี และรายละเอียดรายการ</p>
              <h2 className="mt-1 font-semibold">Numbering & Tax</h2>
            </div>
            <label className={`${toggleClass} mt-4`}>
              <span>พิมพ์ใบเสร็จอัตโนมัติหลังชำระเงิน</span>
              <input
                type="checkbox"
                aria-label="พิมพ์ใบเสร็จอัตโนมัติหลังชำระเงิน"
                checked={settings.autoPrintAfterPayment}
                onChange={(event) => update('autoPrintAfterPayment', event.target.checked)}
              />
            </label>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">การชำระผ่าน QR จะพิมพ์หลังตรวจสลิปสำเร็จ ต้องเชื่อมต่อเครื่องพิมพ์ในหน้า POS</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">คำนำหน้าเลขที่บิล
                <input className={`${inputClass} font-mono`} value={settings.receiptPrefix} onChange={(event) => update('receiptPrefix', event.target.value)} />
              </label>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">รูปแบบภาษีมูลค่าเพิ่ม
                <select className={inputClass} value={settings.vatMode} onChange={(event) => update('vatMode', event.target.value as VatMode)}>
                  <option value="NONE">ไม่คิด VAT</option>
                  <option value="INCLUDED">ราคารวม VAT 7%</option>
                  <option value="EXCLUDED">บวกเพิ่ม VAT 7%</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-[var(--text-secondary)]">ค่าบริการ (%)
                <input className={inputClass} type="number" min={0} max={20} value={settings.serviceCharge} onChange={(event) => update('serviceCharge', Math.max(0, Math.min(20, Number(event.target.value) || 0)))} />
              </label>
            </div>
            <div className="mt-4 grid gap-2 border-t border-[var(--border-soft)] pt-4 sm:grid-cols-2">
              {([
                ['showCashier', 'แสดงพนักงานแคชเชียร์และประเภทออเดอร์'],
                ['showItemSku', 'แสดงรหัสเมนู (SKU)'],
                ['showItemNotes', 'แสดงหมายเหตุรายเมนู'],
                ['showMemberPoints', 'แสดงสรุปแต้มสะสมสมาชิก'],
              ] as const).map(([key, label]) => (
                <label key={key} className={toggleClass}><span>{label}</span><input type="checkbox" checked={settings[key]} onChange={(event) => update(key, event.target.checked)} /></label>
              ))}
            </div>
          </section>

          <section className="dw-card p-5 sm:p-6">
            <div className="border-b border-[var(--border-soft)] pb-4">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">3 · ข้อความท้ายบิล และ QR Code</p>
              <h2 className="mt-1 font-semibold">Footer & QR Setup</h2>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">ข้อความขอบคุณท้ายใบเสร็จ
                <textarea className="mt-1.5 min-h-24 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm" value={settings.footerNote} onChange={(event) => update('footerNote', event.target.value)} />
              </label>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)]">รหัส Wi-Fi
                  <input className={inputClass} value={settings.wifiInfo} onChange={(event) => update('wifiInfo', event.target.value)} />
                </label>
                <label className={`${toggleClass} mt-3`}><span>เปิดใช้งาน QR Code ท้ายใบเสร็จ</span><input type="checkbox" checked={settings.showFooterQr} onChange={(event) => update('showFooterQr', event.target.checked)} /></label>
              </div>
            </div>
            {settings.showFooterQr && (
              <div className="mt-4 space-y-4 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-semibold">เลือกวิธีเพิ่มรูป QR Code</span>
                  <div className="flex gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1">
                    <button type="button" onClick={() => update('qrSourceType', 'URL')} className={settings.qrSourceType === 'URL' ? 'dw-primary h-8 px-3 text-xs font-semibold' : 'h-8 px-3 text-xs font-semibold'}>สร้างจากลิงก์ URL</button>
                    <button type="button" onClick={() => update('qrSourceType', 'UPLOAD')} className={settings.qrSourceType === 'UPLOAD' ? 'dw-primary h-8 px-3 text-xs font-semibold' : 'h-8 px-3 text-xs font-semibold'}>อัปโหลดรูปภาพ</button>
                  </div>
                </div>
                {settings.qrSourceType === 'URL' ? (
                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">ลิงก์ปลายทาง
                    <input className={inputClass} type="url" value={settings.footerQrUrl} onChange={(event) => update('footerQrUrl', event.target.value)} />
                  </label>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => fileInput.current?.click()} className="dw-primary flex h-10 items-center gap-2 px-4 text-xs font-semibold"><Upload className="h-4 w-4" />เลือกไฟล์รูป QR</button>
                    <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleUpload} />
                    <span className="text-xs text-[var(--text-secondary)]">{settings.uploadedQrFileName ? `ไฟล์ที่เลือก: ${settings.uploadedQrFileName}` : 'ยังไม่ได้เลือกไฟล์รูปภาพ'}</span>
                    {settings.uploadedQrFileName && <button type="button" className="text-xs font-semibold text-red-600" onClick={() => setSettings((current) => ({ ...current, uploadedQrDataUrl: '', uploadedQrFileName: '' }))}>ลบรูป</button>}
                  </div>
                )}
                <label className="block text-xs font-semibold text-[var(--text-secondary)]">ข้อความคำอธิบายใต้ QR Code
                  <input className={inputClass} value={settings.footerQrLabel} onChange={(event) => update('footerQrLabel', event.target.value)} />
                </label>
              </div>
            )}
          </section>
        </div>

        <aside className="xl:sticky xl:top-5">
          <div className="dw-card flex items-center justify-between px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-semibold"><span className="h-2 w-2 rounded-full bg-emerald-500" />ตัวอย่างใบเสร็จจริง</span>
            <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-semibold">กระดาษ {settings.paperWidth}</span>
          </div>
          <div className="mt-4 overflow-x-auto rounded-[var(--radius-card)] border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-6">
            <article
              data-bill-print
              className="mx-auto min-h-[360px] bg-white px-5 py-6 text-[11px] text-stone-800 shadow-[0_14px_34px_-10px_rgba(27,67,50,.16)]"
              style={{ width: is58 ? 255 : 340, fontFamily: 'JetBrains Mono, monospace' }}
            >
              {settings.showQueueNumber && <div className="mb-3 border-b border-dashed border-stone-400 pb-3 text-center"><p className="text-[9px] tracking-widest text-stone-500">QUEUE NO.</p><p className="text-3xl font-bold leading-none">A-018</p></div>}
              <div className="border-b border-dashed border-stone-400 pb-3 text-center">
                {settings.showLogo && <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-xl bg-stone-900 text-sm font-bold text-white">DW</div>}
                <p className="text-base font-bold">{settings.storeName}</p>
                {settings.branchName && <p className="font-semibold">{settings.branchName}</p>}
                {settings.address && <p className="mt-1 text-[10px]">{settings.address}</p>}
                {settings.phone && <p className="text-[10px]">โทร: {settings.phone}</p>}
                {settings.showTaxId && settings.taxId && <p className="text-[10px]">TAX ID: {settings.taxId}</p>}
              </div>
              <div className="border-b border-dashed border-stone-400 py-3">
                <p className="text-center font-bold">{settings.docTitle}</p>
                <div className="mt-1 flex justify-between text-[9px]"><span>เลขที่: {settings.receiptPrefix}0042</span><span>10/12/2026 18:30</span></div>
                {settings.showCashier && <div className="mt-1 flex justify-between text-[9px]"><span>ประเภท: ทานที่ร้าน (โต๊ะ 3)</span><span>แคชเชียร์: กัญญา</span></div>}
              </div>
              <div className="space-y-2 border-b border-dashed border-stone-400 py-3">
                {ITEMS.map((item) => (
                  <div key={item.sku}>
                    <div className="flex justify-between gap-2 font-bold"><span>{settings.showItemSku && `[${item.sku}] `}{item.name}</span><span>{money(item.price * item.qty)}</span></div>
                    <div className="flex justify-between text-[9px] text-stone-600"><span>{item.qty} x {money(item.price)}</span>{settings.showItemNotes && item.note && <span>*{item.note}</span>}</div>
                  </div>
                ))}
              </div>
              <div className="space-y-1 border-b border-dashed border-stone-400 py-3">
                <div className="flex justify-between"><span>รวมรายการ (3 ชิ้น)</span><span>{money(subtotal)}</span></div>
                <div className="flex justify-between"><span>ส่วนลดสมาชิก Gold (5%)</span><span>-{money(discount)}</span></div>
                {settings.serviceCharge > 0 && <div className="flex justify-between"><span>ค่าบริการ ({settings.serviceCharge}%)</span><span>{money(serviceAmount)}</span></div>}
                {settings.vatMode !== 'NONE' && <div className="flex justify-between text-[9px]"><span>{settings.vatMode === 'INCLUDED' ? 'ภาษีมูลค่าเพิ่ม (รวมในราคา)' : 'ภาษีมูลค่าเพิ่ม (VAT 7%)'}</span><span>{money(vatAmount)}</span></div>}
                <div className="mt-1 flex justify-between border-t border-stone-300 pt-2 text-base font-bold"><span>ยอดสุทธิ</span><span>฿{money(net)}</span></div>
                <div className="flex justify-between text-[9px]"><span>ชำระโดย: เงินสด</span><span>รับเงิน: {money(cash)}</span></div>
                <div className="flex justify-between text-[9px]"><span>เงินทอน</span><span>{money(change)}</span></div>
              </div>
              {settings.showMemberPoints && (
                <div className="border-b border-dashed border-stone-400 py-2 text-[9px]"><p className="font-bold">สมาชิก: คุณพิมพ์ชนก (081-234-5678)</p><div className="mt-0.5 flex justify-between"><span>แต้มที่ได้รับ: +{Math.floor(net / 25)} แต้ม</span><span>คงเหลือ: {320 + Math.floor(net / 25)} แต้ม</span></div></div>
              )}
              <div className="pt-3 text-center">
                {settings.footerNote && <p className="whitespace-pre-line text-[9px] font-semibold">{settings.footerNote}</p>}
                {settings.wifiInfo && <p className="mt-2 inline-block rounded border border-stone-300 px-2 py-1 text-[9px]">Wi-Fi: {settings.wifiInfo}</p>}
                {settings.showFooterQr && qrDataUrl && <div className="mt-2 flex flex-col items-center"><img src={qrDataUrl} alt="QR Code ท้ายใบเสร็จ" className="h-24 w-24 rounded-lg border border-stone-300 bg-white p-1 object-contain" /><p className="mt-1 max-w-[230px] text-[9px]">{settings.footerQrLabel}</p></div>}
              </div>
            </article>
          </div>
          <p className="mt-3 text-center text-xs text-[var(--text-secondary)]">ตัวอย่างจำลองการพิมพ์บนเครื่องพิมพ์ความร้อน 58 mm / 80 mm</p>
        </aside>
      </div>
    </main>
  );
}
