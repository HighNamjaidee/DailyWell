'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Bluetooth, CircleAlert, CircleCheck, Printer, RefreshCw, Square, Trash2 } from 'lucide-react';
import { getSession } from '@/lib/api';
import { BT58Printer } from '@/lib/bt58-printer';

type PrinterCharacteristic = Awaited<ReturnType<typeof BT58Printer.connect>>;

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

function subscribeToHydration() {
  return () => {};
}

function getHydrationSnapshot() {
  return true;
}

function getServerHydrationSnapshot() {
  return false;
}

export default function DeviceSettingsPage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const sessionReady = useSyncExternalStore(subscribeToHydration, getHydrationSnapshot, getServerHydrationSnapshot);
  const [printerCharacteristic, setPrinterCharacteristic] = useState<PrinterCharacteristic | null>(null);
  const [printerDetails, setPrinterDetails] = useState<ReturnType<typeof BT58Printer.getSavedPrinterDetails>>(null);
  const [hasSavedPrinter, setHasSavedPrinter] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [message, setMessage] = useState('');
  const autoConnectAttempted = useRef(false);
  const printAbortController = useRef<AbortController | null>(null);

  useEffect(() => {
    const device = printerCharacteristic?.service?.device;
    if (!device?.addEventListener) return;
    const onDisconnected = () => {
      setPrinterCharacteristic(null);
      setMessage('เครื่องพิมพ์ตัดการเชื่อมต่อแล้ว');
    };
    device.addEventListener('gattserverdisconnected', onDisconnected);
    return () => device.removeEventListener?.('gattserverdisconnected', onDisconnected);
  }, [printerCharacteristic]);

  useEffect(() => {
    if (!sessionReady) return;
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role)) {
      router.replace('/backoffice');
    }
  }, [router, session, sessionReady]);

  useEffect(() => {
    if (!sessionReady || !session || !['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role) || autoConnectAttempted.current) return;
    autoConnectAttempted.current = true;
    const hasSavedPrinter = BT58Printer.hasSavedConnection();
    setHasSavedPrinter(hasSavedPrinter);
    setPrinterDetails(BT58Printer.getSavedPrinterDetails());
    if (!hasSavedPrinter) {
      return;
    }

    Promise.resolve()
      .then(() => {
        setConnecting(true);
        return BT58Printer.reconnectSaved();
      })
      .then((characteristic) => {
        setPrinterCharacteristic(characteristic);
        setMessage(characteristic
          ? 'เชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้อัตโนมัติแล้ว'
          : 'ไม่พบเครื่องพิมพ์ที่บันทึกไว้ กรุณาเปิดเครื่องหรือเลือกเชื่อมต่อใหม่');
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? `เชื่อมต่ออัตโนมัติไม่สำเร็จ: ${error.message}` : 'เชื่อมต่ออัตโนมัติไม่สำเร็จ');
      })
      .finally(() => setConnecting(false));
  }, [session, sessionReady]);

  async function connectPrinter() {
    if (connecting || printing) return;
    setConnecting(true);
    setMessage('เลือกเครื่องพิมพ์ Bluetooth เพื่อเชื่อมต่อและบันทึก...');
    try {
      const characteristic = await BT58Printer.connect();
      setPrinterCharacteristic(characteristic);
      setHasSavedPrinter(true);
      setPrinterDetails(BT58Printer.getSavedPrinterDetails());
      setMessage('บันทึกเครื่องพิมพ์แล้ว ครั้งถัดไปจะลองเชื่อมต่ออัตโนมัติ');
    } catch (error) {
      setPrinterCharacteristic(null);
      setMessage(error instanceof Error ? error.message : 'เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ');
    } finally {
      setConnecting(false);
    }
  }

  async function reconnectPrinter() {
    if (connecting || printing) return;
    setConnecting(true);
    setMessage('กำลังเชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้...');
    try {
      const characteristic = await BT58Printer.reconnectSaved();
      setPrinterCharacteristic(characteristic);
      setMessage(characteristic ? 'เชื่อมต่อเครื่องพิมพ์แล้ว' : 'ไม่พบอุปกรณ์ที่อนุญาตไว้ กรุณาเลือกเชื่อมต่อใหม่');
    } catch (error) {
      setMessage(error instanceof Error ? `เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ: ${error.message}` : 'เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ');
    } finally {
      setConnecting(false);
    }
  }

  async function forgetPrinter() {
    try {
      BT58Printer.forgetSavedConnection(printerCharacteristic);
      setPrinterCharacteristic(null);
      setPrinterDetails(null);
      setHasSavedPrinter(false);
      setMessage('ลบเครื่องพิมพ์ที่บันทึกไว้แล้ว');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ลบเครื่องพิมพ์ไม่สำเร็จ');
    }
  }

  async function printTest() {
    if (!printerCharacteristic || printAbortController.current) return;
    const controller = new AbortController();
    printAbortController.current = controller;
    setPrinting(true);
    setMessage('กำลังพิมพ์ทดสอบ...');
    try {
      await BT58Printer.printText(printerCharacteristic, 'DAILYWELL\nPRINTER READY\n', controller.signal);
      setMessage('พิมพ์ทดสอบสำเร็จ');
    } catch (error) {
      if (BT58Printer.isPrintCancelled(error)) {
        try {
          await BT58Printer.stopPrint(printerCharacteristic);
          setMessage('หยุดพิมพ์แล้ว');
        } catch (stopError) {
          setMessage(stopError instanceof Error ? `ส่งคำสั่งหยุดพิมพ์ไม่สำเร็จ: ${stopError.message}` : 'ส่งคำสั่งหยุดพิมพ์ไม่สำเร็จ');
        }
        return;
      }
      setPrinterCharacteristic(null);
      setMessage(error instanceof Error ? error.message : 'พิมพ์ทดสอบไม่สำเร็จ');
    } finally {
      if (printAbortController.current === controller) printAbortController.current = null;
      setPrinting(false);
    }
  }

  function stopPrinting() {
    if (!printAbortController.current || printAbortController.current.signal.aborted) return;
    printAbortController.current.abort();
    setMessage('กำลังหยุดพิมพ์...');
  }

  const displayedMessage = message || (sessionReady && !hasSavedPrinter
    ? 'ยังไม่มีเครื่องพิมพ์ที่บันทึกไว้ เลือกเชื่อมต่อเพื่อบันทึกอุปกรณ์'
    : '');

  if (!sessionReady || !session || !['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role)) return null;

  return (
    <main className="mx-auto min-h-screen max-w-4xl px-5 py-6 md:px-10 md:py-10">
      <header>
        <p className="text-sm font-semibold text-[var(--text-secondary)]">ศูนย์ควบคุมระบบ</p>
        <h1 className="mt-1 text-2xl font-semibold">อุปกรณ์และการเชื่อมต่อ</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">ตั้งค่าเครื่องพิมพ์สำหรับใช้งานใน POS และใบเสร็จ</p>
      </header>

      <section className="dw-card mt-6 space-y-5 p-5 md:p-6">
        <div className="flex items-start gap-3">
          {printerCharacteristic && !connecting
            ? <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            : <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />}
          <div>
            <h2 className="font-semibold">
              {connecting ? 'กำลังเชื่อมต่อเครื่องพิมพ์...' : printerCharacteristic ? 'เชื่อมต่อแล้ว พร้อมพิมพ์' : hasSavedPrinter ? 'บันทึกเครื่องพิมพ์แล้ว แต่ยังไม่ได้เชื่อมต่อ' : 'ยังไม่มีเครื่องพิมพ์ที่บันทึก'}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              สถานะการบันทึก: {hasSavedPrinter ? 'บันทึกไว้สำหรับเชื่อมต่ออัตโนมัติ' : 'ยังไม่ได้บันทึก'}
            </p>
          </div>
        </div>

        <dl className="grid gap-3 rounded-xl bg-[var(--bg-subtle)] p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[var(--text-secondary)]">ชื่อเครื่องพิมพ์</dt>
            <dd className="mt-1 font-semibold">{printerDetails?.name ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">การเชื่อมต่อ</dt>
            <dd className="mt-1 font-semibold">Bluetooth Low Energy</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[var(--text-secondary)]">รูปแบบพิมพ์</dt>
            <dd className="mt-1 font-semibold">ESC/POS Raster · 384 dots · กระดาษ 58 mm</dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={connectPrinter} disabled={connecting || printing} className="dw-primary flex h-11 items-center gap-2 px-4 text-sm font-semibold disabled:opacity-50">
            <Bluetooth className={`h-4 w-4 ${connecting ? 'animate-pulse' : ''}`} />
            {connecting ? 'กำลังเชื่อมต่อ...' : 'เลือกและบันทึกเครื่องพิมพ์'}
          </button>
          {hasSavedPrinter && <button type="button" onClick={reconnectPrinter} disabled={connecting || printing} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold disabled:opacity-50">
            <RefreshCw className="h-4 w-4" />เชื่อมต่อเครื่องที่บันทึก
          </button>}
          <button type="button" onClick={printTest} disabled={!printerCharacteristic || connecting || printing} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold disabled:opacity-50">
            <Printer className="h-4 w-4" />พิมพ์ทดสอบ
          </button>
          {printing && <button type="button" onClick={stopPrinting} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold text-red-700">
            <Square className="h-4 w-4 fill-current" />หยุดพิมพ์
          </button>}
          {hasSavedPrinter && <button type="button" onClick={forgetPrinter} disabled={connecting || printing} className="dw-card flex h-11 items-center gap-2 px-4 text-sm font-semibold text-red-700 disabled:opacity-50">
            <Trash2 className="h-4 w-4" />ลบเครื่องพิมพ์ที่บันทึก
          </button>}
        </div>

        {displayedMessage && <p role="status" className="rounded-lg bg-[var(--bg-subtle)] p-3 text-sm text-[var(--text-secondary)]">{displayedMessage}</p>}
      </section>

      <p className="mt-4 text-sm leading-6 text-[var(--text-secondary)]">
        เชื่อมต่อและอนุญาตเครื่องพิมพ์ครั้งแรกเพียงครั้งเดียว ระบบจะบันทึกอุปกรณ์และลองเชื่อมต่อให้อัตโนมัติเมื่อเปิด POS หรือหน้าตั้งค่าบิล
      </p>
    </main>
  );
}
