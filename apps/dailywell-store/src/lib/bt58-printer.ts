type BluetoothCharacteristic = {
  service?: BluetoothService;
  properties?: { writeWithoutResponse: boolean };
  writeValue(value: Uint8Array): Promise<void>;
  writeValueWithoutResponse?(value: Uint8Array): Promise<void>;
};

type BluetoothDevice = {
  id: string;
  name?: string;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
  gatt?: {
    connected?: boolean;
    connect(): Promise<BluetoothServer>;
    disconnect(): void;
  };
};

type BluetoothServer = {
  getPrimaryService(service: string): Promise<BluetoothService>;
};

type BluetoothService = {
  device: BluetoothDevice;
  getCharacteristic(characteristic: string): Promise<BluetoothCharacteristic>;
};

type BluetoothApi = {
  requestDevice(options: unknown): Promise<BluetoothDevice>;
  getDevices?: () => Promise<BluetoothDevice[]>;
};

const SAVED_PRINTER_ID_KEY = 'dailywell-saved-printer-id';
const SAVED_PRINTER_NAME_KEY = 'dailywell-saved-printer-name';
const RASTER_BAND_HEIGHT = 128;
const WRITE_WITHOUT_RESPONSE_DELAY_MS = 10;

export class BT58Printer {
  private static connectedCharacteristic: BluetoothCharacteristic | null = null;
  private static reconnectPromise: Promise<BluetoothCharacteristic | null> | null = null;

