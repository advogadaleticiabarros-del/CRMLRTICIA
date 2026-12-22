// Regras de escrita da tela (22/12/2026). Carregado antes do app.js; funções globais.
// Nenhuma tela escreve "processo(s)": usa plural(n, 'processo(s) novo(s)').

// "3 processos novos" / "1 processo novo". O texto marca as palavras que variam:
// (s), (es), ão(ões), il(eis), l(is). { semNumero: true } devolve só as palavras.
function plural(n, texto, opcoes) {
  const q = Number(n) || 0;
  const varios = q !== 1;
  const frase = String(texto).replace(/([A-Za-zÀ-ú-]+?)\((s|es|ões|is|eis)\)/g, (_, base, fim) => {
    if (!varios) return base;
    if (fim === 'ões') return base.replace(/ão$/, '') + 'ões';
    if (fim === 'eis') return base.replace(/il$/, '') + 'eis';
    if (fim === 'is') return /mail$/i.test(base) ? base + 's' : base.replace(/l$/, '') + 'is';
    if (fim === 'es') return base.replace(/ês$/, 'es') + 'es';
    return base + 's';
  });
  return opcoes && opcoes.semNumero ? frase : `${q} ${frase}`;
}

// Nome de pessoa em CAIXA ALTA (como vem do tribunal) vira nome próprio.
// Empresas (S.A., Ltda, Banco...) e siglas de uma palavra ficam como vieram.
const PARTICULAS_NOME = new Set(['da', 'das', 'de', 'do', 'dos', 'e', 'di', 'du']);
function nomePessoa(nome) {
  const s = String(nome || '').trim();
  if (!s) return '';
  if (/(?<!\p{L})(s\.?\s?a\.?|ltda|me|eireli|banco|bank|cia|financeira|seguradora|inss|uni[aã]o|estado|munic[ií]pio)(?!\p{L})/iu.test(s)) return s;
  if (!/\s/.test(s) && s === s.toUpperCase()) return s; // sigla
  const tudoMaiusculo = s === s.toUpperCase();
  return s.split(/\s+/).map((p, i) => {
    const min = p.toLocaleLowerCase('pt-BR');
    if (i > 0 && PARTICULAS_NOME.has(min)) return min;
    // Nome digitado em caixa mista fica como a pessoa escreveu (siglas, "II", "McDonald").
    if (!tudoMaiusculo) return p;
    return min.replace(/(^|[-'])(\p{L})/gu, (m, sep, l) => sep + l.toLocaleUpperCase('pt-BR'));
  }).join(' ');
}

// CPF (11 dígitos) e CNPJ (14) com pontuação; qualquer outra coisa como veio.
function docFormatado(doc) {
  const s = String(doc || '').trim();
  const d = s.replace(/\D/g, '');
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return s;
}

// Telefone brasileiro: "(28) 99979-5448". Estrangeiro fica como veio.
function telefoneFormatado(tel) {
  const s = String(tel || '').trim();
  if (s.startsWith('+') && !s.startsWith('+55')) return s;
  let d = s.replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return s;
}
