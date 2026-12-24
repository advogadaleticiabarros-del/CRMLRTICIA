import express, { Request, Response, NextFunction } from 'express';
import 'express-async-errors'; // captura erros de rotas async e envia ao error handler
import { versionarIndexHtml } from './utils/versionarIndexHtml';
import cors from 'cors';
import compression from 'compression';
import path from 'path';
import fs from 'fs';
import { env } from './config/env';
import { authenticate, requireStaff, requireWhatsappAccess, requireAdmin, requireFinanceiro } from './middleware/auth';
import { licencaSaas, exigirLicencaParaGravar } from './services/licencaSaasMysql';
import { usoIaDoMes } from './services/usoIa';

// Rotas já existentes
import cockpitDashboard from './routes/dashboards/cockpit';
import comercialDashboard from './routes/dashboards/comercial';
import clienteDashboard from './routes/dashboards/cliente';
import processualDashboard from './routes/dashboards/processual';
import monitoramentoDashboard from './routes/dashboards/monitoramento';
import agendaDashboard from './routes/dashboards/agenda';
import financeiroDashboard from './routes/dashboards/financeiro';
import relatorioMensalDashboard from './routes/dashboards/relatorioMensal';
import producaoDashboard from './routes/dashboards/producao';
import parceriaMensalDashboard from './routes/dashboards/parceriaMensal';
import resultadosDashboard from './routes/dashboards/resultados';
import okrDashboard from './routes/dashboards/okr';
import calendarRoutes from './routes/calendar';
import notificationRoutes from './routes/notifications';
import authRoutes from './routes/auth';
import clientRoutes from './routes/clients';
import buscaRoutes from './routes/busca';
import hojeRoutes from './routes/hoje';
import escritorioRoutes from './routes/escritorio';
import tvRoutes from './routes/tv';
import { tvPublicoRoutes, tvAparelhosRoutes, autenticarTvOuEquipe } from './routes/tvAparelhos';
import errosRoutes from './routes/erros';
import cerebroRoutes from './routes/cerebro';
import leisRoutes from './routes/leis';
import atendenteRoutes from './routes/atendente';
import intakeRoutes from './routes/intakes';
import leadRoutes from './routes/leads';
import propostaRoutes from './routes/propostas';
import caseRoutes from './routes/cases';
import deadlineRoutes from './routes/deadlines';
import taskRoutes from './routes/tasks';
import financialRoutes from './routes/financial';
import fiscalRoutes from './routes/fiscal';
import receitaRoutes from './routes/receitas';
import parcelaRoutes from './routes/parcelas';
import acordoRoutes from './routes/acordos';
import repasseRoutes from './routes/repasses';
import inadimplenciaRoutes from './routes/inadimplencias';
import auditoriaFinanceiraRoutes from './routes/auditoria-financeira';
import cashflowRoutes from './routes/cashflow';
import bankStatementRoutes from './routes/bankStatement';
import cardStatementRoutes from './routes/cardStatement';
import awardsRoutes from './routes/awards';
import leadPublicRoutes from './routes/lead-public';
import userRoutes from './routes/users';
import portalRoutes from './routes/portal';
import meRoutes from './routes/me';
import dativeRoutes from './routes/dative';
import contractRoutes from './routes/contracts';
import lawyerRoutes from './routes/lawyers';
import processRoutes from './routes/processes';
import detectedDeadlineRoutes from './routes/detected-deadlines';
import relatorioIntimacoesRoutes from './routes/relatorio-intimacoes';
import journeyRoutes from './routes/journey';
import controladoriaRoutes from './routes/controladoria';
import correspondenteRoutes from './routes/correspondente';
import documentRoutes from './routes/documents';
import pecaModelosRoutes from './routes/pecaModelos';
import mesaRoutes from './routes/mesa';
import tarefasRoutes from './routes/tarefas';
import loteRoutes from './routes/lote';
import jobHealthRoutes from './routes/jobHealth';
import retentionRoutes from './routes/retention';
import securityStatusRoutes from './routes/securityStatus';
import accessLogsRoutes from './routes/accessLogs';
import aiRoutes from './routes/ai';
import automationRoutes from './routes/automation';
import pushRoutes from './routes/push';
import partnerRoutes from './routes/partners';
import emailIntakeRoutes from './routes/emailIntake';
import signPublicRoutes from './routes/sign-public';
import propostaPublicRoutes from './routes/propostas-public';
import agendaPublicRoutes from './routes/agenda-public';
import backupRoutes from './routes/backup';
import briefingRoutes from './routes/briefing';
import metricsRoutes from './routes/metrics';
import officeSettingsRoutes from './routes/office-settings';
import goalsRoutes from './routes/goals';
import phonebookRoutes from './routes/phonebook';
import paymentsRoutes from './routes/payments';
import partnerPortalRoutes from './routes/partner-portal';
import whatsappQueueRoutes from './routes/whatsapp-queue';
import whatsappWebhookRoutes from './routes/whatsapp-webhook';
import asaasWebhookRoutes from './routes/asaas-webhook';
import whatsappInstanceRoutes, { mediaHandler } from './routes/whatsapp-instance';
import courtEmailMonitorRoutes from './routes/courtEmailMonitor';
import mniRoutes from './routes/mni';
import mniPonteRoutes from './routes/mniPonte';
import claudeRoutes from './routes/claude';
import claudeChavesRoutes from './routes/claudeChaves';
import { rotasPublicasConector, rotasAprovacaoConector } from './routes/conectorClaude';
import vozRoutes from './routes/voz';
import obsidianPonteRoutes from './routes/obsidianPonte';
import andamentosRoutes from './routes/andamentos';
import atividadeRoutes from './routes/atividade';
import { registrarAtividade } from './services/atividadesMysql';
import { googleOAuthCallback } from './routes/google-callback';

