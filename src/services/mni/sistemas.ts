/**
 * Sistemas dos tribunais ligados pelo MNI. Cada um tem login próprio (a senha
 * do PJe do 1º grau do TJES, por exemplo, não serve no 2º grau).
 *
 * Situação em 17/11/2026 (teste com a advogada):
 *  - tjes_pje1g: login ok.
 *  - eproc_jfes: login ok.
 *  - tjes_pje2g (2º grau e Turmas Recursais): endereço ok, falta a senha certa.
 *  - TRT17 (1º e 2º grau): o MNI recusa (HTTP 403 "administrative rules", de
 *    qualquer rede) — exige credenciamento. Desde 18/11/2026 o TRT17 entra
 *    pelo SITE do PJe-JT, com o login da Dra., pelo robô de services/pjeJt
 *    (escolha dela, com os riscos explicados). Vai pelo computador do
 *    escritório: o site do TRT17 também bloqueia o servidor do CRM.
 *
 * 09/12/2026 ("preciso de todos os tribunais"):
 *  - eproc_trf2: apelação federal. Mesmo serviço oficial do eproc da JFES
 *    (conferido: resposta idêntica), direto da VPS. O recurso mantém o número
 *    do 1º grau, então atende todo número da Justiça Federal da 2ª Região.
 *  - TRT9, TRT4 e TST: mesmo site PJe-JT e mesmo login nacional (PDPJ) do
 *    TRT17; o robô só troca o endereço. O TST atende qualquer trabalhista
 *    (o recurso de revista mantém o número do TRT de origem).
 *  - TJPR (Projudi) e TJMG (câmara criminal): sem ligação oficial aberta;
 *    seguem pelo DJEN (publicações pela OAB).
 */

export interface SistemaMni {
  id: string;
  nome: string;
  url: string;
  /**
   * A consulta sai pelo computador do escritório (ponteEscritorio.ts), e não
   * direto da VPS. Desde 18/11/2026 o TJES bloqueia o IP da VPS (403 do
   * CloudFront) e aceita a rede do escritório.
   */
  viaEscritorio?: boolean;
  /** Não é MNI: o robô entra no site do PJe-JT (services/pjeJt) neste grau (`url` = site + grau). */
  pjeJt?: 'primeirograu' | 'segundograu' | 'tst';
  /** Sigla usada nas mensagens do robô (TRT17, TRT9, TST...). */
  tribunal?: string;
  /** Este sistema é onde o processo tramita? (pelo número CNJ) */
  atende(numeroCnj: string): boolean;
}

/** Partes do número CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO), só dígitos. */
export function partesCnj(numero: string): { j: string; tr: string; origem: string } | null {
  const d = String(numero || '').replace(/\D/g, '');
  if (d.length !== 20) return null;
  return { j: d.slice(13, 14), tr: d.slice(14, 16), origem: d.slice(16, 20) };
}

const ehTjes = (n: string) => { const p = partesCnj(n); return !!p && p.j === '8' && p.tr === '08'; };
// Justiça Federal da 2ª Região, seção judiciária do ES (origem 50xx).
const ehTrt17 = (n: string) => { const p = partesCnj(n); return !!p && p.j === '5' && p.tr === '17'; };
const ehJfes = (n: string) => { const p = partesCnj(n); return !!p && p.j === '4' && p.tr === '02' && p.origem.startsWith('50'); };
const ehTrf2 = (n: string) => { const p = partesCnj(n); return !!p && p.j === '4' && p.tr === '02'; };
const ehTrt = (tr: string) => (n: string) => { const p = partesCnj(n); return !!p && p.j === '5' && p.tr === tr; };
const ehTrabalhista = (n: string) => { const p = partesCnj(n); return !!p && p.j === '5'; };

/** Tribunal do trabalho pelo site do PJe-JT (robô), pela ponte do escritório. */
const siteJt = (id: string, tribunal: string, host: string, grau: 'primeirograu' | 'segundograu' | 'tst', nome: string, atende: (n: string) => boolean): SistemaMni =>
  ({ id, nome, url: `https://${host}/${grau}`, atende, viaEscritorio: true, pjeJt: grau, tribunal });

export const SISTEMAS_MNI: SistemaMni[] = [
  { id: 'tjes_pje1g', nome: 'TJES — PJe 1º grau', url: 'https://pje.tjes.jus.br/pje/intercomunicacao', atende: ehTjes, viaEscritorio: true },
  { id: 'tjes_pje2g', nome: 'TJES — PJe 2º grau e Turmas Recursais', url: 'https://pje.tjes.jus.br/pje2g/intercomunicacao', atende: ehTjes, viaEscritorio: true },
  siteJt('trt17_pje1g', 'TRT17', 'pje.trt17.jus.br', 'primeirograu', 'TRT17 — PJe-JT 1º grau (site)', ehTrt17),
  siteJt('trt17_pje2g', 'TRT17', 'pje.trt17.jus.br', 'segundograu', 'TRT17 — PJe-JT 2º grau (site)', ehTrt17),
  { id: 'eproc_jfes', nome: 'Justiça Federal ES — eproc', url: 'https://eproc-ws.jfes.jus.br/eproc/ws/controlador_ws.php?srv=intercomunicacao2.2', atende: ehJfes },
  { id: 'eproc_trf2', nome: 'TRF2 — eproc 2º grau (apelação)', url: 'https://eproc-ws.trf2.jus.br/eproc/ws/controlador_ws.php?srv=intercomunicacao2.2', atende: ehTrf2 },
  siteJt('trt9_pje1g', 'TRT9', 'pje.trt9.jus.br', 'primeirograu', 'TRT9 (PR) — PJe-JT 1º grau (site)', ehTrt('09')),
  siteJt('trt9_pje2g', 'TRT9', 'pje.trt9.jus.br', 'segundograu', 'TRT9 (PR) — PJe-JT 2º grau (site)', ehTrt('09')),
  siteJt('trt4_pje1g', 'TRT4', 'pje.trt4.jus.br', 'primeirograu', 'TRT4 (RS) — PJe-JT 1º grau (site)', ehTrt('04')),
  siteJt('trt4_pje2g', 'TRT4', 'pje.trt4.jus.br', 'segundograu', 'TRT4 (RS) — PJe-JT 2º grau (site)', ehTrt('04')),
  siteJt('tst_pje', 'TST', 'pje.tst.jus.br', 'tst', 'TST — PJe-JT (site)', ehTrabalhista),
];

export function sistemaPorId(id: string): SistemaMni | undefined {
  return SISTEMAS_MNI.find((s) => s.id === id);
}

/** Prefixo do campo `source` das movimentações vindas por aqui. */
export const fonteMni = (sistemaId: string) => `mni_${sistemaId}`;

/**
 * Ciência automática: no processo eletrônico, a intimação que ninguém abre
 * conta como recebida 10 dias corridos depois de disponibilizada (Lei
 * 11.419/2006, art. 5º, § 3º). Devolve a data (AAAA-MM-DD).
 */
export function cienciaAutomaticaEm(disponibilizadoEm: string | null): string | null {
  if (!disponibilizadoEm) return null;
  const d = new Date(`${disponibilizadoEm.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + 10);
  return d.toISOString().slice(0, 10);
}
