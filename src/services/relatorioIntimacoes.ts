/**
 * Relatório diário de intimações (pedido da Dra., 13/11/2026: "por que as
 * atualizações dos processos não chegam dessa forma para mim? De fácil
 * entendimento, com prazo correto e me dando a data final?").
 *
 * Reescrito em 10/12/2026 (Jessica: "o mais bem estruturado possível, sem cara
 * de IA, inclusive os anexos"): português direto, sem emojis e sem rótulos em
 * caixa alta; o que vence primeiro vem primeiro; vara sem repetição, número do
 * processo sempre formatado e nomes padronizados.
 *
 * Monta, a partir das publicações do DJEN já analisadas (`prazoIntimacao.ts`):
 * - e-mail (HTML): números do dia, agenda dos próximos dias e cada publicação
 *   separada em Prazos, Audiências, Ler com atenção e Só acompanhar;
 * - texto curto para o WhatsApp da equipe;
 * - planilha CSV (uma linha por publicação, colunas em português simples);
 * - PDF do relatório (mesma ordem do e-mail) e PDF do recorte (texto completo).
 *
 * Só montagem: sem banco e sem envio (ver `relatorioIntimacoesJob.ts`).
 */
import PDFDocument from 'pdfkit';
import { layout } from './EmailService';
import type { AnalisePrazo } from './prazoIntimacao';
import { ehDiaUtil } from '../utils/prazoUtil';
import { extrairAudiencia, type AudienciaExtraida } from './audienciaDetectada';
import { isCompanyName } from './djen';

export interface ItemRelatorio {
  movementId: number;
  numero: string;
  tribunal: string | null;
  orgao: string | null;
  classe: string | null;
  tipo: string | null;
  poloAtivo: string[];
  poloPassivo: string[];
  /** Cliente do CRM ligado ao processo, quando houver. */
  cliente: string | null;
  link: string | null;
  texto: string;
  /** "O que aconteceu": resumo da IA, quando houver. */
  resumo: string | null;
  analise: AnalisePrazo;
  /** Audiência desta publicação já registrada na agenda do CRM (audiencias_detectadas). */
  audienciaNaAgenda?: boolean;
  /** Processo no CRM: o e-mail ganha o botão "Abrir o processo no CRM". */
  processId?: number | null;
  /** Veio só pela busca do nome (OAB errada ou sem OAB): o motivo, para conferir. */
  achadoPorNome?: string | null;
}

/** Publicação com o nome da Dra., sem a OAB dela, em processo que não está no CRM (djen_achados_nome). */
export interface ParaConferir {
  numero: string; tribunal: string | null; orgao: string | null; tipo: string | null;
  disponibilizacao: string | null; advogado: string; motivo: string; link: string | null;
}

export interface RelatorioIntimacoes {
  assunto: string;
  dataReferencia: string;
  oab: string;
  itens: ItemRelatorio[];
  totais: { publicacoes: number; processos: number; prazos: number; revisao: number; semPrazo: number; audiencias: number };
  html: string;
  texto: string;
  csv: string;
  /** Publicações com o nome da Dra. fora do CRM (vão no e-mail e no PDF). */
  paraConferir: ParaConferir[];
  /** Base dos links "Abrir o processo no CRM". */
  urlCrm: string;
}

// ── Peças comuns ─────────────────────────────────────────────────────────────
const NAVY = '#1f3047';
const CINZA = '#5f6b7a';
const CINZA_CLARO = '#8a94a3';
const LINHA = '#e6e1d6';
const COR = { prazo: '#a1281c', audiencia: '#1e4f8f', revisao: '#9a5b0b', sem_prazo: '#5f6b7a' } as const;

const DIA_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIA_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dow = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00:00Z').getUTCDay();
const br = (iso: string | null | undefined) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const brCurto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const porExtenso = (iso: string) => `${DIA_LONGO[dow(iso)]}, ${Number(iso.slice(8, 10))} de ${MES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]!));
const limpo = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim();
/** Classe/tipo do tribunal às vezes chega "AçãO TRABALHISTA" (acento minúsculo no meio da maiúscula): padroniza. */
const caixa = (t: unknown) => { const s = limpo(t); return /[a-zà-ú]/.test(s) && /[A-Z]{3,}/.test(s) && s.replace(/[^a-zA-Z]/g, '').replace(/[A-Z]/g, '').length < s.replace(/[^a-zA-Z]/g, '').length / 3 ? s.toUpperCase() : s; };
const corte = (t: string, max: number) => t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t;

/**
 * Dia útil sem publicação também recebe e-mail ("nada encontrado"), para a
 * equipe saber que a busca rodou (10/12/2026). Fim de semana e feriado
 * nacional não; o recesso de 20/12–20/01 sim, porque o DJEN continua.
 */
export function avisaDiaSemPublicacao(dataIso: string): boolean {
  return ehDiaUtil(dataIso, { suspensaoFimAno: false }).util;
}

/**
 * Por que o e-mail do relatório não saiu (null quando ao menos um chegou).
 * Antes a falha era silenciosa e ninguém sabia o motivo (13/11/2026).
 */
export function motivoFalhaEmail(resultados: Array<{ ok: boolean; skipped?: boolean; error?: string }>, destinatarios: number): string | null {
  if (!destinatarios) return 'nenhum usuário admin/advogado ativo com e-mail cadastrado';
  if (resultados.some((r) => r.ok)) return null;
  if (resultados.every((r) => r.skipped)) return 'o envio de e-mail não está configurado no servidor (falta RESEND_API_KEY ou SMTP no .env)';
  const erro = resultados.find((r) => r.error)?.error;
  return `o servidor de e-mail recusou o envio: ${erro || 'erro desconhecido'}`;
}

/** Destinatários do DJEN → polo ativo / passivo ("A"/"P"; sem polo vai para o ativo). */
export function polosDasPartes(partes: Array<{ nome?: string | null; polo?: string | null }> | null | undefined): { ativo: string[]; passivo: string[] } {
  const ativo: string[] = [], passivo: string[] = [];
  for (const p of partes || []) {
    const nome = String(p?.nome || '').trim();
    if (!nome) continue;
    (/^P/i.test(String(p?.polo || '')) ? passivo : ativo).push(nome);
  }
  return { ativo: [...new Set(ativo)], passivo: [...new Set(passivo)] };
}

/** "50281809520268080012" → "5028180-95.2026.8.08.0012". Já formatado ou fora do padrão: como veio. */
export function numeroCnj(n: string | null | undefined): string {
  const d = String(n || '').replace(/\D/g, '');
  if (d.length !== 20) return limpo(n);
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d[13]}.${d.slice(14, 16)}.${d.slice(16)}`;
}

