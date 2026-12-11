/**
 * Programa "CRM Jurídico" para Windows (Electron, 29/11/2026).
 *
 * - Janela própria com o CRM (só navega no endereço do CRM; links externos
 *   abrem no navegador normal; a página não tem acesso ao computador).
 * - Ícone perto do relógio: fechar a janela só esconde; "Sair" encerra.
 * - Ponte do TJES dentro do programa, só no computador que tem a configuração
 *   da ponte (%USERPROFILE%\.crm-ponte-escritorio.json, o do escritório).
 * - Atualização automática (11/12/2026): baixa a versão nova do próprio
 *   servidor do CRM (/programa-windows/) e aplica sem reinstalar.
 */
import { app, BrowserWindow, Menu, Tray, Notification, shell, session, nativeImage } from 'electron';
import electronUpdater from 'electron-updater';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { CRM_PADRAO, dentroDoCrm, podeAbrirFora, permitir, conferirPermissao, textoDaPonte, lerPreferencias, criarAvisoDaPonte, podeAplicarAtualizacao, enderecoDasAtualizacoes } from './regras.js';

const { autoUpdater } = electronUpdater;

const aqui = path.dirname(fileURLToPath(import.meta.url));
const CRM = process.env.CRM_URL || CRM_PADRAO;
const arqPrefs = () => path.join(app.getPath('userData'), 'preferencias.json');
const arqPonte = path.join(os.homedir(), '.crm-ponte-escritorio.json');
// Marca deixada antes de reiniciar para atualizar: o programa volta escondido no relógio.
const arqVoltarOculto = () => path.join(app.getPath('userData'), 'voltar-oculto');

let janela = null;
let bandeja = null;
let saindo = false;
let ponte = null;
let estadoPonte = fs.existsSync(arqPonte) ? null : 'desligada';
let prefs = { iniciarComWindows: true, ponteAtiva: true };
let atualizacao = null; // { versao, baixadaEm } quando já baixou e espera reiniciar
// Só avisa queda que dure 5 min (deploy e piscada do Wi-Fi não contam).
const avisoDaPonte = criarAvisoDaPonte();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => mostrar());
}

app.setAppUserModelId('br.com.orbit.crmjuridico');

function lerPrefs() {
  try { prefs = lerPreferencias(fs.readFileSync(arqPrefs(), 'utf8')); } catch { prefs = lerPreferencias(''); }
}
function salvarPrefs() {
  try { fs.writeFileSync(arqPrefs(), JSON.stringify(prefs, null, 2)); } catch { /* sem disco, segue */ }
}

function aplicarInicioComWindows() {
  // Em desenvolvimento e no teste rápido não mexe na inicialização do Windows.
  if (!app.isPackaged || process.argv.includes('--teste-rapido')) return;
  app.setLoginItemSettings({ openAtLogin: prefs.iniciarComWindows, args: ['--oculto'] });
}

function mostrar() {
  if (!janela) criarJanela();
  if (janela.isMinimized()) janela.restore();
  janela.show();
  janela.focus();
}

function abrirOculto() {
  if (process.argv.includes('--oculto')) return true;
  try { fs.unlinkSync(arqVoltarOculto()); return true; } catch { return false; }
}

function criarJanela(oculto = false) {
  janela = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 600,
    title: 'CRM Jurídico',
    icon: path.join(aqui, 'icones', 'icon.ico'),
    backgroundColor: '#231E1A',
    show: !oculto,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  janela.removeMenu();
  janela.loadURL(CRM);

  // Só o CRM dentro da janela; o resto vai para o navegador.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (dentroDoCrm(url, CRM)) return { action: 'allow' };
    if (podeAbrirFora(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (ev, url) => {
    if (!dentroDoCrm(url, CRM)) { ev.preventDefault(); if (podeAbrirFora(url)) shell.openExternal(url); }
  });

  janela.on('close', (ev) => {
    if (!saindo) { ev.preventDefault(); janela.hide(); }
  });
  janela.on('closed', () => { janela = null; });
}

function montarBandeja() {
  const icone = nativeImage.createFromPath(path.join(aqui, 'recursos', 'bandeja.png'));
  if (!bandeja) {
    bandeja = new Tray(icone);
    bandeja.on('click', () => mostrar());
  }
  bandeja.setToolTip(`CRM Jurídico — ${textoDaPonte(estadoPonte)}`);
  bandeja.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir o CRM', click: () => mostrar() },
    { type: 'separator' },
    { label: textoDaPonte(estadoPonte), enabled: false },
    ...(fs.existsSync(arqPonte) ? [{
      label: 'Fazer a ponte do TJES neste computador', type: 'checkbox', checked: prefs.ponteAtiva,
      click: (item) => { prefs.ponteAtiva = item.checked; salvarPrefs(); prefs.ponteAtiva ? ligarPonte() : desligarPonte(); },
    }] : []),
    {
      label: 'Iniciar com o Windows', type: 'checkbox', checked: prefs.iniciarComWindows,
      click: (item) => { prefs.iniciarComWindows = item.checked; salvarPrefs(); aplicarInicioComWindows(); },
    },
    { type: 'separator' },
    ...(atualizacao ? [{ label: `Reiniciar e atualizar (versão ${atualizacao.versao})`, click: () => aplicarAtualizacao(false) }] : []),
    { label: `Versão ${app.getVersion()}`, enabled: false },
    { label: 'Sair (a ponte do TJES para)', click: () => { saindo = true; desligarPonte(); app.quit(); } },
  ]));
}

