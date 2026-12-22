import { Router, Request, Response, NextFunction } from 'express';
import { requireWhatsappAccess } from '../middleware/auth';
import { CABECALHO_CONFIRMADO } from '../services/acessoClaude';
import { autenticarCredencialClaude } from '../services/conectorClaudeMysql';

/**
 * API do Claude (extensão do Claude Desktop, 28/11/2026).
 * Quem chama é a extensão no computador do advogado, com a chave que ele
 * gerou no CRM (Authorization: Bearer crm_...). O Claude age em nome da
 * pessoa, com as permissões dela. Fase 0: só leitura.
 */
const router = Router();

export async function autenticarChaveClaude(req: Request, res: Response, next: NextFunction): Promise<void> {
  const m = /^Bearer\s+(crm_\S+)$/i.exec(String(req.headers.authorization || ''));
  if (!m) { res.status(401).json({ error: 'Chave do Claude ausente. Gere uma no CRM: Configurações → Claude.' }); return; }
  try {
    const u = await autenticarCredencialClaude(m[1]);
    if (!u) { res.status(401).json({ error: 'Chave do Claude inválida ou revogada. Gere outra no CRM.' }); return; }
    req.user = { id: u.id, email: u.email, name: u.name, role: u.role };
    req.viaClaude = true; // contador de atividades: conta como trabalho pelo Claude
    next();
  } catch {
    res.status(503).json({ error: 'CRM indisponível no momento. Tente de novo em instantes.' });
  }
}

router.use(autenticarChaveClaude);

router.get('/eu', (req: Request, res: Response) => {
  res.json({ nome: req.user!.name, papel: req.user!.role });
});

router.get('/semana', async (req: Request, res: Response) => {
  const { minhaSemana } = await import('../services/claudeConsultasMysql');
  res.json(await minhaSemana(req.user!));
});

router.get('/identificar', async (req: Request, res: Response) => {
  const texto = String(req.query.texto || '').slice(0, 4000);
  const nome = String(req.query.nome || '').slice(0, 120);
  if (!texto.trim() && !nome.trim()) { res.status(400).json({ error: 'Informe o texto (com nº do processo ou CPF) ou o nome do cliente.' }); return; }
  const { identificarCaso } = await import('../services/claudeConsultasMysql');
  res.json(await identificarCaso(texto, nome));
});

/**
 * Mapa da API (docs/api/rotas.md, gerado do código) para o Claude descobrir
 * a rota de cada ação. Com ?grupo=cases, só aquele grupo.
 */
router.get('/rotas', async (req: Request, res: Response) => {
  const fs = await import('fs/promises');
  const path = await import('path');
  let md: string;
  try {
    md = await fs.readFile(path.resolve(__dirname, '../../docs/api/rotas.md'), 'utf8');
  } catch {
    res.status(503).json({ error: 'O mapa da API não está disponível neste servidor.' });
    return;
  }
  const { filtrarMapaRotas } = await import('../services/claudeConsultas');
  res.json(filtrarMapaRotas(md, String(req.query.grupo || '')));
});

router.get('/casos/:id', async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: 'Caso inválido' }); return; }
  const { resumoDoCaso } = await import('../services/claudeConsultasMysql');
  const r = await resumoDoCaso(id);
  if (!r) { res.status(404).json({ error: 'Caso não encontrado' }); return; }
  res.json(r);
});

// ── Peças pelo Claude (11/12/2026): o CRM lê uma vez e prepara; o Claude só redige ────────

const idDoCaso = (req: Request, res: Response): number | null => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { res.status(400).json({ error: 'Caso inválido' }); return null; }
  return id;
};
const preparando = (segundos: number, o_que: string) => ({
  preparando: true,
  mensagem: `O CRM está ${o_que} (há ${segundos} s). Isso acontece só na primeira vez para os documentos deste cliente. Chame a mesma ferramenta de novo em cerca de 1 minuto.`,
});

