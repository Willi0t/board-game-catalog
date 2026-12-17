import qrcode from 'qrcode-generator';

export interface QrMatrix {
  /** Modules per side, without the quiet zone. */
  size: number;
  /** An SVG path of the dark modules, one unit per module. */
  path: string;
}

/**
 * Modules per side above which a printed code of about 3.5 cm gets hard to
 * scan (version 10).
 */
export const denseQrSize = 57;

/**
 * The QR code of an ASCII text such as a URL, with medium error correction,
 * or `null` when the text is too long for any QR code.
 */
export function makeQr(text: string): QrMatrix | null {
  const code = qrcode(0, 'M');
  try {
    code.addData(text, 'Byte');
    code.make();
  } catch {
    return null;
  }
  const size = code.getModuleCount();
  let path = '';
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size;) {
      if (!code.isDark(row, col)) {
        col++;
        continue;
      }
      // A run of dark modules is one rectangle.
      let end = col + 1;
      while (end < size && code.isDark(row, end)) end++;
      path += `M${col} ${row}h${end - col}v1h${col - end}z`;
      col = end;
    }
  return { size, path };
}
