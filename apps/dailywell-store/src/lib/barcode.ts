export async function scanBarcode(): Promise<string> {
  if (!('BarcodeDetector' in window)) {
    throw new Error('Barcode scanning ไม่รองรับในเบราว์เซอร์นี้');
  }

  const BarcodeDetectorConstructor = (window as unknown as {
    BarcodeDetector: new (options: { formats: string[] }) => {
      detect(source: MediaStreamTrack): Promise<Array<{ rawValue: string }>>;
    };
  }).BarcodeDetector;

  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  const track = stream.getVideoTracks()[0];
  const detector = new BarcodeDetectorConstructor({ formats: ['qr_code', 'ean_13', 'code_128'] });
  const detected = await detector.detect(track);
  stream.getTracks().forEach((item) => item.stop());

  if (!detected.length) throw new Error('ไม่พบบาร์โค้ด');
  return detected[0].rawValue;
}