export function createApp() {
  const app = express();
  // Atrás do nginx da VPS (1 salto): req.ip vem do X-Forwarded-For que o nginx
  // grava. `true` confiava em QUALQUER cabeçalho X-Forwarded-For — quem forjasse
  // o cabeçalho trocava de IP a cada tentativa e furava o limite de tentativas do login.
  app.set('trust proxy', 1);
  app.disable('x-powered-by'); // não anunciar "Express" para quem procura brecha

  app.use(compression()); // gzip nas respostas (HTML/JS/CSS/JSON) — reduz transferência
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true, exposedHeaders: ['X-Renew-Token'] }));

  // Headers de segurança (sistema com dados pessoais — LGPD)
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Câmera segue bloqueada (nenhuma tela do CRM usa). Microfone (gravação de
    // áudio no WhatsApp) e geolocalização (registrada na assinatura eletrônica,
    // assinar.html — prova jurídica de onde o signatário assinou) precisam
    // funcionar, mas só pra este domínio — nunca em iframe de terceiro.
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(self)');
    // HTTPS obrigatório por 1 ano no navegador (sem includeSubDomains: o site e
    // outros subdomínios do escritório não são deste servidor).
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    // CSP mínima e segura (23/11/2026): ninguém embute o CRM em outra página,
    // nada de plugins (<object>) e nada de trocar a base dos links. Não restringe
    // scripts ainda: a tela usa onclick inline em muitos pontos.
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    next();
  });
  app.use(express.json({ limit: '20mb' })); // ingestão DJEN pode trazer muitas publicações
  app.use(express.urlencoded({ extended: true }));

  // Health check (público)
  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'crm-juridico', timestamp: new Date().toISOString() });
  });

  // Contador de atividades e tempo (17/12/2026): grava depois da resposta, sem atrasar.
  app.use('/api', registrarAtividade);

  // CRM vendido como assinatura (22/12/2026): em só leitura recusa gravações e expõe a
  // situação para o aviso da tela. No CRM da Dra. (modo casa) não faz nada.
  app.use('/api', exigirLicencaParaGravar);
  app.get('/api/licenca', authenticate, (_req: Request, res: Response) => {
    const l = licencaSaas.atual();
    res.json({ ...l, uso_ia_mes: l.modo === 'casa' ? null : usoIaDoMes() });
  });

  // Conector do Claude por login (30/11/2026): /mcp, OAuth e a tela de autorizar.
  // Público: cada rota confere o próprio token (routes/conectorClaude.ts).
  app.use(rotasPublicasConector);

  // Autenticação (login público; /me, register e password tratam auth internamente)
  app.use('/api/auth', authRoutes);

  // Callback OAuth do Google — PÚBLICO (Google redireciona sem JWT; usa state)
  app.get('/api/calendar/google/callback', googleOAuthCallback);

  // Assinatura eletrônica — PÚBLICO (signatário acessa por link, sem login)
  // Ponte do escritório → TJES — chave própria (MNI_PONTE_TOKEN), sem login de usuário
  app.use('/api/mni-ponte', mniPonteRoutes);
  // Ponte do Obsidian (cofre ↔ CRM) — chave própria (OBSIDIAN_PONTE_TOKEN), sem login de usuário
  app.use('/api/obsidian-ponte', obsidianPonteRoutes);

  app.use('/api/public/tv', tvPublicoRoutes);   // TV pede o código para ser liberada
  app.use('/api/public', signPublicRoutes);
  app.use('/api/public', propostaPublicRoutes); // proposta pública (link p/ cliente)
  app.use('/api/public', leadPublicRoutes);     // formulário do site/blog → lead no funil
  app.use('/api/public', agendaPublicRoutes);   // agendamento self-service de consulta
  app.use('/api/public', whatsappWebhookRoutes); // eventos da Uazapi (mensagens recebidas)
  app.use('/api/public', asaasWebhookRoutes);    // eventos de pagamento do Asaas

  // ── Portal do Cliente (papel 'cliente' — escopo isolado por client_id) ────
  app.use('/api/portal',                authenticate, portalRoutes);
  app.use('/api/partner-portal',        authenticate, partnerPortalRoutes);

  // ── Administração de usuários (somente admin) ─────────────────────────────
  app.use('/api/users',                 authenticate, requireAdmin, userRoutes);

  // ── Rotas de gestão (equipe do escritório — bloqueadas para 'cliente') ────
  app.use('/api/me',                    authenticate, requireStaff, meRoutes);
  app.use('/api/clients',               authenticate, requireStaff, clientRoutes);
  // Busca global ("assistente de bolso", 29/09/2026): cliente OU processo,
  // com a última movimentação já na resposta — usada pela busca do celular.
  app.use('/api/busca',                 authenticate, requireStaff, buscaRoutes);
  app.use('/api/hoje',                  authenticate, requireStaff, hojeRoutes);
  app.use('/api/escritorio',            authenticate, requireStaff, escritorioRoutes);
  app.use('/api/tv',                    autenticarTvOuEquipe, tvRoutes); // chave da TV (só GET) ou equipe
  app.use('/api/tv-aparelhos',          authenticate, requireStaff, requireWhatsappAccess, tvAparelhosRoutes);
  app.use('/api/claude',                claudeRoutes); // extensão do Claude Desktop: chave própria (routes/claude.ts)
  app.use('/api/claude-chaves',         authenticate, requireStaff, claudeChavesRoutes);
  app.use('/api/claude-conector',       authenticate, requireStaff, rotasAprovacaoConector); // tela "Autorizar o Claude"
  app.use('/api/voz',                   authenticate, requireStaff, requireWhatsappAccess, vozRoutes); // assistente de voz (só leitura)
  app.use('/api/erros',                 authenticate, errosRoutes);
  app.use('/api/cerebro',               authenticate, requireStaff, cerebroRoutes);
  app.use('/api/leis',                  authenticate, requireStaff, leisRoutes);
  app.use('/api/atendente',             authenticate, requireStaff, atendenteRoutes);
  app.use('/api/intakes',               authenticate, requireStaff, intakeRoutes);
  app.use('/api/leads',                 authenticate, requireStaff, leadRoutes);
  app.use('/api/propostas',             authenticate, requireStaff, propostaRoutes);
  app.use('/api/cases',                 authenticate, requireStaff, caseRoutes);
  app.use('/api/deadlines',             authenticate, requireStaff, deadlineRoutes);
  app.use('/api/automation',            authenticate, requireAdmin, automationRoutes);
  app.use('/api/push',                  authenticate, pushRoutes);
  app.use('/api/partners',              authenticate, requireStaff, partnerRoutes);
  app.use('/api/email-intake',          authenticate, requireStaff, emailIntakeRoutes);
  app.use('/api/court-email-monitor',   authenticate, requireStaff, courtEmailMonitorRoutes);
  app.use('/api/mni',                   authenticate, requireAdmin, mniRoutes);
  app.use('/api/andamentos',            authenticate, requireStaff, andamentosRoutes);
  app.use('/api/tasks',                 authenticate, requireStaff, taskRoutes);
  app.use('/api/financial',             authenticate, requireStaff, requireFinanceiro, financialRoutes);
  app.use('/api/fiscal',                authenticate, requireStaff, requireFinanceiro, fiscalRoutes);
  app.use('/api/whatsapp-queue',        authenticate, requireStaff, requireWhatsappAccess, whatsappQueueRoutes);
  // Mídia do WhatsApp com link ASSINADO (HMAC, 24h) — sem assinatura, cai no login
  app.get('/api/whatsapp-instance/media/:id', mediaHandler as any);
  app.use('/api/whatsapp-instance',     authenticate, requireStaff, requireWhatsappAccess, whatsappInstanceRoutes);
  app.use('/api/receitas',              authenticate, requireStaff, requireFinanceiro, receitaRoutes);
  app.use('/api/parcelas',              authenticate, requireStaff, requireFinanceiro, parcelaRoutes);
  app.use('/api/acordos',               authenticate, requireStaff, requireFinanceiro, acordoRoutes);
  app.use('/api/repasses',              authenticate, requireStaff, requireFinanceiro, repasseRoutes);
  app.use('/api/inadimplencias',        authenticate, requireStaff, requireFinanceiro, inadimplenciaRoutes);
  app.use('/api/cashflow',              authenticate, requireStaff, requireFinanceiro, cashflowRoutes);
  app.use('/api/bank-statement',        authenticate, requireStaff, requireFinanceiro, bankStatementRoutes);
  app.use('/api/card-statement',        authenticate, requireStaff, requireFinanceiro, cardStatementRoutes);
  app.use('/api/awards',                authenticate, requireStaff, awardsRoutes);
  app.use('/api/auditoria-financeira',  authenticate, requireStaff, requireFinanceiro, auditoriaFinanceiraRoutes);
  app.use('/api/dative',                authenticate, requireStaff, dativeRoutes);
  app.use('/api/contracts',             authenticate, requireStaff, contractRoutes);
  app.use('/api/lawyers',               authenticate, requireAdmin, lawyerRoutes);
  app.use('/api/backup',                authenticate, requireAdmin, backupRoutes);
  app.use('/api/briefing',              authenticate, requireAdmin, briefingRoutes);
  app.use('/api/metrics',               authenticate, requireStaff, metricsRoutes);
  app.use('/api/office-settings',       authenticate, requireAdmin, officeSettingsRoutes);
  app.use('/api/goals',                 authenticate, requireStaff, goalsRoutes);
  app.use('/api/phonebook',             authenticate, requireStaff, phonebookRoutes);
  app.use('/api/payments',              authenticate, requireStaff, requireFinanceiro, paymentsRoutes);
  app.use('/api/processes',             authenticate, requireStaff, processRoutes);
  app.use('/api/prazos-detectados',     authenticate, requireStaff, detectedDeadlineRoutes);
  app.use('/api/relatorio-intimacoes',  authenticate, requireAdmin, relatorioIntimacoesRoutes);
  app.use('/api/journey',               authenticate, requireStaff, journeyRoutes);
  app.use('/api/controladoria',         authenticate, requireStaff, controladoriaRoutes);
  app.use('/api/correspondente',        authenticate, requireStaff, correspondenteRoutes);
  app.use('/api/documents',             authenticate, requireStaff, documentRoutes);
  app.use('/api/peca-modelos',          authenticate, requireStaff, pecaModelosRoutes);
  app.use('/api/mesa',                  authenticate, requireStaff, mesaRoutes);
  app.use('/api/tarefas',               authenticate, requireStaff, tarefasRoutes);
  app.use('/api/lote',                  authenticate, requireStaff, loteRoutes);
  app.use('/api/job-health',            authenticate, requireStaff, jobHealthRoutes);
  app.use('/api/retention',             authenticate, requireAdmin, retentionRoutes);
  app.use('/api/security',              authenticate, requireAdmin, securityStatusRoutes);
  app.use('/api/access-logs',           authenticate, requireAdmin, accessLogsRoutes);
  app.use('/api/atividade',             authenticate, requireStaff, atividadeRoutes);
  app.use('/api/ai',                    authenticate, requireStaff, aiRoutes);
  app.use('/api/dashboards/cockpit',    authenticate, requireStaff, cockpitDashboard);
  app.use('/api/dashboards/relatorio-mensal', authenticate, requireStaff, relatorioMensalDashboard);
  app.use('/api/dashboards/comercial',  authenticate, requireStaff, comercialDashboard);
  app.use('/api/dashboards/cliente',    authenticate, requireStaff, clienteDashboard);
  app.use('/api/dashboards/processual', authenticate, requireStaff, processualDashboard);
  app.use('/api/dashboards/monitoramento', authenticate, requireStaff, monitoramentoDashboard);
  app.use('/api/dashboards/agenda',     authenticate, requireStaff, agendaDashboard);
  app.use('/api/dashboards/financeiro', authenticate, requireStaff, requireFinanceiro, financeiroDashboard);
  app.use('/api/dashboards/producao',   authenticate, requireStaff, producaoDashboard);
  app.use('/api/dashboards/parceria-mensal', authenticate, requireStaff, parceriaMensalDashboard);
  app.use('/api/dashboards/resultados', authenticate, requireStaff, resultadosDashboard);
  app.use('/api/dashboards/okr',       authenticate, requireStaff, okrDashboard);
  app.use('/api/calendar',              authenticate, requireStaff, calendarRoutes);
  app.use('/api/notifications',         authenticate, notificationRoutes);

  // ── Frontend (arquivos estáticos) ─────────────────────────────────────────
  const publicDir = path.join(__dirname, '..', 'public');

  // Atualizações do programa para Windows (11/12/2026): o programa instalado lê
  // latest.yml daqui e baixa a versão nova sozinho. A pasta fica fora do git
  // (instalador de ~120 MB), preenchida por `desktop/publicar.mjs`. Sem cache,
  // para a versão nova aparecer na hora; Arquivo que não existe: 404.
  app.use('/programa-windows', express.static(
    process.env.PROGRAMA_WINDOWS_DIR || '/home/crmapp/programa-windows',
    { etag: true, maxAge: 0, index: false, dotfiles: 'deny' },
  ));
  app.use('/programa-windows', (_req: Request, res: Response) => { res.status(404).end(); });
  // Assets com revalidação (ETag): maxAge 0 força o browser a SEMPRE perguntar
  // ao servidor antes de usar o cache — se nada mudou, o servidor responde 304
  // (barato, sem corpo), então continua evitando rebaixar ~175KB à toa.
  app.use(express.static(publicDir, { etag: true, lastModified: true, maxAge: 0, index: false }));

  // Biblioteca cliente do WebAuthn (helper fino sobre navigator.credentials,
  // usada no login/cadastro por Face ID) — servida direto do pacote instalado
  // em vez de copiada pra /public, pra ficar em sincronia com o npm install.
  app.use('/vendor/simplewebauthn', express.static(
    path.join(__dirname, '..', 'node_modules', '@simplewebauthn', 'browser', 'dist', 'bundle'),
    { etag: true, maxAge: '7d' }
  ));

  // BUILD_ID muda a cada deploy (o processo reinicia) — usado como ?v= nos
  // <script src> do index.html. Isso é o que garante de verdade que uma
  // aba nova NUNCA rode JS de um deploy anterior: cada deploy vira uma URL
  // literalmente diferente, então nenhuma camada de cache (browser, extensão,
  // proxy) pode confundir uma com a outra — só confiar em Cache-Control/ETag
  // não bastou (foi o que causou a tela do WhatsApp e o Kanban parecerem
  // "sumidos" logo depois de um deploy).
  const BUILD_ID = String(Date.now());
  let indexHtmlCache: string | null = null;
  function indexHtmlVersionado(): string {
    if (!indexHtmlCache) {
      const raw = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
      indexHtmlCache = versionarIndexHtml(raw, BUILD_ID);
    }
    return indexHtmlCache;
  }

  app.get('/', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(indexHtmlVersionado());
  });

  // Páginas da TV com o script versionado pelo BUILD_ID, igual ao index.html:
  // a TV Samsung (Tizen) continuou rodando o tv.js antigo do cache depois do
  // deploy (19/11/2026) e nunca mostrou o código para liberar.
  const paginasTv = new Map<string, string>();
  const paginaTvVersionada = (arquivo: string): string => {
    if (!paginasTv.has(arquivo)) paginasTv.set(arquivo, versionarIndexHtml(fs.readFileSync(path.join(publicDir, arquivo), 'utf8'), BUILD_ID));
    return paginasTv.get(arquivo)!;
  };

  // Liberar a TV pelo celular (public/tv-liberar.html)
  app.get('/tv/liberar', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(paginaTvVersionada('tv-liberar.html'));
  });

  // Tela da TV do escritório (public/tv.html): endereço curto /tv
  app.get('/tv', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(paginaTvVersionada('tv.html'));
  });

  // 404 apenas para rotas /api desconhecidas
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Rota não encontrada' });
  });

  // SPA fallback: qualquer outra rota devolve o index.html (versionado, mesma razão acima)
  app.get('*', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(indexHtmlVersionado());
  });

  // Error handler global
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    // Trava do Claude: mensagem a cliente sem confirmação não é erro do sistema.
    if ((err as any)?.code === 'CLAUDE_CONFIRMAR_ENVIO') {
      res.status(428).json({ error: err.message, code: 'CLAUDE_CONFIRMAR' });
      return;
    }
    console.error('Erro não tratado:', err.message);
    res.status(500).json({ error: 'Erro interno do servidor' });
    // Rastreador de erros (Dr. Bento): grava, agrupa e avisa a equipe.
    import('./services/errosServico').then((m) => m.registrarErro({
      origem: 'servidor', mensagem: err.message, pilha: err.stack || null, rota: `${req.method} ${req.originalUrl || req.url}`, usuario: req.user?.name || null,
    })).catch(() => {});
  });

  return app;
}