const PARTICULAS = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
/** Pessoa: "GERALDO RAMOS CIPRIANO" → "Geraldo Ramos Cipriano". Empresa e ente público ficam como vieram. */
export function nomeProprio(nome: string | null | undefined): string {
  const s = limpo(nome);
  if (!s || isCompanyName(s) || /\b(INSS|UNI[AÃ]O|ESTADO|MUNIC[IÍ]PIO|FAZENDA|MINIST[EÉ]RIO)\b/i.test(s)) return s;
  if (s !== s.toUpperCase()) return s; // já veio com maiúsculas e minúsculas
  return s.toLowerCase().split(' ').map((p, i) => (i > 0 && PARTICULAS.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

const UF_TJ: Record<string, string> = { '01': 'AC', '02': 'AL', '03': 'AP', '04': 'AM', '05': 'BA', '06': 'CE', '07': 'DF', '08': 'ES', '09': 'GO', '10': 'MA', '11': 'MT', '12': 'MS', '13': 'MG', '14': 'PA', '15': 'PB', '16': 'PR', '17': 'PE', '18': 'PI', '19': 'RJ', '20': 'RN', '21': 'RS', '22': 'RO', '23': 'RR', '24': 'SC', '25': 'SE', '26': 'SP', '27': 'TO' };
/** Sigla do tribunal: a que veio (se for sigla) ou a do número do processo (8.08 → TJES, 5.17 → TRT17, 4.02 → TRF2). */
export function siglaTribunal(numero: string | null | undefined, tribunal: string | null | undefined): string {
  const t = limpo(tribunal);
  if (/^[A-Z]{2,5}\d{0,2}$/.test(t)) return t;
  const d = String(numero || '').replace(/\D/g, '');
  if (d.length === 20) {
    const j = d[13], tr = d.slice(14, 16);
    if (j === '8' && UF_TJ[tr]) return `TJ${UF_TJ[tr]}`;
    if (j === '5') return Number(tr) ? `TRT${Number(tr)}` : 'TST';
    if (j === '4') return `TRF${Number(tr)}`;
  }
  if (/justi[cç]a do (es|esp[ií]rito santo)/i.test(t)) return 'TJES';
  return t;
}

/** "TJES · Cariacica - Comarca da Capital - 2º Juizado Especial Cível", sem repetir a vara que às vezes vem nos dois campos. */
function ondeTramita(i: { numero: string; tribunal: string | null; orgao: string | null }): string {
  const sigla = siglaTribunal(i.numero, i.tribunal);
  const orgao = limpo(i.orgao);
  const resto = orgao || limpo(i.tribunal);
  return [sigla, resto && resto !== sigla ? resto : ''].filter(Boolean).join(' · ');
}

/**
 * "O que aconteceu" quando a IA não resumiu: pula o cabeçalho do tribunal
 * (ESTADO DO ESPÍRITO SANTO, endereço, telefone, partes) e começa no ato.
 */
export function trechoDoAto(texto: string, max = 320): string {
  const t = limpo(texto);
  const m = t.match(/\b(DESPACHO|DECIS[ÃA]O|SENTEN[ÇC]A|ATO ORDINAT[ÓO]RIO|CERTID[ÃA]O|AC[ÓO]RD[ÃA]O|INTIMA[ÇC][ÃA]O|ATA D[EA])\b/);
  const doAto = m && (m.index ?? 0) > 40 ? t.slice(m.index) : t;
  return corte(doAto, max);
}

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate.slice(0, 10) + 'T12:00:00Z') - Date.parse(de.slice(0, 10) + 'T12:00:00Z')) / 86_400_000);
const faltam = (n: number) => n < 0 ? `venceu há ${-n} dia${n === -1 ? '' : 's'}` : n === 0 ? 'é hoje' : n === 1 ? 'falta 1 dia' : `faltam ${n} dias`;
const hora = (a: AudienciaExtraida) => a.inicio.slice(11, 16).replace(':', 'h');
const descAud = (a: AudienciaExtraida) => [`Audiência${a.tipo ? ` de ${a.tipo}` : ''}`, a.modalidade].filter(Boolean).join(', ');

type Grupo = 'prazo' | 'audiencia' | 'revisao' | 'sem_prazo';
const TITULO_GRUPO: Record<Grupo, string> = { prazo: 'Prazos', audiencia: 'Audiências', revisao: 'Ler com atenção', sem_prazo: 'Só acompanhar' };
const EXPLICA_GRUPO: Record<Grupo, string> = {
  prazo: 'Publicações que abrem prazo para o nosso cliente, do que vence primeiro ao último.',
  audiencia: 'Audiências marcadas nestas publicações.',
  revisao: 'O trecho publicado não deixa claro se há prazo. Precisa de alguém ler a decisão completa.',
  sem_prazo: 'Não há prazo para nós. Fica o registro do que aconteceu.',
};

