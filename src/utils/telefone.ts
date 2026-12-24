/**
 * Telefone → pessoa (23/12/2026, varredura). O CRM comparava só os 8 últimos dígitos
 * (o final é o mesmo com ou sem o 9º dígito), e em ~30 lugares, cada um com a sua
 * cópia. Com dois clientes de DDD diferente e final igual, a conversa do WhatsApp e os
 * documentos iam para a ficha do outro. Aqui fica a regra única: final igual E DDD
 * igual; ficha sem DDD vale só se for a única com aquele final; DDD diferente não liga.
 * Testes: tests/telefoneMesmaPessoa.test.mjs.
 */

export interface PartesTelefone { ddd: string | null; fim8: string }

/** "5527999990001", "(27) 99999-0001" ou "27 9999-0001" → { ddd: '27', fim8: '99990001' }. */
export function partesDoTelefone(tel: unknown): PartesTelefone | null {
  let d = String(tel ?? '').replace(/\D/g, '');
  if (d.length < 8) return null;
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  const fim8 = d.slice(-8);
  const resto = d.slice(0, -8);              // DDD + (9º dígito)
  const ddd = resto.length >= 2 ? resto.slice(0, 2) : null;
  return { ddd, fim8 };
}

/** Os 8 últimos dígitos (para o filtro no banco: LIKE '%final'). */
export function fim8(tel: unknown): string {
  return partesDoTelefone(tel)?.fim8 ?? '';
}

/**
 * Entre as fichas que têm o mesmo final, qual é a desta pessoa. Devolve null quando
 * não dá para ter certeza (ninguém, DDD diferente ou mais de uma possível).
 */
export function escolherPorTelefone<T extends { id: number; phone: string | null }>(tel: unknown, candidatos: T[]): number | null {
  const alvo = partesDoTelefone(tel);
  if (!alvo) return null;
  const mesmoFinal = candidatos
    .map((c) => ({ id: c.id, p: partesDoTelefone(c.phone) }))
    .filter((c) => c.p && c.p.fim8 === alvo.fim8);
  if (!mesmoFinal.length) return null;
  if (alvo.ddd) {
    const mesmoDdd = mesmoFinal.filter((c) => c.p!.ddd === alvo.ddd);
    if (mesmoDdd.length === 1) return mesmoDdd[0].id;
    // Mesmo número completo em duas fichas = a mesma pessoa duplicada: fica a mais antiga.
    if (mesmoDdd.length > 1) return Math.min(...mesmoDdd.map((c) => c.id));
    const semDdd = mesmoFinal.filter((c) => !c.p!.ddd);
    return mesmoFinal.length === 1 && semDdd.length === 1 ? semDdd[0].id : null;
  }
  return mesmoFinal.length === 1 ? mesmoFinal[0].id : null;
}
