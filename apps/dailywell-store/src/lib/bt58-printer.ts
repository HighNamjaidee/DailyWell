type BluetoothCharacteristic = {
  writeValue(value: Uint8Array): Promise<void>;
};

type BluetoothService = {
  getCharacteristic(characteristic: string): Promise<BluetoothCharacteristic>;
};

export class BT58Printer {
  static async connect() {
    if (!('bluetooth' in navigator)) throw new Error('Web Bluetooth ไม่รองรับในอุปกรณ์นี้');

    const bluetooth = (navigator as unknown as {
      bluetooth: {
        requestDevice(options: unknown): Promise<{ gatt?: { connect(): Promise<{ getPrimaryService(service: string): Promise<BluetoothService> }> } }>;
      };
    }).bluetooth;

    const device = await bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ['0000ff00-0000-1000-8000-00805f9b34fb'],
    });

    const server = await device.gatt?.connect();
    if (!server) throw new Error('เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ');

    const service = await server.getPrimaryService('0000ff00-0000-1000-8000-00805f9b34fb');
    const characteristic = await service.getCharacteristic('0000ff02-0000-1000-8000-00805f9b34fb');
    return characteristic;
  }

  static async printText(characteristic: BluetoothCharacteristic, text: string) {
    const init = new Uint8Array([0x1b, 0x40]);
    await characteristic.writeValue(init);

    const encoder = new TextEncoder();
    const bytes = encoder.encode(text);
    for (let offset = 0; offset < bytes.length; offset += 20) {
      await characteristic.writeValue(bytes.slice(offset, offset + 20));
    }
  }
}
