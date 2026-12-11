import { afterEach, describe, expect, it, vi } from 'vitest';
import { BT58Printer } from './bt58-printer';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function stubCanvas() {
  const context = {
    font: '',
    fillStyle: '',
    textBaseline: '',
    measureText: vi.fn(() => ({ width: 10 })),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    getImageData: vi.fn((_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    })),
  } as unknown as CanvasRenderingContext2D;
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => context),
  } as unknown as HTMLCanvasElement;
  vi.stubGlobal('document', {
    fonts: { ready: Promise.resolve() },
    createElement: vi.fn(() => canvas),
  });
  return { canvas, context };
}

function stubPrinterBluetooth() {
  const store = new Map<string, string>();
  const storage = {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { store.set(key, value); }),
    removeItem: vi.fn((key: string) => { store.delete(key); }),
  };
  let server: { getPrimaryService: () => Promise<{ getCharacteristic: () => Promise<{ writeValue: () => Promise<void> }> }> };
  let connected = false;
  const device = {
    id: 'jk-5802h-id',
    name: 'JK-5802H',
    gatt: {
      connect: vi.fn(async () => {
        connected = true;
        return server;
      }),
      disconnect: vi.fn(() => { connected = false; }),
      get connected() { return connected; },
    },
  };
  const characteristic = { service: { device }, writeValue: vi.fn(async () => {}) };
  const service = {
    device,
    getCharacteristic: vi.fn(async () => characteristic),
  };
  server = { getPrimaryService: vi.fn(async () => service) };
  const bluetooth = {
    requestDevice: vi.fn(async () => device),
    getDevices: vi.fn(async () => [device]),
  };
  vi.stubGlobal('navigator', { bluetooth });
  vi.stubGlobal('localStorage', storage);
  return { bluetooth, device, storage };
}

