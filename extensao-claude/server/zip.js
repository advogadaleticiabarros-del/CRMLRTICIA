/**
 * Abre o .zip do kit de protocolo (11/12/2026), sem dependência: o kit do CRM sai do JSZip
 * com DEFLATE (ou sem compressão), sem ZIP64. Lê o diretório central e descompacta cada
 * arquivo com o zlib do Node. Testes: tests/protocoloPeloClaude.test.mjs.
 */
import { inflateRawSync } from 'node:zlib';

export function lerZip(buf) {
  const b = Buffer.from(buf);
  // Fim do diretório central: assinatura 0x06054b50, nos últimos 64 KB.
  let fim = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
  if (fim < 0) throw new Error('O kit não é um .zip válido.');
  const total = b.readUInt16LE(fim + 10);
  let p = b.readUInt32LE(fim + 16);
  const arquivos = [];
  for (let n = 0; n < total; n++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('O .zip do kit está corrompido.');
    const metodo = b.readUInt16LE(p + 10);
    const tamanho = b.readUInt32LE(p + 20);
    const lenNome = b.readUInt16LE(p + 28), lenExtra = b.readUInt16LE(p + 30), lenComent = b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const nome = b.subarray(p + 46, p + 46 + lenNome).toString('utf8');
    p += 46 + lenNome + lenExtra + lenComent;
    if (nome.endsWith('/')) continue; // pasta
    const inicio = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const bruto = b.subarray(inicio, inicio + tamanho);
    const dados = metodo === 0 ? Buffer.from(bruto) : metodo === 8 ? inflateRawSync(bruto) : null;
    if (!dados) throw new Error(`Compressão não suportada no arquivo ${nome}.`);
    arquivos.push({ nome, dados });
  }
  return arquivos;
}
