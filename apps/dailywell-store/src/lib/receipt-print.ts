import QRCode from 'qrcode';

export type ReceiptSettings = {
  autoPrintAfterPayment?: boolean;
  docTitle?: string;
  storeName?: string;
  branchName?: string;
  address?: string;
  phone?: string;
  taxId?: string;
  showLogo?: boolean;
  showTaxId?: boolean;
  showQueueNumber?: boolean;
  receiptPrefix?: string;
  showCashier?: boolean;
  showItemSku?: boolean;
  showItemNotes?: boolean;
  showMemberPoints?: boolean;
  footerNote?: string;
  wifiInfo?: string;
  showFooterQr?: boolean;
  qrSourceType?: 'URL' | 'UPLOAD';
  footerQrUrl?: string;
  uploadedQrDataUrl?: string;
  footerQrLabel?: string;
};

export type ReceiptPrintData = {
  receiptCode: string;
  orderType: string;
  customerName: string;
  cashierName: string;
  paymentMethod: string;
  items: Array<{
    sku?: string;
    name: string;
    qty: number;
    unitPrice: number;
    note?: string;
  }>;
  subtotal: number;
  discount: number;
  discountLabel: string;
  serviceAmount?: number;
  serviceLabel?: string;
  vatAmount?: number;
  vatLabel?: string;
  netTotal: number;
  cashReceived?: number | null;
  change?: number | null;
  pointsEarned?: number;
};

