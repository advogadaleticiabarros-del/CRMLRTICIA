/**
 * Número único do processo (CNJ, Res. 65/2008): NNNNNNN-DD.AAAA.J.TR.OOOO.
 * DD = 98 - (NNNNNNN AAAA J TR OOOO 00 mod 97). Pega número digitado errado
 * (em 12/2026, 3 demandas dativas tinham "8.20"/"8.04" no lugar de "8.08" ou o dígito trocado).
 */
export function cnjValido(numero: string | null | undefined): boolean {
  const d = String(numero ?? '').replace(/\D/g, '');
  if (d.length !== 20) return false;
  const resto = BigInt(d.slice(0, 7) + d.slice(9) + '00') % 97n;
  return Number(98n - resto) === Number(d.slice(7, 9));
}

/** 20 dígitos → 0000000-00.0000.0.00.0000 */
export function formatarCnj(numero: string): string {
  const d = String(numero ?? '').replace(/\D/g, '');
  return d.length === 20 ? `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}` : numero;
}
