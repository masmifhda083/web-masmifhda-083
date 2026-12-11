// Shared PPDB helpers for frontend and API, so both sides agree on the
// canonical academic year and registration code format.

/** "2027-2028" or "2027/2028" -> "2027/2028"; anything else -> "". */
export function normalisasiTahun(value?: string): string {
  const match = value?.trim().match(/^(20\d{2})[/-](20\d{2})$/);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) return '';
  return `${match[1]}/${match[2]}`;
}

/** Registration codes never contain spaces and are always uppercase. */
export function normalisasiKode(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}