  static hasSavedConnection() {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(SAVED_PRINTER_ID_KEY));
  }

  static getSavedPrinterName() {
    return this.getSavedPrinterDetails()?.name ?? null;
  }

  static getSavedPrinterDetails() {
    if (typeof localStorage === 'undefined') return null;
    const id = localStorage.getItem(SAVED_PRINTER_ID_KEY);
    if (!id) return null;
    return {
      name: localStorage.getItem(SAVED_PRINTER_NAME_KEY) || 'Bluetooth printer',
    };
  }

  static async connect() {
    if (!('bluetooth' in navigator)) throw new Error('Web Bluetooth ไม่รองรับในอุปกรณ์นี้');
    const bluetooth = (navigator as unknown as { bluetooth: BluetoothApi }).bluetooth;
    const device = await bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ['0000ff00-0000-1000-8000-00805f9b34fb'],
    });
    const characteristic = await this.connectDevice(device);
    localStorage.setItem(SAVED_PRINTER_ID_KEY, device.id);
    localStorage.setItem(SAVED_PRINTER_NAME_KEY, device.name || 'Bluetooth printer');
    this.connectedCharacteristic = characteristic;
    return characteristic;
  }

  static reconnectSaved() {
    const activeCharacteristic = this.connectedCharacteristic;
    if (activeCharacteristic?.service?.device.gatt?.connected) return Promise.resolve(activeCharacteristic);
    if (this.reconnectPromise) return this.reconnectPromise;

    const reconnectPromise = this.connectSavedDevice();
    const sharedPromise = reconnectPromise.finally(() => {
      if (this.reconnectPromise === sharedPromise) this.reconnectPromise = null;
    });
    this.reconnectPromise = sharedPromise;
    return sharedPromise;
  }

  private static async connectSavedDevice() {
    const savedDeviceId = typeof localStorage === 'undefined' ? '' : localStorage.getItem(SAVED_PRINTER_ID_KEY);
    if (!savedDeviceId) return null;
    const cachedDevice = this.connectedCharacteristic?.service?.device;
    if (cachedDevice?.id === savedDeviceId) {
      const characteristic = await this.connectDevice(cachedDevice);
      if (typeof localStorage !== 'undefined' && localStorage.getItem(SAVED_PRINTER_ID_KEY) !== savedDeviceId) {
        cachedDevice.gatt?.disconnect();
        return null;
      }
      this.connectedCharacteristic = characteristic;
      return characteristic;
    }
    if (!('bluetooth' in navigator)) return null;
    const bluetooth = (navigator as unknown as { bluetooth: BluetoothApi }).bluetooth;
    if (!bluetooth.getDevices) return null;
    const devices = await bluetooth.getDevices();
    const device = devices.find((candidate) => candidate.id === savedDeviceId);
    if (!device) return null;
    const characteristic = await this.connectDevice(device);
    if (typeof localStorage !== 'undefined' && localStorage.getItem(SAVED_PRINTER_ID_KEY) !== savedDeviceId) {
      device.gatt?.disconnect();
      return null;
    }
    this.connectedCharacteristic = characteristic;
    return characteristic;
  }

  static forgetSavedConnection(characteristic?: BluetoothCharacteristic | null) {
    const savedDeviceId = typeof localStorage === 'undefined' ? '' : localStorage.getItem(SAVED_PRINTER_ID_KEY);
    const activeCharacteristic = characteristic ?? this.connectedCharacteristic;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SAVED_PRINTER_ID_KEY);
      localStorage.removeItem(SAVED_PRINTER_NAME_KEY);
    }
    this.connectedCharacteristic = null;
    this.reconnectPromise = null;
    const connectedDevice = activeCharacteristic?.service?.device;
    if (connectedDevice && (!savedDeviceId || connectedDevice.id === savedDeviceId)) {
      connectedDevice.gatt?.disconnect();
    }
  }

  static invalidateConnection(characteristic?: BluetoothCharacteristic | null) {
    const activeCharacteristic = characteristic ?? this.connectedCharacteristic;
    if (!characteristic || this.connectedCharacteristic === characteristic) {
      this.connectedCharacteristic = null;
    }
    activeCharacteristic?.service?.device.gatt?.disconnect();
  }

  private static async connectDevice(device: BluetoothDevice) {
    const server = await device.gatt?.connect();
    if (!server) throw new Error('เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ');

    const service = await server.getPrimaryService('0000ff00-0000-1000-8000-00805f9b34fb');
    return service.getCharacteristic('0000ff02-0000-1000-8000-00805f9b34fb');
  }

  static isPrintCancelled(error: unknown) {
    return error instanceof Error && error.name === 'AbortError';
  }

  static async stopPrint(characteristic: BluetoothCharacteristic) {
    await characteristic.writeValue(new Uint8Array([0x18]));
  }

  static async printText(characteristic: BluetoothCharacteristic, text: string, signal?: AbortSignal) {
    this.throwIfPrintCancelled(signal);
    if (/[^\x00-\x7F]/.test(text)) {
      await this.printTextAsRaster(characteristic, text, signal);
      return;
    }

    const init = new Uint8Array([0x1b, 0x40]);
    await characteristic.writeValue(init);

    const bytes = new TextEncoder().encode(text);
    await this.writeInChunks(characteristic, bytes, signal);
  }

  static async printCanvas(characteristic: BluetoothCharacteristic, canvas: HTMLCanvasElement, signal?: AbortSignal) {
    this.throwIfPrintCancelled(signal);
    if (canvas.width !== 384) throw new Error('ภาพสำหรับเครื่องพิมพ์ JK-5802H ต้องกว้าง 384 dots');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('ไม่สามารถอ่านภาพสำหรับพิมพ์ได้');

    const widthDots = canvas.width;
    const bytesPerRow = widthDots / 8;
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const raster = new Uint8Array(bytesPerRow * canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      this.throwIfPrintCancelled(signal);
      for (let x = 0; x < widthDots; x++) {
        const pixel = (y * widthDots + x) * 4;
        const luminance = image.data[pixel] * 0.299 + image.data[pixel + 1] * 0.587 + image.data[pixel + 2] * 0.114;
        if (image.data[pixel + 3] > 0 && luminance < 192) {
          raster[y * bytesPerRow + Math.floor(x / 8)] |= 0x80 >> (x % 8);
        }
      }
    }

    await characteristic.writeValue(new Uint8Array([0x1b, 0x40]));
    for (let y = 0; y < canvas.height; y += RASTER_BAND_HEIGHT) {
      this.throwIfPrintCancelled(signal);
      const bandHeight = Math.min(RASTER_BAND_HEIGHT, canvas.height - y);
      await characteristic.writeValue(new Uint8Array([
        0x1d, 0x76, 0x30, 0x00,
        bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
        bandHeight & 0xff, (bandHeight >> 8) & 0xff,
      ]));
      const start = y * bytesPerRow;
      const end = start + bandHeight * bytesPerRow;
      await this.writeInChunks(characteristic, raster.subarray(start, end));
    }
    this.throwIfPrintCancelled(signal);
    await characteristic.writeValue(new Uint8Array([0x1b, 0x64, 0x01]));
  }

  private static async printTextAsRaster(characteristic: BluetoothCharacteristic, text: string, signal?: AbortSignal) {
    await document.fonts.ready;
    this.throwIfPrintCancelled(signal);

    const widthDots = 384;
    const margin = 4;
    const fontSize = 22;
    const lineHeight = 28;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('ไม่สามารถสร้างภาพสำหรับพิมพ์ภาษาไทยได้');
    context.font = `${fontSize}px sans-serif`;

    const lines: string[] = [];
    for (const rawLine of text.replace(/\n+$/, '').split('\n')) {
      let line = '';
      const characters = typeof Intl.Segmenter === 'function'
        ? Array.from(new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(rawLine), (part) => part.segment)
        : Array.from(rawLine);
      for (const character of characters) {
        const next = line + character;
        if (line && context.measureText(next).width > widthDots - margin * 2) {
          lines.push(line);
          line = character;
        } else {
          line = next;
        }
      }
      lines.push(line);
    }

    canvas.width = widthDots;
    canvas.height = Math.max(lineHeight, margin * 2 + lines.length * lineHeight);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#000';
    context.font = `${fontSize}px sans-serif`;
    context.textBaseline = 'top';
    context.textAlign = 'center';
    lines.forEach((line, index) => context.fillText(line, widthDots / 2, margin + index * lineHeight));
    await this.printCanvas(characteristic, canvas, signal);
  }

  private static async writeInChunks(characteristic: BluetoothCharacteristic, bytes: Uint8Array, signal?: AbortSignal) {
    let offset = 0;
    let chunkSize = 180;
    let writeWithoutResponse = characteristic.properties?.writeWithoutResponse === true
      && typeof characteristic.writeValueWithoutResponse === 'function';
    while (offset < bytes.length) {
      this.throwIfPrintCancelled(signal);
      const chunk = bytes.slice(offset, offset + chunkSize);
      try {
        if (writeWithoutResponse && characteristic.writeValueWithoutResponse) {
          await characteristic.writeValueWithoutResponse(chunk);
          this.throwIfPrintCancelled(signal);
          await new Promise<void>((resolve) => setTimeout(resolve, WRITE_WITHOUT_RESPONSE_DELAY_MS));
        } else {
          await characteristic.writeValue(chunk);
          this.throwIfPrintCancelled(signal);
        }
        offset += chunk.length;
      } catch (error) {
        this.throwIfPrintCancelled(signal);
        if (chunkSize > 20) {
          chunkSize = 20;
          continue;
        }
        if (writeWithoutResponse) {
          writeWithoutResponse = false;
          chunkSize = 180;
          continue;
        }
        throw error;
      }
    }
  }

  private static throwIfPrintCancelled(signal?: AbortSignal) {
    if (!signal?.aborted) return;
    const error = new Error('ยกเลิกการพิมพ์แล้ว');
    error.name = 'AbortError';
    throw error;
  }
}
