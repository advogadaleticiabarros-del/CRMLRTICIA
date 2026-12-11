/**
 * Publica a versão nova do programa no servidor do CRM (11/12/2026).
 * Os programas instalados procuram a cada 4 h em /programa-windows/latest.yml,
 * baixam sozinhos e aplicam com a janela escondida (ver regras.js).
 *
 * Uso: suba a "version" do package.json, rode `npm run instalador` e depois
 *   CRM_VPS=usuario@servidor CRM_VPS_CHAVE=~/.ssh/chave npm run publicar
 * (acessos no arquivo local, fora do git).
 *
 * Ordem importa: primeiro o instalador e o blockmap, por último o latest.yml,
 * para nenhum programa ver a versão nova antes de o arquivo estar inteiro.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const pasta = '/home/crmapp/programa-windows';
const destino = process.env.CRM_VPS;
const chave = process.env.CRM_VPS_CHAVE;
if (!destino || !chave) { console.error('Defina CRM_VPS e CRM_VPS_CHAVE.'); process.exit(1); }

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const exe = `CRM-Juridico-Instalador-${version}.exe`;
const arquivos = [exe, `${exe}.blockmap`, 'latest.yml'].map((a) => path.join('dist', a));
for (const a of arquivos) if (!fs.existsSync(a)) { console.error(`Falta ${a}: rode npm run instalador.`); process.exit(1); }
if (!fs.readFileSync(arquivos[2], 'utf8').includes(`version: ${version}`)) { console.error('latest.yml não é desta versão.'); process.exit(1); }

const ssh = (cmd) => execFileSync('ssh', ['-i', chave, destino, cmd], { stdio: 'inherit' });
ssh(`mkdir -p ${pasta}`);
for (const a of arquivos) {
  const nome = path.basename(a);
  execFileSync('scp', ['-i', chave, a, `${destino}:${pasta}/${nome}.novo`], { stdio: 'inherit' });
  ssh(`mv ${pasta}/${nome}.novo ${pasta}/${nome}`);
}
ssh(`chown -R crmapp:crmapp ${pasta} 2>/dev/null; ls -la ${pasta}`);
console.log(`Versão ${version} publicada. Os programas instalados atualizam em até 4 h.`);
