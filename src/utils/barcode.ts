// ISO/IEC 15417 Code 128B Barcode Encoder (pure vector, zero DOM dependency)
// Each entry represents alternating bar & space widths (in module units).
// Patterns 0..105 have 6 elements (3 bars, 3 spaces) summing to 11 modules.
// Pattern 106 (Stop) has 7 elements (4 bars, 3 spaces) summing to 13 modules.
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', // 0-9
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', // 10-19
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', // 20-29
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 30-39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', // 40-49
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', // 50-59
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', // 60-69
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 70-79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', // 80-89
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', // 90-99
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'                                // 100-106
];

const START_CODE_B = 104;
const STOP_CODE = 106;

export interface BarcodeBar {
  x: number;     // module offset from left (including quiet zone)
  width: number; // width in modules
}

export interface EncodedBarcode {
  value: string;
  bars: BarcodeBar[];
  totalModules: number;
}

/**
 * Encodes an ASCII string into scannable Code 128B vector bar coordinates.
 * Non-printable ASCII characters are stripped/sanitized automatically.
 */
export function encodeCode128B(rawValue: string, quietZoneModules = 10): EncodedBarcode {
  const sanitized = (rawValue || '')
    .trim()
    .split('')
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code <= 126;
    })
    .join('') || '8991001000501';

  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < sanitized.length; i++) {
    const val = sanitized.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const bars: BarcodeBar[] = [];
  let cursor = quietZoneModules;

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let j = 0; j < pattern.length; j++) {
      const w = Number(pattern[j]);
      if (j % 2 === 0) {
        // Even index = black bar
        bars.push({ x: cursor, width: w });
      }
      cursor += w;
    }
  }

  return {
    value: sanitized,
    bars,
    totalModules: cursor + quietZoneModules,
  };
}

/**
 * Renders a crisp inline SVG markup string of the Code 128B barcode.
 */
export function renderBarcodeSvgString(rawValue: string, heightPx = 48): string {
  const encoded = encodeCode128B(rawValue, 8);
  const rects = encoded.bars
    .map((b) => `<rect x="${b.x}" y="0" width="${b.width}" height="${heightPx}" fill="#000000" />`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${encoded.totalModules} ${heightPx}" preserveAspectRatio="none" style="width:100%;height:${heightPx}px;display:block;background:#ffffff">${rects}</svg>`;
}
