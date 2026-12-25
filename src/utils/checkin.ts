export function readStallQr(raw: string, vendorId: string): string | null {
  try {
    const qr = JSON.parse(raw);
    return qr?.vendorId === vendorId &&
      (!qr.platform || qr.platform === 'Snackit') &&
      typeof qr.token === 'string' &&
      qr.token.trim().length > 0 &&
      qr.token.length <= 256
      ? qr.token.trim()
      : null;
  } catch {
    return null;
  }
}