/** Plano do cliente: quais contratos entram em cada ação (banco + tese) e o que não tem ação. */
router.get('/casos/:id/plano', async (req: Request, res: Response) => {
  const id = idDoCaso(req, res); if (!id) return;
  const { depsEsteiraMysql, contratosSalvos, acoesDoCliente } = await import('../services/esteiraPecaMysql');
  const { planoDoCliente } = await import('../services/planoDoCliente');
  const { levantarContratos } = await import('../services/esteiraPeca');
  const { preparoClaude } = await import('../services/preparoEmSegundoPlano');
  const caso = await depsEsteiraMysql.caso(id).catch(() => null);
  if (!caso) { res.status(404).json({ error: 'Caso não encontrado' }); return; }
  if (caso.client_id == null) { res.status(400).json({ error: 'O caso não tem cliente cadastrado' }); return; }
  let salvos = await contratosSalvos(caso.client_id);
  if (!salvos.length) {
    // Nunca lidos: lê agora (uma vez para todas as ações do cliente).
    const r = await preparoClaude(`leitura:${caso.client_id}`, () => levantarContratos(id, depsEsteiraMysql));
    if (!r.pronto) { res.json(preparando(r.segundos, `lendo os documentos de ${caso.cliente}`)); return; }
    if (!r.valor.ok) { res.status(422).json({ error: r.valor.message || 'A leitura dos documentos falhou' }); return; }
    salvos = await contratosSalvos(caso.client_id);
  }
  res.json({ cliente: caso.cliente, ...planoDoCliente(salvos, await acoesDoCliente(caso.client_id)) });
});

/** Dossiê da peça: o pedido de redação pronto (ficha, contratos deste banco e tese, cálculos, modelo, regras). */
router.get('/casos/:id/dossie', async (req: Request, res: Response) => {
  const id = idDoCaso(req, res); if (!id) return;
  const { depsEsteiraMysql } = await import('../services/esteiraPecaMysql');
  const { prepararPeca, briefingDaPreparada } = await import('../services/esteiraPeca');
  const { guardarCalculosDaPeca } = await import('../services/calculosDaPecaClaude');
  const { preparoClaude } = await import('../services/preparoEmSegundoPlano');
  const trechos = req.query.trechos === '1' || req.query.trechos === 'true';
  const limite = Number(req.query.limite) || undefined;
  const novo = req.query.novo === '1' || req.query.novo === 'true';
  // Sem etapas de tela: o registro de progresso da esteira é só da tela de produção.
  const deps = { ...depsEsteiraMysql, etapa: undefined };
  try {
    const autor = req.user!.id;
    const r = await preparoClaude(`dossie:${id}:${trechos ? limite || 'sim' : 'nao'}`, async () => {
      const p = await prepararPeca(id, deps);
      // A planilha (mês a mês) e o demonstrativo DESTA peça vão para a ação: o kit leva os que batem com ela.
      const anexos = await guardarCalculosDaPeca(p, autor).catch(() => [] as string[]);
      return { ...briefingDaPreparada(p, { trechos, limite }), anexosGravados: anexos };
    }, { novo });
    if (!r.pronto) { res.json(preparando(r.segundos, 'preparando a peça (leitura dos documentos, contratos do banco, cálculos e modelo)')); return; }
    res.json(r.valor);
  } catch (e: any) {
    res.status(422).json({ error: `Não deu para preparar a peça: ${e?.message || 'erro'}` });
  }
});

/**
 * Lição da peça (17/12/2026): quando a advogada corrige a peça na conversa com o
 * Claude, a correção vira lição PENDENTE, ligada à peça guardada no CRM. Ela aprova
 * ("regra" vale para as próximas peças da área) ou descarta na Mesa. É a regra de
 * que os agentes aprendem com o trabalho manual; nada vira regra sem ela.
 */
router.post('/licoes', async (req: Request, res: Response) => {
  const b = req.body || {};
  const caseId = Number(b.case_id);
  const documentId = Number(b.document_id);
  const titulo = String(b.titulo || '').trim().slice(0, 200);
  const mudou = String(b.mudou || '').trim().slice(0, 4000);
  const regra = String(b.regra || '').trim().slice(0, 2000);
  if (!Number.isInteger(caseId) || caseId <= 0 || !Number.isInteger(documentId) || documentId <= 0) {
    res.status(400).json({ error: 'Informe o caso (case_id) e a peça guardada no CRM (document_id).' }); return;
  }
  if (titulo.length < 3 || mudou.length < 3 || regra.length < 10) {
    res.status(400).json({ error: 'Informe título, o que mudou e a regra (uma frase que valha para as próximas peças).' }); return;
  }
  const { db } = await import('../config/database');
  const [[doc]] = await db.query(
    'SELECT d.id, c.legal_area FROM documents d JOIN cases c ON c.id = d.case_id WHERE d.id = ? AND d.case_id = ?',
    [documentId, caseId],
  ) as any;
  if (!doc) { res.status(404).json({ error: 'Essa peça não está guardada neste caso. Guarde a peça antes (crm_guardar_documento ou crm_enviar_arquivo).' }); return; }
  const [r] = await db.query(
    'INSERT INTO peca_licoes (case_id, area, document_id, titulo, mudou, regra) VALUES (?, ?, ?, ?, ?, ?)',
    [caseId, doc.legal_area || null, documentId, titulo, mudou, regra],
  ) as any;
  res.status(201).json({ id: r.insertId, decisao: 'pendente', mensagem: 'Lição registrada. A Dra. aprova ou descarta na Mesa da peça.' });
});

