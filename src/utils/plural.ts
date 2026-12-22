// Plural para textos que a pessoa lê (tela, WhatsApp, relatório). Mesma regra de public/texto.js.
// plural(3, 'processo(s) novo(s)') → "3 processos novos"; plural(1, 'ação(ões)') → "1 ação".
export function plural(n: number | string | null | undefined, texto: string, opcoes?: { semNumero?: boolean }): string {
  const q = Number(n) || 0;
  const varios = q !== 1;
  const frase = String(texto).replace(/([A-Za-zÀ-ú-]+?)\((s|es|ões|is|eis)\)/g, (_m, base: string, fim: string) => {
    if (!varios) return base;
    if (fim === 'ões') return base.replace(/ão$/, '') + 'ões';
    if (fim === 'eis') return base.replace(/il$/, '') + 'eis';
    if (fim === 'is') return /mail$/i.test(base) ? base + 's' : base.replace(/l$/, '') + 'is';
    if (fim === 'es') return base.replace(/ês$/, 'es') + 'es';
    return base + 's';
  });
  return opcoes?.semNumero ? frase : `${q} ${frase}`;
}
