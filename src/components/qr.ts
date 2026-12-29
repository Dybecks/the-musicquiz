import qrcode from 'qrcode-generator';

/** The white edge a camera needs around the code, in modules. */
export const QUIET = 4;

/** A QR code as one SVG path, a unit square per dark module, with its quiet zone. */
export function qrPath(text: string): { size: number; path: string } {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.isDark(y, x)) continue;
      // One rectangle for a run of dark modules.
      let end = x;
      while (end + 1 < n && qr.isDark(y, end + 1)) end++;
      path += `M${x + QUIET} ${y + QUIET}h${end - x + 1}v1h-${end - x + 1}z`;
      x = end;
    }
  }
  return { size: n + 2 * QUIET, path };
}