// ── Peças do meio do processo (17/12/2026, Fase 2): réplica, contrarrazões, recursos, embargos ──

/** Dossiê da próxima peça do caso: ato, prazo, tipo de peça, documento a responder, defesas, modelos e regras. */
router.get('/casos/:id/proxima-peca', async (req: Request, res: Response) => {
  const id = idDoCaso(req, res); if (!id) return;
  const prazoId = Number(req.query.prazo_id) || null;
  const { dossieDaProximaPeca } = await import('../services/pecasIntermediariasMysql');
  const d = await dossieDaProximaPeca(id, { prazoId, trechos: req.query.trechos === '1' || req.query.trechos === 'true' });
  if (!d) { res.status(404).json({ error: 'Caso não encontrado' }); return; }
  res.json(d);
});

const AREAS_DEFESA = ['consumidor', 'trabalhista', 'previdenciario', 'familia', 'civel', 'outro'];
const areaDefesa = (v: unknown) => (AREAS_DEFESA.includes(String(v)) ? String(v) : 'consumidor');

/** Reconhece, sem IA, as defesas do réu no texto da contestação ou do recurso e traz a resposta do escritório. */
router.post('/defesas/detectar', async (req: Request, res: Response) => {
  const texto = String(req.body?.texto || '').slice(0, 400_000);
  if (texto.trim().length < 50) { res.status(400).json({ error: 'Mande o texto da contestação ou do recurso (pelo menos um parágrafo).' }); return; }
  const { defesasNoTexto } = await import('../services/pecasIntermediariasMysql');
  const defesas = await defesasNoTexto(texto, areaDefesa(req.body?.area));
  res.json({
    defesas,
    aviso: defesas.length
      ? 'Responda na ordem da contestação. "aprovada" é a resposta do escritório; "sugerida" ainda não foi aprovada pela Dra.: adapte ao caso.'
      : 'Nenhuma defesa conhecida no texto. Responda cada ponto e registre as respostas novas com crm_registrar_defesa.',
  });
});

router.get('/defesas', async (req: Request, res: Response) => {
  const { catalogoDeDefesas } = await import('../services/pecasIntermediariasMysql');
  const lista = await catalogoDeDefesas(req.query.area ? areaDefesa(req.query.area) : null);
  res.json(lista.map((d) => ({ chave: d.chave, area: d.area, titulo: d.titulo, status: d.status, origem: d.origem, resposta: d.resposta, fundamentos: d.fundamentos })));
});

/** Resposta nova da Dra. a uma defesa (ou nova redação): entra como sugerida, para ela aprovar. */
router.post('/defesas', async (req: Request, res: Response) => {
  const b = req.body || {};
  const titulo = String(b.titulo || '').trim().slice(0, 200);
  const resposta = String(b.resposta || '').trim().slice(0, 6000);
  const sinais = (Array.isArray(b.sinais) ? b.sinais : []).map((s: unknown) => String(s).slice(0, 200)).filter((s: string) => s.trim().length >= 4).slice(0, 10);
  const fundamentos = (Array.isArray(b.fundamentos) ? b.fundamentos : []).map((s: unknown) => String(s).slice(0, 200)).filter(Boolean).slice(0, 15);
  if (titulo.length < 5 || resposta.length < 30) { res.status(400).json({ error: 'Informe o título da defesa e a resposta (pelo menos uma frase completa).' }); return; }
  if (!sinais.length && !b.chave) { res.status(400).json({ error: 'Informe as expressões que mostram essa defesa na contestação (sinais), para o CRM reconhecê-la nas próximas.' }); return; }
  const { registrarDefesa } = await import('../services/pecasIntermediariasMysql');
  try {
    const r = await registrarDefesa({
      chave: b.chave ? String(b.chave) : null, area: areaDefesa(b.area), titulo, sinais, resposta, fundamentos,
      caseId: Number(b.case_id) || null, userId: req.user!.id,
    });
    res.status(201).json({ ...r, mensagem: 'Resposta registrada como sugerida. A Dra. aprova para virar a resposta do escritório.' });
  } catch (e: any) { res.status(400).json({ error: e?.message || 'Não deu para registrar.' }); }
});