interface Linha {
  i: ItemRelatorio; grupo: Grupo; aud: AudienciaExtraida | null;
  cliente: string; processo: string; onde: string; oQue: string;
  autor: string; reu: string;
}

const prazoEmPalavras = (a: AnalisePrazo) => `${a.dias} dia${a.dias === 1 ? '' : 's'} ${a.diasUteis ? 'úteis' : 'corridos'}`;

export function montarRelatorio(entrada: ItemRelatorio[], opts: { oab: string; dataReferencia: string; urlCrm?: string; paraConferir?: ParaConferir[] }): RelatorioIntimacoes {
  const conferir = opts.paraConferir || [];
  const urlCrm = (opts.urlCrm || 'https://crm.advogadaleticiabarros.com.br').replace(/\/+$/, '');
  const hoje = opts.dataReferencia;
  const refData = new Date(hoje + 'T15:00:00Z');

  const linhas: Linha[] = entrada.map((i) => {
    const aud = extrairAudiencia(i.texto, refData);
    const cat = i.analise.categoria;
    const grupo: Grupo = cat === 'prazo' ? 'prazo' : aud ? 'audiencia' : cat;
    return {
      i, grupo, aud,
      cliente: nomeProprio(i.cliente || i.poloAtivo[0] || i.poloPassivo[0]) || 'Partes não informadas',
      processo: numeroCnj(i.numero), onde: ondeTramita(i),
      oQue: limpo(i.resumo) || trechoDoAto(i.texto),
      autor: i.poloAtivo.map(nomeProprio).join(', '), reu: i.poloPassivo.map(nomeProprio).join(', '),
    };
  });
  const quando = (l: Linha) => l.grupo === 'prazo' ? l.i.analise.termoFinal! : l.aud ? l.aud.inicio : '9999';
  const ordemGrupo: Record<Grupo, number> = { prazo: 0, audiencia: 1, revisao: 2, sem_prazo: 3 };
  linhas.sort((a, b) => ordemGrupo[a.grupo] - ordemGrupo[b.grupo] || quando(a).localeCompare(quando(b)) || a.i.movementId - b.i.movementId);
  const itens = linhas.map((l) => l.i);
  const doGrupo = (g: Grupo) => linhas.filter((l) => l.grupo === g);

  const totais = {
    publicacoes: itens.length,
    processos: new Set(itens.map((i) => String(i.numero).replace(/\D/g, ''))).size,
    prazos: doGrupo('prazo').length,
    revisao: doGrupo('revisao').length,
    semPrazo: doGrupo('sem_prazo').length + doGrupo('audiencia').length,
    audiencias: linhas.filter((l) => l.aud).length,
  };
  const dia = br(hoje);
  const disp = [...new Set(itens.map((i) => i.analise.disponibilizacao))].sort();
  const sufixo = itens.length === 1 ? 'disponibilizada' : 'disponibilizadas';
  const periodo = disp.length ? (disp.length === 1 ? `${sufixo} em ${br(disp[0])}` : `${sufixo} de ${br(disp[0])} a ${br(disp[disp.length - 1])}`) : '';
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

  const assuntoBase = itens.length
    ? `Intimações de ${dia} (OAB ${opts.oab}): ${plural(totais.publicacoes, 'publicação', 'publicações')}, ${plural(totais.prazos, 'prazo', 'prazos')}${totais.audiencias ? `, ${plural(totais.audiencias, 'audiência', 'audiências')}` : ''}`
    : `Intimações de ${dia} (OAB ${opts.oab}): nenhuma publicação nova`;
  const assunto = conferir.length ? `${assuntoBase} · ${conferir.length} para conferir` : assuntoBase;

  // Agenda: prazos e audiências juntos, em ordem de data.
  type Evento = { data: string; linha: Linha; tipo: 'prazo' | 'audiencia' };
  const agenda: Evento[] = [
    ...doGrupo('prazo').map((l) => ({ data: l.i.analise.termoFinal!, linha: l, tipo: 'prazo' as const })),
    ...linhas.filter((l) => l.aud).map((l) => ({ data: l.aud!.inicio, linha: l, tipo: 'audiencia' as const })),
  ].sort((a, b) => a.data.localeCompare(b.data));
  const oQueNaAgenda = (e: Evento) => e.tipo === 'prazo'
    ? `Último dia: ${e.linha.i.analise.ato.toLowerCase()} (${prazoEmPalavras(e.linha.i.analise)}). Protocolar até ${brCurto(e.linha.i.analise.protocolarAte!)}.`
    : `${descAud(e.linha.aud!)}, às ${hora(e.linha.aud!)}.${e.linha.i.audienciaNaAgenda ? ' Já está na agenda.' : ' Conferir se está na agenda.'}`;

  // ── WhatsApp ──────────────────────────────────────────────────────────────
  const w: string[] = [`*Intimações de ${dia}* · OAB ${opts.oab}`];
  if (!itens.length) {
    w.push(conferir.length ? 'Nenhuma publicação nova com a OAB da Dra.' : 'Nenhuma publicação nova no Diário.');
  } else {
    w.push(`${plural(totais.publicacoes, 'publicação nova', 'publicações novas')}: ${plural(totais.prazos, 'prazo', 'prazos')}, ${plural(totais.audiencias, 'audiência', 'audiências')}, ${totais.revisao} para ler com atenção e ${doGrupo('sem_prazo').length} só para acompanhar.`);
    if (agenda.length) {
      w.push('', '*Próximas datas*');
      for (const e of agenda) w.push(`${brCurto(e.data)} (${DIA_CURTO[dow(e.data)]}) · ${e.linha.cliente} · ${oQueNaAgenda(e)}`, `   Proc. ${e.linha.processo}, ${e.linha.onde}`);
    }
    const avisos = doGrupo('prazo').flatMap((l) => l.i.analise.alertas.map((a) => `${l.cliente}: ${a}`));
    if (avisos.length) { w.push('', '*Atenção*'); for (const a of avisos) w.push(`- ${a}`); }
    if (doGrupo('revisao').length) {
      w.push('', '*Ler com atenção*');
      for (const l of doGrupo('revisao')) w.push(`- ${l.cliente} (proc. ${l.processo}): ${l.i.analise.providencia}`);
    }
    if (doGrupo('sem_prazo').length) {
      w.push('', '*Só acompanhar*');
      for (const l of doGrupo('sem_prazo')) w.push(`- ${l.cliente} (proc. ${l.processo}): ${l.i.analise.ato}`);
    }
    const pelaNome = linhas.filter((l) => l.i.achadoPorNome);
    if (pelaNome.length) w.push('', `Achada${pelaNome.length > 1 ? 's' : ''} pelo nome da Dra., sem a OAB dela (conferir): ${pelaNome.map((l) => `proc. ${l.processo}`).join(', ')}.`);
  }
  if (conferir.length) {
    w.push('', '*Para conferir* (nome da Dra. sem a OAB dela, processo fora do CRM)');
    for (const c of conferir) w.push(`- Proc. ${numeroCnj(c.numero)}, ${ondeTramita({ numero: c.numero, tribunal: c.tribunal, orgao: c.orgao })}: ${c.motivo}.`);
  }
  if (itens.length) w.push('', 'No e-mail: o detalhe de cada publicação, o PDF para imprimir, a planilha e o texto completo. Datas contadas pelo CRM a partir do Diário; confira no processo antes de protocolar.');
  const texto = w.join('\n');

  // ── Planilha (CSV para o Excel) ───────────────────────────────────────────
  const csvCampo = (v: unknown) => { const s = String(v ?? '').replace(/\r?\n/g, ' '); return /[;"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const ROTULO_PRIORIDADE = { alta: 'Alta', media: 'Média', baixa: 'Baixa' } as const;
  const cab = ['Nº', 'Situação', 'Prioridade', 'Processo', 'Cliente no CRM', 'Autor', 'Réu', 'Tribunal', 'Vara', 'Tipo de publicação',
    'Saiu no Diário em', 'Publicada em', 'O que aconteceu', 'O que fazer', 'Prazo', 'Começa a contar em', 'Último dia', 'Protocolar até',
    'Dias até o último dia', 'Audiência', 'Atenção', 'Como contamos', 'Base legal', 'Achada pelo nome', 'Link no tribunal', 'Link no CRM'];
  const csvLinhas = [cab.join(';')];
  linhas.forEach((l, k) => {
    const a = l.i.analise;
    csvLinhas.push([
      k + 1, TITULO_GRUPO[l.grupo], ROTULO_PRIORIDADE[a.prioridade], l.processo, nomeProprio(l.i.cliente) || '', l.autor, l.reu,
      siglaTribunal(l.i.numero, l.i.tribunal), limpo(l.i.orgao), caixa(l.i.tipo), br(a.disponibilizacao), br(a.publicacao), l.oQue, a.providencia,
      a.categoria === 'prazo' ? prazoEmPalavras(a) : '', br(a.inicioContagem), br(a.termoFinal), br(a.protocolarAte),
      a.termoFinal ? diasEntre(hoje, a.termoFinal) : '', l.aud ? `${br(l.aud.inicio)} às ${hora(l.aud)} · ${descAud(l.aud)}` : '',
      a.alertas.join(' '), a.explicacao, a.fundamento || '', l.i.achadoPorNome || '', l.i.link || '',
      l.i.processId ? `${urlCrm}/#monitor?processo=${l.i.processId}` : '',
    ].map(csvCampo).join(';'));
  });
  const csv = '﻿' + csvLinhas.join('\r\n') + '\r\n';

  // ── E-mail (HTML) ─────────────────────────────────────────────────────────
  const rotulo = (t: string) => `<div style="font-size:11px;color:${CINZA_CLARO};margin:12px 0 2px">${t}</div>`;
  const numeroDoDia = (n: number, t: string, cor: string) => `<td style="width:25%;padding:10px 8px;border-top:3px solid ${n ? cor : LINHA};vertical-align:top"><div style="font-size:24px;font-weight:700;color:${n ? cor : CINZA_CLARO};line-height:1">${n}</div><div style="font-size:12px;color:${CINZA};margin-top:4px">${t}</div></td>`;
  const linkCrm = (l: Linha) => l.i.processId ? `<a href="${esc(`${urlCrm}/#monitor?processo=${l.i.processId}`)}" style="display:inline-block;background:${NAVY};color:#ffffff;text-decoration:none;padding:7px 14px;border-radius:4px;font-size:13px;margin:0 14px 0 0">Abrir o processo no CRM</a>` : '';
  const linkTribunal = (l: Linha) => l.i.link ? `<a href="${esc(l.i.link)}" style="color:${NAVY};font-size:13px">Ver a publicação no tribunal</a>` : '';

  const cartao = (l: Linha) => {
    const a = l.i.analise;
    const cor = COR[l.grupo];
    const prazo = a.categoria === 'prazo' ? `
      <table role="presentation" style="border-collapse:collapse;margin-top:12px;background:#faf8f4;width:100%"><tr>
        <td style="padding:8px 12px;font-size:13px;color:#232323"><div style="font-size:11px;color:${CINZA_CLARO}">Prazo</div>${prazoEmPalavras(a)}</td>
        <td style="padding:8px 12px;font-size:13px;color:#232323"><div style="font-size:11px;color:${CINZA_CLARO}">Último dia</div><strong>${br(a.termoFinal)}</strong> (${DIA_CURTO[dow(a.termoFinal!)]})</td>
        <td style="padding:8px 12px;font-size:13px;color:${cor}"><div style="font-size:11px;color:${CINZA_CLARO}">Protocolar até</div><strong>${br(a.protocolarAte)}</strong></td>
        <td style="padding:8px 12px;font-size:13px;color:#232323"><div style="font-size:11px;color:${CINZA_CLARO}">Hoje</div>${faltam(diasEntre(hoje, a.termoFinal!))}</td>
      </tr></table>` : '';
    const aud = l.aud ? `<p style="margin:12px 0 0;font-size:14px;color:${COR.audiencia}"><strong>${porExtenso(l.aud.inicio)}, às ${hora(l.aud)}</strong> · ${esc(descAud(l.aud))} · ${faltam(diasEntre(hoje, l.aud.inicio))}.<br><span style="color:${CINZA}">${l.i.audienciaNaAgenda ? 'Já está na agenda do CRM.' : 'Conferir se está na agenda do CRM.'}</span></p>` : '';
    const atencao = [
      ...(l.i.achadoPorNome ? [`Esta publicação veio pela busca do nome da Dra. (${l.i.achadoPorNome}). Confira se é mesmo dela.`] : []),
      ...a.alertas,
    ].map((t) => `<p style="margin:10px 0 0;font-size:13px;color:${COR.revisao}"><strong>Atenção:</strong> ${esc(t)}</p>`).join('');
    const partes = [l.autor && `Autor: ${l.autor}`, l.reu && `Réu: ${l.reu}`].filter(Boolean).join(' · ');
    return `<div style="border:1px solid ${LINHA};border-left:3px solid ${cor};padding:14px 16px;margin:0 0 12px">
      <div style="font-size:16px;font-weight:700;color:${NAVY}">${esc(l.cliente)}</div>
      <div style="font-size:12px;color:${CINZA};margin-top:2px">Processo ${esc(l.processo)} · ${esc(l.onde)}</div>
      ${rotulo('O que aconteceu')}<div style="font-size:14px;line-height:1.5">${esc(l.oQue)}</div>
      ${rotulo('O que fazer')}<div style="font-size:14px;line-height:1.5">${esc(a.providencia)}</div>
      ${prazo}${aud}${atencao}
      <div style="font-size:12px;color:${CINZA_CLARO};line-height:1.5;margin-top:12px">${esc(a.explicacao)}${a.fundamento ? `<br>Base legal: ${esc(a.fundamento)}.` : ''}</div>
      <div style="font-size:12px;color:${CINZA_CLARO};margin-top:6px">${partes ? `${esc(partes)}. ` : ''}${l.i.cliente ? '' : 'Processo ainda sem cliente no CRM.'}</div>
      ${linkCrm(l) || linkTribunal(l) ? `<div style="margin-top:12px">${linkCrm(l)}${linkTribunal(l)}</div>` : ''}
    </div>`;
  };

  const secao = (g: Grupo) => {
    const ls = doGrupo(g);
    if (!ls.length) return '';
    return `<h2 style="font-family:Georgia,'Times New Roman',serif;font-size:17px;color:${NAVY};margin:26px 0 2px;padding-top:14px;border-top:1px solid ${LINHA}">${TITULO_GRUPO[g]} <span style="font-family:Arial,sans-serif;font-size:13px;color:${CINZA_CLARO};font-weight:400">(${ls.length})</span></h2>
      <p style="font-size:12px;color:${CINZA};margin:0 0 12px">${EXPLICA_GRUPO[g]}</p>${ls.map(cartao).join('')}`;
  };

  const agendaHtml = agenda.length ? `
    <h2 style="font-family:Georgia,'Times New Roman',serif;font-size:17px;color:${NAVY};margin:22px 0 8px">Próximas datas</h2>
    <table role="presentation" width="100%" style="border-collapse:collapse;font-size:13px">
      ${agenda.map((e) => `<tr style="border-top:1px solid ${LINHA}">
        <td style="padding:8px 10px 8px 0;vertical-align:top;white-space:nowrap;color:${COR[e.tipo]}"><strong>${brCurto(e.data)}</strong> ${DIA_CURTO[dow(e.data)]}<br><span style="font-size:11px;color:${CINZA_CLARO}">${faltam(diasEntre(hoje, e.data))}</span></td>
        <td style="padding:8px 0;vertical-align:top"><strong>${esc(e.linha.cliente)}</strong> · ${esc(oQueNaAgenda(e))}<br><span style="font-size:12px;color:${CINZA}">${esc(e.linha.processo)} · ${esc(e.linha.onde)}</span></td>
      </tr>`).join('')}
    </table>` : '';

  const conferirHtml = conferir.length ? `
    <div style="border:1px solid #ecd3a6;background:#fdf8ee;padding:12px 16px;margin:20px 0 0">
      <div style="font-size:15px;font-weight:700;color:${COR.revisao}">Com o nome da Dra., sem a OAB dela</div>
      <p style="font-size:13px;color:${CINZA};margin:4px 0 8px">O Diário trouxe estas publicações pelo nome, com a OAB errada ou sem OAB, em processos que não estão no CRM. Podem ser da Dra. ou de outra advogada com nome parecido: confira antes de cadastrar.</p>
      ${conferir.map((c) => `<div style="border-top:1px solid #f0e2c4;padding:8px 0;font-size:13px"><strong>${esc(numeroCnj(c.numero))}</strong> · ${esc(ondeTramita({ numero: c.numero, tribunal: c.tribunal, orgao: c.orgao }))}${c.disponibilizacao ? ` · saiu em ${br(c.disponibilizacao)}` : ''}<br><span style="color:${CINZA}">${esc(limpo(c.tipo) || 'Publicação')} em nome de ${esc(nomeProprio(c.advogado))}: ${esc(c.motivo)}.</span>${c.link ? ` <a href="${esc(c.link)}" style="color:${NAVY}">Ver no tribunal</a>` : ''}</div>`).join('')}
    </div>` : '';

  const corpo = itens.length ? `
    <p style="margin:0 0 16px;color:${CINZA};font-size:13px">${porExtenso(hoje).replace(/^./, (c) => c.toUpperCase())}. OAB ${esc(opts.oab)}: ${plural(totais.publicacoes, 'publicação nova', 'publicações novas')} no Diário de Justiça Eletrônico (DJEN), ${periodo}, em ${plural(totais.processos, 'processo', 'processos')}. O que já veio em relatórios anteriores não se repete.</p>
    <table role="presentation" width="100%" style="border-collapse:collapse"><tr>
      ${numeroDoDia(totais.prazos, totais.prazos === 1 ? 'prazo' : 'prazos', COR.prazo)}${numeroDoDia(totais.audiencias, totais.audiencias === 1 ? 'audiência' : 'audiências', COR.audiencia)}${numeroDoDia(totais.revisao, 'para ler com atenção', COR.revisao)}${numeroDoDia(doGrupo('sem_prazo').length, 'só acompanhar', COR.sem_prazo)}
    </tr></table>
    ${agendaHtml}${conferirHtml}
    ${secao('prazo')}${secao('audiencia')}${secao('revisao')}${secao('sem_prazo')}
    <p style="font-size:12px;color:${CINZA};margin:24px 0 0;padding-top:12px;border-top:1px solid ${LINHA}">Anexos: o relatório em PDF (para imprimir), a planilha para o Excel e o recorte com o texto completo de cada publicação.</p>
    <p style="font-size:12px;color:${CINZA_CLARO};margin:8px 0 0">Como as datas são contadas: a publicação vale no primeiro dia útil depois de sair no Diário, e o prazo começa no dia útil seguinte. "Protocolar até" é um dia útil antes do último dia, para ter folga. A conta é feita pelo CRM com regra fixa; feriados da cidade e suspensões do tribunal não entram, então confira no processo antes de protocolar.</p>`
    : `
    <p style="margin:0 0 12px;font-size:14px;color:#232323">Nenhuma publicação nova no Diário de Justiça Eletrônico (DJEN) para a OAB ${esc(opts.oab)} desde o último relatório.</p>
    <p style="margin:0;font-size:13px;color:${CINZA}">A busca rodou normalmente hoje e continua todos os dias.</p>
    ${conferirHtml}`;
  const html = layout(`Intimações de ${dia}`, corpo);

  return { assunto, dataReferencia: hoje, oab: opts.oab, itens, totais, html, texto, csv, paraConferir: conferir, urlCrm };
}

// ── PDF ───────────────────────────────────────────────────────────────────
// Helvetica/Times do pdfkit usam WinAnsi: acentos, º, ª e § saem certos;
// símbolos fora disso (setas, emojis) são trocados antes de escrever.
const PDF_EXTRAS = new Set([0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022]);
const pdfSeguro = (t: unknown) => Array.from(String(t ?? '')).map((ch) => {
  const c = ch.codePointAt(0) || 0;
  if (c === 0x2192 || c === 0x21D2) return '->';
  if (c === 0x2026) return '...';
  if (c === 9 || c === 10 || c === 13 || (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || PDF_EXTRAS.has(c)) return ch;
  return '';
}).join('');

function novoPdf(titulo: string, rodape: string, desenhar: (doc: PDFKit.PDFDocument, W: number, M: number) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const M = 48;
    const doc = new PDFDocument({ size: 'A4', margins: { top: M, bottom: M, left: M, right: M }, bufferPages: true, info: { Title: pdfSeguro(titulo), Author: 'Letícia Barros Advocacia' } });
    const partes: Buffer[] = [];
    doc.on('data', (b: Buffer) => partes.push(b));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    const W = doc.page.width - 2 * M;
    desenhar(doc, W, M);
    const r = doc.bufferedPageRange();
    for (let p = r.start; p < r.start + r.count; p++) {
      doc.switchToPage(p);
      // Escrever abaixo da margem faz o pdfkit abrir página nova (em branco).
      doc.page.margins.bottom = 0;
      doc.moveTo(M, doc.page.height - M + 4).lineTo(M + W, doc.page.height - M + 4).strokeColor(LINHA).lineWidth(0.5).stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor(CINZA_CLARO)
        .text(pdfSeguro(`Letícia Barros Advocacia · ${rodape} · página ${p + 1} de ${r.count}`), M, doc.page.height - M + 10, { width: W, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}

function cabecalhoPdf(doc: PDFKit.PDFDocument, W: number, M: number, titulo: string, sub: string) {
  doc.font('Times-Bold').fontSize(11).fillColor('#a8894a').text('LETÍCIA BARROS', M, M, { width: W, characterSpacing: 1.5 });
  doc.font('Times-Bold').fontSize(18).fillColor(NAVY).text(pdfSeguro(titulo), M, doc.y + 6, { width: W });
  doc.font('Helvetica').fontSize(9).fillColor(CINZA).text(pdfSeguro(sub), M, doc.y + 3, { width: W, lineGap: 1.5 });
  doc.moveTo(M, doc.y + 8).lineTo(M + W, doc.y + 8).strokeColor('#a8894a').lineWidth(1).stroke();
  doc.y += 16;
}

export function pdfRelatorio(rel: RelatorioIntimacoes): Promise<Buffer> {
  const hoje = rel.dataReferencia;
  return novoPdf(rel.assunto, `Intimações de ${br(hoje)}`, (doc, W, M) => {
    const fim = () => doc.page.height - M - 24;
    const garantir = (alt: number) => { if (doc.y + alt > fim()) { doc.addPage(); doc.y = M; } };
    const t = rel.totais;
    cabecalhoPdf(doc, W, M, `Intimações de ${br(hoje)}`,
      `OAB ${rel.oab} · ${t.publicacoes} publicaç${t.publicacoes === 1 ? 'ão' : 'ões'} nova${t.publicacoes === 1 ? '' : 's'} no Diário de Justiça Eletrônico · ${t.prazos} prazo${t.prazos === 1 ? '' : 's'} · ${t.audiencias} audiência${t.audiencias === 1 ? '' : 's'} · ${t.revisao} para ler com atenção`);
    if (!rel.itens.length) {
      doc.font('Helvetica').fontSize(11).fillColor('#232323').text('Nenhuma publicação nova no Diário desde o último relatório.', M, doc.y, { width: W });
      return;
    }
    const refData = new Date(hoje + 'T15:00:00Z');
    const linhas = rel.itens.map((i) => {
      const aud = extrairAudiencia(i.texto, refData);
      const grupo: Grupo = i.analise.categoria === 'prazo' ? 'prazo' : aud ? 'audiencia' : i.analise.categoria;
      return { i, aud, grupo, cliente: nomeProprio(i.cliente || i.poloAtivo[0] || i.poloPassivo[0]) || 'Partes não informadas', processo: numeroCnj(i.numero), onde: ondeTramita(i) };
    });

    // Próximas datas
    const agenda = [
      ...linhas.filter((l) => l.grupo === 'prazo').map((l) => ({ data: l.i.analise.termoFinal!, l, tipo: 'prazo' as const })),
      ...linhas.filter((l) => l.aud).map((l) => ({ data: l.aud!.inicio, l, tipo: 'audiencia' as const })),
    ].sort((a, b) => a.data.localeCompare(b.data));
    if (agenda.length) {
      doc.font('Times-Bold').fontSize(13).fillColor(NAVY).text('Próximas datas', M, doc.y, { width: W });
      doc.moveDown(0.3);
      for (const e of agenda) {
        garantir(30);
        const y = doc.y;
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(COR[e.tipo]).text(`${brCurto(e.data)} ${DIA_CURTO[dow(e.data)]}`, M, y, { width: 62 });
        doc.font('Helvetica').fontSize(7.5).fillColor(CINZA_CLARO).text(pdfSeguro(faltam(diasEntre(hoje, e.data))), M, doc.y, { width: 62 });
        const desc = e.tipo === 'prazo'
          ? `Último dia: ${e.l.i.analise.ato.toLowerCase()} (${prazoEmPalavras(e.l.i.analise)}). Protocolar até ${brCurto(e.l.i.analise.protocolarAte!)}.`
          : `${descAud(e.l.aud!)}, às ${hora(e.l.aud!)}.${e.l.i.audienciaNaAgenda ? ' Já está na agenda.' : ' Conferir se está na agenda.'}`;
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#232323').text(pdfSeguro(e.l.cliente), M + 70, y, { width: W - 70, continued: true })
          .font('Helvetica').text(pdfSeguro(` · ${desc}`));
        doc.font('Helvetica').fontSize(8).fillColor(CINZA).text(pdfSeguro(`${e.l.processo} · ${e.l.onde}`), M + 70, doc.y, { width: W - 70 });
        doc.y = Math.max(doc.y, y + 22) + 4;
      }
    }

    if (rel.paraConferir.length) {
      garantir(60);
      doc.moveDown(0.6);
      doc.font('Times-Bold').fontSize(13).fillColor(COR.revisao).text('Com o nome da Dra., sem a OAB dela', M, doc.y, { width: W });
      doc.font('Helvetica').fontSize(8.5).fillColor(CINZA).text('Processos fora do CRM. Podem ser da Dra. ou de outra advogada com nome parecido: confira antes de cadastrar.', { width: W });
      for (const c of rel.paraConferir) {
        garantir(26);
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#232323').text(pdfSeguro(`${numeroCnj(c.numero)} · ${ondeTramita({ numero: c.numero, tribunal: c.tribunal, orgao: c.orgao })}`), M, doc.y + 4, { width: W });
        doc.font('Helvetica').fontSize(8.5).fillColor(CINZA).text(pdfSeguro(`${limpo(c.tipo) || 'Publicação'} em nome de ${nomeProprio(c.advogado)}: ${c.motivo}.`), { width: W });
      }
    }

    const ordem: Grupo[] = ['prazo', 'audiencia', 'revisao', 'sem_prazo'];
    for (const g of ordem) {
      const ls = linhas.filter((l) => l.grupo === g);
      if (!ls.length) continue;
      garantir(70);
      doc.moveDown(0.8);
      doc.font('Times-Bold').fontSize(13).fillColor(NAVY).text(`${TITULO_GRUPO[g]} (${ls.length})`, M, doc.y, { width: W });
      doc.font('Helvetica').fontSize(8.5).fillColor(CINZA).text(EXPLICA_GRUPO[g], { width: W });
      doc.moveDown(0.4);
      for (const l of ls) {
        const a = l.i.analise;
        garantir(120);
        const y0 = doc.y;
        doc.font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text(pdfSeguro(l.cliente), M + 10, y0, { width: W - 10 });
        doc.font('Helvetica').fontSize(8).fillColor(CINZA).text(pdfSeguro(`Processo ${l.processo} · ${l.onde}`), M + 10, doc.y + 1, { width: W - 10 });
        const campo = (rot: string, val: string, cor = '#232323') => {
          if (!val) return;
          garantir(28);
          doc.font('Helvetica').fontSize(7.5).fillColor(CINZA_CLARO).text(rot, M + 10, doc.y + 5, { width: W - 10 });
          doc.font('Helvetica').fontSize(9.5).fillColor(cor).text(pdfSeguro(val), M + 10, doc.y + 1, { width: W - 10, lineGap: 1.5 });
        };
        campo('O que aconteceu', limpo(l.i.resumo) || trechoDoAto(l.i.texto));
        campo('O que fazer', a.providencia);
        if (a.categoria === 'prazo') campo('Prazo', `${prazoEmPalavras(a)} · último dia ${br(a.termoFinal)} (${DIA_CURTO[dow(a.termoFinal!)]}) · protocolar até ${br(a.protocolarAte)} · ${faltam(diasEntre(hoje, a.termoFinal!))}`, COR.prazo);
        if (l.aud) campo('Audiência', `${porExtenso(l.aud.inicio)}, às ${hora(l.aud)} · ${descAud(l.aud)} · ${faltam(diasEntre(hoje, l.aud.inicio))}${l.i.audienciaNaAgenda ? ' · já está na agenda do CRM' : ' · conferir se está na agenda'}`, COR.audiencia);
        if (l.i.achadoPorNome) campo('Atenção', `Veio pela busca do nome da Dra. (${l.i.achadoPorNome}). Confira se é mesmo dela.`, COR.revisao);
        for (const t of a.alertas) campo('Atenção', t, COR.revisao);
        garantir(24);
        doc.font('Helvetica').fontSize(7.5).fillColor(CINZA_CLARO)
          .text(pdfSeguro(`${a.explicacao}${a.fundamento ? ` Base legal: ${a.fundamento}.` : ''}`), M + 10, doc.y + 5, { width: W - 10, lineGap: 1 });
        const partes = [l.i.poloAtivo.length && `Autor: ${l.i.poloAtivo.map(nomeProprio).join(', ')}`, l.i.poloPassivo.length && `Réu: ${l.i.poloPassivo.map(nomeProprio).join(', ')}`].filter(Boolean).join(' · ');
        if (partes) doc.text(pdfSeguro(partes), M + 10, doc.y + 2, { width: W - 10 });
        const links: Array<[string, string]> = [];
        if (l.i.processId) links.push(['Abrir o processo no CRM', `${rel.urlCrm}/#monitor?processo=${l.i.processId}`]);
        if (l.i.link) links.push(['Ver a publicação no tribunal', l.i.link]);
        links.forEach(([txt, url], k) => doc.font('Helvetica').fontSize(8).fillColor(NAVY)
          .text(txt, M + 10, doc.y + (k === 0 ? 4 : 1), { width: W - 10, link: url, underline: true }));
        // filete colorido à esquerda do bloco (na página em que o bloco começou)
        const y1 = doc.y;
        if (y1 > y0) doc.rect(M, y0, 2.5, y1 - y0).fill(COR[g]);
        doc.y = y1 + 6;
        doc.moveTo(M, doc.y).lineTo(M + W, doc.y).strokeColor(LINHA).lineWidth(0.5).stroke();
        doc.y += 8;
      }
    }
    garantir(50);
    doc.moveDown(0.6);
    doc.font('Helvetica').fontSize(7.5).fillColor(CINZA_CLARO).text(pdfSeguro('Como as datas são contadas: a publicação vale no primeiro dia útil depois de sair no Diário, e o prazo começa no dia útil seguinte. "Protocolar até" é um dia útil antes do último dia, para ter folga. Feriados da cidade e suspensões do tribunal não entram na conta: confira no processo antes de protocolar.'), M, doc.y, { width: W, lineGap: 1 });
  });
}

/** Recorte: o texto completo de cada publicação, uma por página, sem análise. */
export function pdfRecorte(rel: RelatorioIntimacoes): Promise<Buffer> {
  const total = rel.itens.length;
  return novoPdf(`Recorte de ${br(rel.dataReferencia)}`, `Recorte de ${br(rel.dataReferencia)}`, (doc, W, M) => {
    rel.itens.forEach((i, k) => {
      if (k > 0) { doc.addPage(); doc.y = M; }
      if (k === 0) cabecalhoPdf(doc, W, M, `Recorte de ${br(rel.dataReferencia)}`, `Texto completo das ${total} publicaç${total === 1 ? 'ão' : 'ões'} da OAB ${rel.oab}, como saíram no Diário de Justiça Eletrônico, sem análise.`);
      const a = i.analise;
      doc.font('Helvetica').fontSize(8).fillColor(CINZA_CLARO).text(`Publicação ${k + 1} de ${total}`, M, doc.y, { width: W });
      doc.font('Helvetica-Bold').fontSize(12).fillColor(NAVY).text(pdfSeguro(`Processo ${numeroCnj(i.numero)}`), M, doc.y + 2, { width: W });
      doc.font('Helvetica').fontSize(9).fillColor(CINZA).text(pdfSeguro(ondeTramita(i)), { width: W });
      const info = [
        limpo(i.classe) && `Classe: ${caixa(i.classe)}`,
        limpo(i.tipo) && `Tipo: ${caixa(i.tipo)}`,
        `Saiu no Diário em ${br(a.disponibilizacao)}; publicada em ${br(a.publicacao)}`,
        i.poloAtivo.length && `Autor: ${i.poloAtivo.map(nomeProprio).join(', ')}`,
        i.poloPassivo.length && `Réu: ${i.poloPassivo.map(nomeProprio).join(', ')}`,
      ].filter(Boolean) as string[];
      doc.font('Helvetica').fontSize(8.5).fillColor(CINZA).text(pdfSeguro(info.join('\n')), M, doc.y + 4, { width: W, lineGap: 1 });
      if (i.link) doc.font('Helvetica').fontSize(8.5).fillColor(NAVY).text('Ver a publicação no tribunal', M, doc.y + 2, { width: W, link: i.link, underline: true });
      doc.moveTo(M, doc.y + 8).lineTo(M + W, doc.y + 8).strokeColor(LINHA).lineWidth(0.5).stroke();
      doc.y += 16;
      doc.font('Times-Roman').fontSize(10.5).fillColor('#232323').text(pdfSeguro(limpo(i.texto) || '(sem texto)'), M, doc.y, { width: W, align: 'justify', lineGap: 2 });
    });
  });
}
