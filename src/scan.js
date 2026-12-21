// Leitura de código de barras (ISBN) com a câmara — funciona no Safari do iPhone.
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

let controls = null;

export async function startBarcode(videoEl, onIsbn) {
  stopBarcode();
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]);
  const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
  let last = '';
  controls = await reader.decodeFromConstraints(
    { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } },
    videoEl,
    (result) => {
      if (!result) return;
      const text = result.getText();
      // ISBN começa por 978 ou 979
      if (/^97[89]\d{10}$/.test(text) && text !== last) {
        last = text;
        onIsbn(text);
        setTimeout(() => { last = ''; }, 3000);
      }
    },
  );
  return controls;
}

export function stopBarcode() {
  try { controls?.stop(); } catch { /* já parado */ }
  controls = null;
}