/** A Dra. aprova ou descarta uma defesa (só a administração). */
router.patch('/defesas/:chave', async (req: Request, res: Response) => {
  if (req.user?.role !== 'admin') { res.status(403).json({ error: 'Só a Dra. (administração) aprova ou descarta respostas do escritório.' }); return; }
  const status = String(req.body?.status || '');
  if (!['aprovada', 'descartada', 'sugerida'].includes(status)) { res.status(400).json({ error: 'Status: aprovada, descartada ou sugerida.' }); return; }
  const { decidirDefesa } = await import('../services/pecasIntermediariasMysql');
  const ok = await decidirDefesa(String(req.params.chave).slice(0, 60), status as any, req.user!.id);
  res.status(ok ? 200 : 404).json(ok ? { success: true, chave: req.params.chave, status } : { error: 'Defesa não encontrada.' });
});

// ── O escritório pelo Claude (22/12/2026): WhatsApp, prazos e financeiro ────────────────────

router.get('/whatsapp/conversa', requireWhatsappAccess, async (req: Request, res: Response) => {
  const { acharConversa, conversaWhatsapp } = await import('../services/claudeEscritorioMysql');
  const alvo = await acharConversa({ clientId: Number(req.query.client_id) || undefined, telefone: String(req.query.telefone || '') });
  if (!alvo) { res.status(404).json({ error: 'Não achei conversa de WhatsApp com esse contato.' }); return; }
  import('../services/accessLog') // LGPD: mesma trilha de quem abre a conversa na tela
    .then(({ logAccess }) => logAccess({ userId: req.user!.id, userName: req.user!.name, clientId: alvo.clientId, action: 'conversa_whatsapp', ip: req.ip })).catch(() => {});
  res.json(await conversaWhatsapp(alvo, Math.min(200, Math.max(1, Number(req.query.limite) || 40))));
});

/** Só prepara: entra na fila de aprovação, e quem envia é a equipe. */
router.post('/whatsapp/rascunho', requireWhatsappAccess, async (req: Request, res: Response) => {
  const texto = String(req.body?.texto || '').trim(), contexto = String(req.body?.contexto || '').trim();
  if (!texto || !contexto) { res.status(400).json({ error: 'Informe o texto e o contexto da mensagem.' }); return; }
  const { acharConversa } = await import('../services/claudeEscritorioMysql');
  const alvo = await acharConversa({ clientId: Number(req.body?.client_id) || undefined, telefone: String(req.body?.telefone || '') });
  if (!alvo) { res.status(404).json({ error: 'Não achei conversa de WhatsApp com esse contato. Para um primeiro contato, use a tela do WhatsApp.' }); return; }
  const { prepararParaAprovacao } = await import('../services/aprovacaoMensagens');
  const id = await prepararParaAprovacao({ agente: 'claude', phone: alvo.phone, clientId: alvo.clientId, nome: alvo.nome, texto, contexto: `${contexto} (pedido por ${req.user!.name})` });
  res.status(201).json({ rascunho_id: id, enviado: false, contato: alvo.nome, mensagem: 'Pronta para conferir e enviar: WhatsApp, na conversa, ou Escritório virtual → Mensagens para aprovar.' });
});

router.get('/prazos', async (req: Request, res: Response) => {
  const { prazosDoEscritorio } = await import('../services/claudeEscritorioMysql');
  res.json(await prazosDoEscritorio(req.user!, Math.min(120, Math.max(1, Number(req.query.dias) || 15))));
});

router.post('/prazos/tratar', async (req: Request, res: Response) => {
  const numeros = (v: unknown) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
  const acao = req.body?.acao, prazos = numeros(req.body?.prazos), intimacoes = numeros(req.body?.intimacoes), n = prazos.length + intimacoes.length;
  if (!['cumprir', 'confirmar', 'descartar'].includes(acao) || !n) { res.status(400).json({ error: 'Informe a ação (cumprir, confirmar ou descartar) e os ids.' }); return; }
  if (n > 1 && String(req.headers[CABECALHO_CONFIRMADO] || '').toLowerCase() !== 'sim') {
    res.status(428).json({ error: `São ${n} itens de uma vez. Mostre a lista à pessoa, espere o "sim" e repita com confirmado = true.`, code: 'CLAUDE_CONFIRMAR' });
    return;
  }
  const { tratarPrazos } = await import('../services/claudeEscritorioMysql');
  res.json(await tratarPrazos(req.user!, { acao, prazos, intimacoes }));
});

router.get('/financeiro', async (req: Request, res: Response) => {
  const { financeiroDoEscritorio } = await import('../services/claudeEscritorioMysql');
  res.json(await financeiroDoEscritorio(Math.min(12, Math.max(1, Number(req.query.meses) || 3)), req.query.escopo));
});

export default router;