describe('BT58Printer.printText', () => {
  it('sends ASCII as text', async () => {
    const writes: Uint8Array[] = [];
    const characteristic = {
      writeValue: vi.fn(async (value: Uint8Array) => { writes.push(value); }),
    };

    await BT58Printer.printText(characteristic, 'DAILYWELL\n');

    expect(writes[0]).toEqual(new Uint8Array([0x1b, 0x40]));
    expect(writes[1]).toEqual(new TextEncoder().encode('DAILYWELL\n'));
  });

  it('prints Thai as a 384-dot raster image for a 58mm printer', async () => {
    const writes: Uint8Array[] = [];
    const characteristic = {
      writeValue: vi.fn(async (value: Uint8Array) => { writes.push(value); }),
    };
    const { canvas, context } = stubCanvas();

    await BT58Printer.printText(characteristic, 'ไทย\n');

    expect(canvas.width).toBe(384);
    expect(context.textAlign).toBe('center');
    expect(context.fillText).toHaveBeenCalledWith('ไทย', 192, 4);
    expect(writes[0]).toEqual(new Uint8Array([0x1b, 0x40]));
    expect(writes[1]).toEqual(new Uint8Array([0x1d, 0x76, 0x30, 0x00, 48, 0, 36, 0]));
    expect(writes.at(-1)).toEqual(new Uint8Array([0x1b, 0x64, 0x01]));
    expect(writes.slice(2, -1).every((chunk) => chunk.length <= 180)).toBe(true);
    expect(writes.slice(2, -1).length).toBeLessThan(30);
  });

  it('falls back to 20-byte writes if larger Bluetooth packets are rejected', async () => {
    stubCanvas();
    const writes: Uint8Array[] = [];
    const characteristic = {
      writeValue: vi.fn(async (value: Uint8Array) => {
        if (value.length > 20) throw new Error('packet too large');
        writes.push(value);
      }),
    };

    await BT58Printer.printText(characteristic, 'ไทย\n');

    expect(writes.slice(2, -1).every((chunk) => chunk.length <= 20)).toBe(true);
    expect(writes.at(-1)).toEqual(new Uint8Array([0x1b, 0x64, 0x01]));
  });

  it('uses Bluetooth write-without-response when the printer supports it', async () => {
    stubCanvas();
    const writes: Uint8Array[] = [];
    const fastWrites: Uint8Array[] = [];
    const characteristic = {
      properties: { writeWithoutResponse: true },
      writeValue: vi.fn(async (value: Uint8Array) => { writes.push(value); }),
      writeValueWithoutResponse: vi.fn(async (value: Uint8Array) => { fastWrites.push(value); }),
    };

    await BT58Printer.printText(characteristic, 'ไทย\n');

    expect(fastWrites.length).toBeGreaterThan(0);
    expect(fastWrites.every((chunk) => chunk.length <= 180)).toBe(true);
    expect(writes).toHaveLength(3);
  });

  it('sends tall rasters in paced bands to avoid overwhelming the printer buffer', async () => {
    vi.useFakeTimers();
    const writes: Uint8Array[] = [];
    const fastWrites: Uint8Array[] = [];
    const { canvas } = stubCanvas();
    canvas.width = 384;
    canvas.height = 260;
    const characteristic = {
      properties: { writeWithoutResponse: true },
      writeValue: vi.fn(async (value: Uint8Array) => { writes.push(value); }),
      writeValueWithoutResponse: vi.fn(async (value: Uint8Array) => { fastWrites.push(value); }),
    };
    const timerSpy = vi.spyOn(globalThis, 'setTimeout');

    const printing = BT58Printer.printCanvas(characteristic, canvas);
    await vi.runAllTimersAsync();
    await printing;

    const bands = writes.filter((value) => value.length === 8 && value[0] === 0x1d);
    expect(bands.map((header) => header[6] | (header[7] << 8))).toEqual([128, 128, 4]);
    expect(fastWrites.every((chunk) => chunk.length <= 180)).toBe(true);
    expect(timerSpy).toHaveBeenCalledTimes(fastWrites.length);
    expect(timerSpy.mock.calls.every(([, delay]) => delay === 10)).toBe(true);
    expect(writes.at(-1)).toEqual(new Uint8Array([0x1b, 0x64, 0x01]));
  });

  it('stops raster printing between complete bands and sends the printer cancel command', async () => {
    vi.useFakeTimers();
    const writes: Uint8Array[] = [];
    const fastWrites: Uint8Array[] = [];
    const { canvas } = stubCanvas();
    canvas.width = 384;
    canvas.height = 260;
    const controller = new AbortController();
    const characteristic = {
      properties: { writeWithoutResponse: true },
      writeValue: vi.fn(async (value: Uint8Array) => { writes.push(value); }),
      writeValueWithoutResponse: vi.fn(async (value: Uint8Array) => {
        fastWrites.push(value);
        controller.abort();
      }),
    };

    const printing = BT58Printer.printCanvas(characteristic, canvas, controller.signal);
    const cancelled = printing.catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    expect(await cancelled).toMatchObject({ name: 'AbortError' });
    await BT58Printer.stopPrint(characteristic);

    const bands = writes.filter((value) => value.length === 8 && value[0] === 0x1d);
    expect(bands.map((header) => header[6] | (header[7] << 8))).toEqual([128]);
    expect(fastWrites).toHaveLength(Math.ceil((128 * 48) / 180));
    expect(writes.at(-1)).toEqual(new Uint8Array([0x18]));
  });

  it('saves the selected printer, reconnects to it automatically, and can forget it', async () => {
    const { bluetooth, device, storage } = stubPrinterBluetooth();

    const selected = await BT58Printer.connect();
    expect(selected).toBeTruthy();
    expect(storage.setItem).toHaveBeenCalledWith('dailywell-saved-printer-id', 'jk-5802h-id');
    expect(storage.setItem).toHaveBeenCalledWith('dailywell-saved-printer-name', 'JK-5802H');
    expect(BT58Printer.getSavedPrinterName()).toBe('JK-5802H');
    expect(BT58Printer.getSavedPrinterDetails()).toEqual({ name: 'JK-5802H' });

    const reconnected = await BT58Printer.reconnectSaved();
    expect(reconnected).toBe(selected);
    expect(bluetooth.getDevices).not.toHaveBeenCalled();
    expect(bluetooth.requestDevice).toHaveBeenCalledOnce();

    await BT58Printer.forgetSavedConnection(reconnected);
    expect(storage.getItem('dailywell-saved-printer-id')).toBeNull();
    expect(storage.getItem('dailywell-saved-printer-name')).toBeNull();
    expect(BT58Printer.getSavedPrinterDetails()).toBeNull();
    expect(device.gatt.disconnect).toHaveBeenCalledOnce();

    storage.setItem('dailywell-saved-printer-id', device.id);
    const firstReconnect = BT58Printer.reconnectSaved();
    const sharedReconnect = BT58Printer.reconnectSaved();
    expect(sharedReconnect).toBe(firstReconnect);
    const savedReconnect = await firstReconnect;
    expect(savedReconnect).toBeTruthy();
    expect(bluetooth.getDevices).toHaveBeenCalledOnce();
    expect(device.gatt.connect).toHaveBeenCalledTimes(2);
    BT58Printer.forgetSavedConnection();
    expect(device.gatt.disconnect).toHaveBeenCalledTimes(2);
  });

  it('reconnects the cached device even when the browser has no getDevices API', async () => {
    const { bluetooth, device } = stubPrinterBluetooth();
    await BT58Printer.connect();
    device.gatt.disconnect();
    Object.defineProperty(bluetooth, 'getDevices', { value: undefined });

    const characteristic = await BT58Printer.reconnectSaved();

    expect(characteristic).toBeTruthy();
    expect(device.gatt.connect).toHaveBeenCalledTimes(2);
    BT58Printer.forgetSavedConnection(characteristic);
  });

  it('invalidates a lost connection without removing the saved printer', async () => {
    const { device, storage } = stubPrinterBluetooth();
    const characteristic = await BT58Printer.connect();

    BT58Printer.invalidateConnection(characteristic);

    expect(device.gatt.disconnect).toHaveBeenCalledOnce();
    expect(storage.getItem('dailywell-saved-printer-id')).toBe(device.id);
    expect(await BT58Printer.reconnectSaved()).toBeTruthy();
    expect(device.gatt.connect).toHaveBeenCalledTimes(2);
  });
});
