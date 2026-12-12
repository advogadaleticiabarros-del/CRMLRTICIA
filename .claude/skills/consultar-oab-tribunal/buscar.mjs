#!/usr/bin/env node
// Busca no DJEN (comunicaapi.pje.jus.br, público, sem login) todas as publicações
// com a OAB informada, por tribunal, e agrupa por processo: grau, classe, órgão,
// partes intimadas, 1ª e última publicação e o trecho da última.
//
// Uso: node .claude/skills/consultar-oab-tribunal/buscar.mjs --tribunais TRT17,TST [--oab 39948] [--uf ES] [--saida arquivo.json]
// Só lê. Não grava nada no CRM.

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]]] : acc), [])
);
const OAB = String(args.oab || '39948').replace(/\D/g, '');
const UF = String(args.uf || 'ES').toUpperCase();
const TRIBUNAIS = String(args.tribunais || 'TRT17').split(',').map((t) => t.trim().toUpperCase()).filter(Boolean);
const BASE = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const limpa = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const cnj = (n) => `${n.slice(0, 7)}-${n.slice(7, 9)}.${n.slice(9, 13)}.${n[13]}.${n.slice(14, 16)}.${n.slice(16)}`;

async function pagina(trib, p) {
  const url = `${BASE}?numeroOab=${OAB}&ufOab=${UF}&siglaTribunal=${trib}&pagina=${p}&itensPorPagina=100`;
  for (let t = 0; t < 4; t++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(90000) });
      if (r.ok) return await r.json();
      console.error(`HTTP ${r.status} em ${trib} p${p}`);
    } catch (e) { console.error(`falha ${trib} p${p}: ${e.message}`); }
    await espera(5000 * (t + 1));
  }
  throw new Error(`DJEN não respondeu (${trib}, página ${p})`);
}

const processos = new Map();
for (const trib of TRIBUNAIS) {
  let total = 0;
  for (let p = 1; ; p++) {
    const d = await pagina(trib, p);
    const itens = d.items || [];
    total = d.count;
    for (const it of itens) {
      const n = it.numero_processo;
      const pr = processos.get(n) || { numero: cnj(n), tribunal: new Set(), graus: new Set(), classes: new Set(), orgaos: new Set(), intimados: new Set(), pubs: [] };
      pr.tribunal.add(trib);
      pr.graus.add((/instancia=(\d)/.exec(it.link || '') || [])[1] || '?');
      if (it.nomeClasse) pr.classes.add(it.nomeClasse);
      if (it.nomeOrgao) pr.orgaos.add(it.nomeOrgao);
      for (const dd of it.destinatarios || []) if (dd.nome) pr.intimados.add(dd.nome.trim());
      pr.pubs.push({ data: it.data_disponibilizacao, orgao: it.nomeOrgao, tipo: it.tipoDocumento, texto: limpa(it.texto) });
      processos.set(n, pr);
    }
    if (itens.length < 100) break;
    await espera(1000);
  }
  console.error(`${trib}: ${total} publicações`);
}

const lista = [...processos.values()].map((p) => {
  p.pubs.sort((a, b) => a.data.localeCompare(b.data));
  const ult = p.pubs[p.pubs.length - 1];
  return {
    numero: p.numero,
    tribunal: [...p.tribunal].join(','),
    graus: [...p.graus].sort().join(','), // 1 = vara, 2 = TRT (turma/recurso), 3 = TST
    classes: [...p.classes],
    orgaos: [...p.orgaos],
    intimados: [...p.intimados].sort(),
    publicacoes: p.pubs.length,
    primeira: p.pubs[0].data,
    ultima: ult.data,
    ultimoTrecho: ult.texto.slice(0, 400),
  };
}).sort((a, b) => b.ultima.localeCompare(a.ultima));

if (args.saida) (await import('node:fs')).writeFileSync(args.saida, JSON.stringify(lista, null, 1));
console.log(`${lista.length} processos (OAB ${OAB}/${UF} em ${TRIBUNAIS.join(', ')})`);
for (const r of lista) {
  console.log(`${r.numero} | ${r.tribunal} | grau ${r.graus} | ${r.publicacoes} pub | ${r.primeira} a ${r.ultima} | ${r.classes.join('; ')} | ${r.intimados.join(', ')}`);
}
