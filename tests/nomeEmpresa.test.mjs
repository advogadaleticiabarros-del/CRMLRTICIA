// "SANTOS", "MENDES" e "MELO" não são empresa (10/12/2026): o detector lia o
// "SA" de SANTOS como S.A. e o "ME" de MENDES como microempresa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCompanyName } from '../dist/services/djen.js';

test('sobrenomes comuns não são empresa', () => {
  for (const n of ['JOANA EVANGELISTA SANTOS', 'JOSENITH PLACIDO DOS SANTOS', 'MARIA MENDES', 'JOAO MELO', 'ANA MEIRELES', 'PEDRO SALES', 'CARLA EPPINGER'])
    assert.equal(isCompanyName(n), false, n);
});

test('empresas continuam reconhecidas', () => {
  for (const n of ['BANCO EXEMPLO S.A.', 'BANCO PINE S/A', 'EXEMPLO COMERCIO LTDA', 'FULANO ME', 'FULANO - ME', 'EXEMPLO EIRELI', 'EXEMPLO EPP', 'FACTA FINANCEIRA S.A. CREDITO', 'CYBER SUITE TECNOLOGIA E INTELIGENCIA ARTIFICIAL LTDA', 'EMPRESA SA'])
    assert.equal(isCompanyName(n), true, n);
});
