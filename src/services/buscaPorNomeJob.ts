/**
 * Rotina da busca no DJEN pelo nome (10/12/2026). Regras em `buscaPorNome.ts`.
 *
 * - Publicação de processo que JÁ está no CRM: entra como as da OAB (prazo,
 *   audiência, relatório), marcada `achado_por_nome` para a equipe conferir.
 * - Processo FORA do CRM: não cadastra sozinho (pode ser homônima); vai para
 *   `djen_achados_nome`, sai no relatório diário e avisa no sino.
 *
 * Dependências injetadas: `buscarPublicacoesPorNome` é testada sem banco e
 * sem DJEN; `buscarPublicacoesPorNomeNoBanco` liga ao mundo real.
 */
import type { DjenFetchResult, DjenPublication } from './djen';
import { classificarPorNome, termosDeBusca, type AchadoPorNome } from './buscaPorNome';
import { plural } from '../utils/plural';

export interface AdvogadoMonitorado { id: number; name: string; oab_number: string; oab_uf: string | null }
export interface DepsBuscaNome {
  advogados: () => Promise<AdvogadoMonitorado[]>;
  buscar: (termo: string) => Promise<DjenFetchResult>;
  processoNoCrm: (numeroSoDigitos: string) => Promise<boolean>;
  ingerir: (lawyerId: number, pubs: DjenPublication[]) => Promise<unknown>;
  /** true quando é novo (ainda não guardado). */
  guardarParaConferir: (lawyerId: number, a: AchadoPorNome<DjenPublication>) => Promise<boolean>;
  avisar: (novos: number) => Promise<void>;
}

export async function buscarPublicacoesPorNome(deps: DepsBuscaNome) {
  const advs = await deps.advogados();
  let lidas = 0, noCrm = 0, paraConferir = 0;
  for (const adv of advs) {
    const pubs: DjenPublication[] = [];
    for (const termo of termosDeBusca(adv.name)) {
      const r = await deps.buscar(termo);
      lidas += r.publications.length;
      pubs.push(...r.publications);
      if (r.blocked) return { advogados: advs.length, lidas, noCrm, paraConferir, bloqueado: true };
    }
    const achados = classificarPorNome(pubs, { nome: adv.name, oab: adv.oab_number, uf: adv.oab_uf || 'ES' });
    const doCrm: DjenPublication[] = [];
    let novos = 0;
    for (const a of achados) {
      if (await deps.processoNoCrm(a.pub.process_number)) doCrm.push({ ...a.pub, achado_por_nome: a.motivo });
      else if (await deps.guardarParaConferir(adv.id, a)) novos++;
    }
    if (doCrm.length) await deps.ingerir(adv.id, doCrm);
    noCrm += doCrm.length;
    paraConferir += novos;
    if (novos) await deps.avisar(novos);
  }
  return { advogados: advs.length, lidas, noCrm, paraConferir };
}

export async function buscarPublicacoesPorNomeNoBanco() {
  const { db } = await import('../config/database');
  const { fetchDjenByNome } = await import('./djen');
  return buscarPublicacoesPorNome({
    advogados: async () => {
      const [rows] = await db.query(
        "SELECT id, name, oab_number, oab_uf FROM lawyers WHERE oab_number IS NOT NULL AND oab_number <> '' AND name IS NOT NULL AND name <> '' ORDER BY id"
      ) as any;
      return rows;
    },
    buscar: (termo) => fetchDjenByNome(termo, { sinceDays: 7, maxPages: 3 }),
    processoNoCrm: async (num) => {
      const [r] = await db.query("SELECT id FROM legal_processes WHERE REGEXP_REPLACE(process_number, '[^0-9]', '') = ? LIMIT 1", [String(num).replace(/\D/g, '')]) as any;
      return r.length > 0;
    },
    ingerir: async (lawyerId, pubs) => {
      const { ingestDjenForLawyer } = await import('./monitoringService');
      return ingestDjenForLawyer(lawyerId, pubs);
    },
    guardarParaConferir: async (lawyerId, a) => {
      const p = a.pub;
      const [r] = await db.query(
        `INSERT IGNORE INTO djen_achados_nome
           (djen_id, lawyer_id, process_number, tribunal, orgao, tipo, disponibilizacao, advogado, motivo, link, texto)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [p.id, lawyerId, p.process_masked || p.process_number, p.court || null, p.orgao, p.type, p.date ? String(p.date).slice(0, 10) : null,
          a.advogado.slice(0, 255), a.motivo.slice(0, 255), p.link, p.texto]
      ) as any;
      return r.affectedRows > 0;
    },
    avisar: async (novos) => {
      const { notificationService } = await import('./NotificationService');
      const [admins] = await db.query("SELECT id FROM users WHERE role = 'admin' AND active = 1") as any;
      for (const a of admins) {
        await notificationService.create({
          userId: a.id, title: 'Publicação com o nome da Dra. sem a OAB dela',
          message: `${novos} ${plural(novos, 'publicação(ões)', { semNumero: true })} do DJEN com o nome da Dra. e OAB errada ou sem OAB, em processo que não está no CRM. Confira no relatório de intimações.`,
          notificationType: 'djen_achado_nome', channel: 'sistema', scheduledAt: new Date(),
        }).catch(() => undefined);
      }
    },
  });
}