function avisarPonte() {
  const r = avisoDaPonte.avaliar(estadoPonte);
  if (!r || !Notification.isSupported()) return;
  const body = r === 'caiu'
    ? 'A ponte do TJES está sem contato com o CRM há 5 minutos (internet do computador ou CRM fora do ar). O programa tenta de novo sozinho.'
    : 'A ponte do TJES voltou. O CRM lê o TJES de novo.';
  new Notification({ title: 'CRM Jurídico', body }).show();
}

function mudarEstadoPonte(e) {
  estadoPonte = e;
  montarBandeja();
  avisarPonte();
}
setInterval(avisarPonte, 30_000).unref?.();

async function ligarPonte() {
  if (ponte || !fs.existsSync(arqPonte)) return;
  try {
    const { rodarPonte, lerConfig } = await import('./ponte/ponte.mjs');
    const { servidor, token } = lerConfig();
    ponte = rodarPonte({ servidor, token, aoMudar: mudarEstadoPonte });
  } catch (e) {
    console.error('ponte do TJES não iniciou:', e?.message || e);
    mudarEstadoPonte('recusada');
  }
}

function desligarPonte() {
  if (ponte) { ponte.parar(); ponte = null; }
  if (fs.existsSync(arqPonte)) mudarEstadoPonte('desligada');
}

// ── Atualização automática ────────────────────────────────────────────────
function aplicarAtualizacao(voltarOculto) {
  if (voltarOculto) { try { fs.writeFileSync(arqVoltarOculto(), '1'); } catch { /* volta com a janela */ } }
  saindo = true;
  desligarPonte();
  autoUpdater.quitAndInstall(true, true); // sem perguntas e abre de novo
}

function conferirSeAplica() {
  if (!atualizacao) return;
  const janelaVisivel = !!janela && janela.isVisible();
  if (podeAplicarAtualizacao({ janelaVisivel, baixadaEm: atualizacao.baixadaEm })) aplicarAtualizacao(true);
}

function ligarAtualizacoes() {
  // Só no programa instalado (em desenvolvimento não há o que atualizar).
  if (!app.isPackaged || process.argv.includes('--teste-rapido')) return;
  autoUpdater.setFeedURL({ provider: 'generic', url: enderecoDasAtualizacoes(CRM) });
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true; // se sair pelo ícone, já sai atualizado
  autoUpdater.on('update-downloaded', (info) => {
    atualizacao = { versao: info.version, baixadaEm: Date.now() };
    montarBandeja();
    conferirSeAplica();
  });
  autoUpdater.on('error', (e) => console.error('atualização:', e?.message || e)); // tenta de novo depois
  const procurar = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(procurar, 60_000).unref?.();
  setInterval(procurar, 4 * 60 * 60_000).unref?.();
  setInterval(conferirSeAplica, 10 * 60_000).unref?.();
}

app.whenReady().then(async () => {
  lerPrefs();
  aplicarInicioComWindows();
  // A página do CRM só ganha as permissões da lista (notificações, área de transferência)
  // e o microfone para o assistente de voz. Câmera, localização e arquivos, nunca.
  session.defaultSession.setPermissionRequestHandler((_wc, permissao, responder, detalhes) => responder(permitir(permissao, detalhes, CRM)));
  session.defaultSession.setPermissionCheckHandler((_wc, permissao, origem, detalhes) => conferirPermissao(permissao, origem, detalhes, CRM));
  criarJanela(abrirOculto());
  montarBandeja();
  ligarAtualizacoes();
  if (prefs.ponteAtiva) await ligarPonte();
  if (process.argv.includes('--teste-rapido')) {
    // Conferência automática: abre, espera o CRM carregar e fecha.
    janela.webContents.once('did-finish-load', () => {
      console.log(`TESTE: carregou ${janela.webContents.getURL()} · título "${janela.getTitle()}" · ${textoDaPonte(estadoPonte)}`);
      setTimeout(() => { saindo = true; desligarPonte(); app.quit(); }, 1500);
    });
  }
});

app.on('window-all-closed', () => { /* continua na bandeja */ });
app.on('before-quit', () => { saindo = true; });