export function receiptSettingsStorageKey(shopCode: string, branchCode: string) {
  return `dailywell-bill-settings:${shopCode}:${branchCode}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getString(value: Record<string, unknown>, key: string) {
  return typeof value[key] === 'string' ? value[key] : undefined;
}

function getBoolean(value: Record<string, unknown>, key: string) {
  return typeof value[key] === 'boolean' ? value[key] : undefined;
}

export function loadReceiptSettings(shopCode: string, branchCode: string): ReceiptSettings {
  const raw = window.localStorage.getItem(receiptSettingsStorageKey(shopCode, branchCode));
  if (!raw) return { autoPrintAfterPayment: false };

  const value: unknown = JSON.parse(raw);
  if (!isRecord(value)) throw new Error('รูปแบบการตั้งค่าใบเสร็จไม่ถูกต้อง');

  return {
    autoPrintAfterPayment: getBoolean(value, 'autoPrintAfterPayment') ?? false,
    docTitle: getString(value, 'docTitle'),
    storeName: getString(value, 'storeName'),
    branchName: getString(value, 'branchName'),
    address: getString(value, 'address'),
    phone: getString(value, 'phone'),
    taxId: getString(value, 'taxId'),
    showLogo: getBoolean(value, 'showLogo'),
    showTaxId: getBoolean(value, 'showTaxId'),
    showQueueNumber: getBoolean(value, 'showQueueNumber'),
    receiptPrefix: getString(value, 'receiptPrefix'),
    showCashier: getBoolean(value, 'showCashier'),
    showItemSku: getBoolean(value, 'showItemSku'),
    showItemNotes: getBoolean(value, 'showItemNotes'),
    showMemberPoints: getBoolean(value, 'showMemberPoints'),
    footerNote: getString(value, 'footerNote'),
    wifiInfo: getString(value, 'wifiInfo'),
    showFooterQr: getBoolean(value, 'showFooterQr'),
    qrSourceType: value.qrSourceType === 'UPLOAD' ? 'UPLOAD' : value.qrSourceType === 'URL' ? 'URL' : undefined,
    footerQrUrl: getString(value, 'footerQrUrl'),
    uploadedQrDataUrl: getString(value, 'uploadedQrDataUrl'),
    footerQrLabel: getString(value, 'footerQrLabel'),
  };
}

function money(value: number) {
  return value.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function wrapPrintText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  for (const rawLine of text.split('\n')) {
    let line = '';
    const segments = typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(rawLine), (part) => part.segment)
      : Array.from(rawLine);
    for (const segment of segments) {
      const next = line + segment;
      if (line && context.measureText(next).width > maxWidth) {
        lines.push(line);
        line = segment;
      } else {
        line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}

function loadPrintImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('โหลดภาพ QR Code สำหรับพิมพ์ไม่สำเร็จ'));
    image.src = src;
  });
}

async function getFooterQr(settings: ReceiptSettings) {
  if (!settings.showFooterQr) return '';
  if (settings.qrSourceType === 'UPLOAD') {
    if (!settings.uploadedQrDataUrl) throw new Error('กรุณาเลือกรูป QR Code ก่อนพิมพ์');
    return settings.uploadedQrDataUrl;
  }
  return QRCode.toDataURL(settings.footerQrUrl || 'https://line.me/R/ti/p/@dailywell', { width: 180, margin: 1 });
}

export async function createReceiptCanvas(settings: ReceiptSettings, receipt: ReceiptPrintData, providedQrDataUrl?: string) {
  await document.fonts.ready;
  const qrDataUrl = providedQrDataUrl ?? await getFooterQr(settings);
  const canvas = document.createElement('canvas');
  const width = 384;
  const margin = 4;
  const bottomMargin = 60;
  canvas.width = width;
  canvas.height = 4096;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('ไม่สามารถสร้างภาพใบเสร็จสำหรับพิมพ์ได้');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, canvas.height);
  context.fillStyle = '#000';
  context.textBaseline = 'top';

  let y = margin;
  const drawText = (text: string, font: string, align: CanvasTextAlign = 'left', lineHeight = 34) => {
    context.font = font;
    context.textAlign = align;
    const lines = wrapPrintText(context, text, width - margin * 2);
    const x = align === 'center' ? width / 2 : align === 'right' ? width - margin : margin;
    for (const line of lines) {
      context.fillText(line, x, y);
      y += lineHeight;
    }
  };
  const drawRow = (label: string, value: string, font = '24px sans-serif', lineHeight = 34) => {
    context.font = font;
    context.textAlign = 'left';
    const valueWidth = context.measureText(value).width;
    const labelLines = wrapPrintText(context, label, width - margin * 2 - valueWidth - 8);
    labelLines.forEach((line, index) => {
      context.textAlign = 'left';
      context.fillText(line, margin, y);
      if (index === 0) {
        context.textAlign = 'right';
        context.fillText(value, width - margin, y);
      }
      y += lineHeight;
    });
  };
  const drawRule = () => {
    context.fillRect(margin, y + 4, width - margin * 2, 1);
    y += 20;
  };

  if (settings.showQueueNumber) {
    drawText('QUEUE NO.', '24px sans-serif', 'center', 34);
    drawText(receipt.receiptCode, 'bold 38px sans-serif', 'center', 48);
    drawRule();
  }
  if (settings.showLogo) {
    context.fillStyle = '#000';
    context.fillRect((width - 56) / 2, y, 56, 56);
    context.fillStyle = '#fff';
    context.font = 'bold 24px sans-serif';
    context.textAlign = 'center';
    context.fillText('DW', width / 2, y + 16);
    context.fillStyle = '#000';
    y += 64;
  }
  drawText(settings.storeName || 'Daily Well', 'bold 40px sans-serif', 'center', 52);
  if (settings.branchName) drawText(settings.branchName, 'bold 24px sans-serif', 'center', 34);
  if (settings.address) drawText(settings.address, '24px sans-serif', 'center', 32);
  if (settings.phone) drawText(`โทร: ${settings.phone}`, '24px sans-serif', 'center', 32);
  if (settings.showTaxId && settings.taxId) drawText(`TAX ID: ${settings.taxId}`, '24px sans-serif', 'center', 32);
  drawRule();

  drawText(settings.docTitle || 'ใบเสร็จรับเงิน', 'bold 24px sans-serif', 'center', 34);
  drawRow(`เลขที่: ${receipt.receiptCode}`, new Date().toLocaleString('th-TH'), '24px sans-serif', 34);
  if (settings.showCashier) {
    drawText(`ประเภท: ${receipt.orderType}`, '24px sans-serif', 'left', 34);
    drawText(`ลูกค้า: ${receipt.customerName}`, '24px sans-serif', 'left', 34);
    drawText(`แคชเชียร์: ${receipt.cashierName || '-'}`, '24px sans-serif', 'left', 34);
  }
  drawRule();

  for (const item of receipt.items) {
    const itemName = `${settings.showItemSku && item.sku ? `[${item.sku}] ` : ''}${item.name}`;
    drawRow(itemName, money(item.unitPrice * item.qty), 'bold 28px sans-serif', 38);
    drawText(`${item.qty} x ${money(item.unitPrice)}`, '24px sans-serif', 'left', 32);
    if (settings.showItemNotes && item.note) drawText(`*${item.note}`, '24px sans-serif', 'left', 32);
    y += 16;
  }
  drawRule();

  drawRow(`รวมรายการ (${receipt.items.reduce((sum, item) => sum + item.qty, 0)} ชิ้น)`, money(receipt.subtotal));
  if (receipt.discount > 0) drawRow(receipt.discountLabel, `-${money(receipt.discount)}`);
  if (receipt.serviceAmount && receipt.serviceAmount > 0) {
    drawRow(receipt.serviceLabel || 'ค่าบริการ', money(receipt.serviceAmount));
  }
  if (receipt.vatAmount && receipt.vatAmount > 0) {
    drawRow(receipt.vatLabel || 'VAT 7%', money(receipt.vatAmount), '24px sans-serif', 34);
  }
  drawRow('ยอดสุทธิ', `฿${money(receipt.netTotal)}`, 'bold 30px sans-serif', 40);
  drawRow(`ชำระโดย ${receipt.paymentMethod}`, money(receipt.netTotal), '24px sans-serif', 34);
  if (receipt.cashReceived !== null && receipt.cashReceived !== undefined) {
    drawRow('รับเงิน', money(receipt.cashReceived), '24px sans-serif', 34);
  }
  if (receipt.change !== null && receipt.change !== undefined) {
    drawRow('เงินทอน', money(receipt.change), '24px sans-serif', 34);
  }

  if (settings.showMemberPoints && receipt.pointsEarned !== undefined) {
    drawRule();
    drawText(`สมาชิก: ได้รับ ${receipt.pointsEarned} แต้ม`, '24px sans-serif', 'center', 34);
  }
  drawRule();
  if (settings.footerNote) drawText(settings.footerNote, 'bold 24px sans-serif', 'center', 34);
  if (settings.wifiInfo) drawText(`Wi-Fi: ${settings.wifiInfo}`, '24px sans-serif', 'center', 34);
  if (settings.showFooterQr && qrDataUrl) {
    const qrImage = await loadPrintImage(qrDataUrl);
    const qrSize = 112;
    context.drawImage(qrImage, (width - qrSize) / 2, y, qrSize, qrSize);
    y += qrSize + 8;
    drawText(settings.footerQrLabel || '', '24px sans-serif', 'center', 32);
  }

  const height = Math.ceil(y + bottomMargin);
  const content = context.getImageData(0, 0, width, height);
  canvas.height = height;
  canvas.getContext('2d')?.putImageData(content, 0, 0);
  return canvas;
}
