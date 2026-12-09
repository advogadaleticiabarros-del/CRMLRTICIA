# Login no navegador "piscando" (09/12/2026)

## Pedido
Jessica: "Não estou conseguindo acessar o CRM online, fica piscando o login." Depois: "quero entrar online [...] corrija, não quero só instalação desktop, online no navegador também tem que funcionar."

## Diagnóstico
- O servidor estava normal (PM2 no ar, último commit publicado).
- No `access.log`, o IP do escritório fazia `POST /api/auth/login 200` várias vezes em segundos. Entre um login e outro, as telas carregavam, mas `GET /api/notifications` e `POST /api/push/subscribe` davam 401, e a tela voltava ao login.
- Com um token novo gerado no servidor, essas rotas responderam 200: o servidor aceitava a sessão.
- O disco C: do computador do escritório estava com 0 MB livres. O navegador não conseguia guardar a sessão.
- A falha no código: em `api()` (`public/app.js`), um único 401 em qualquer chamada fazia logout sem conferir com o servidor.

## Feito
- `api()`: antes de sair por causa de um 401, confere `GET /api/auth/me`. Se a sessão estiver viva, só aquela parte falha e a pessoa continua logada. Se a aba entrou de novo durante a chamada, tenta com o token novo. Leitura e gravação no navegador com try/catch.
- `guardarSessao()`: login com senha, 2FA, Face ID e troca de senha gravam a sessão sem quebrar se o navegador falhar. Logout e o link de redefinir senha também ficaram protegidos.
- Login com Enter repetido ou duplo clique manda um pedido só.
- Runbook com o incidente; ESTADO atualizado.

## Verificado
- `tests/sessaoEntreAbas.test.mjs`: 8 testes. Os 4 novos falharam antes da correção e todos passam depois.
- `npm test`: 1.866 testes, 0 falhas (os de banco ficam para o CI). `npm run lint`: 0 erros.
- Depois do deploy: conferir o CI e o `access.log` sem loop de login.

## Decisões
- A confirmação com o servidor (`/api/auth/me`) acontece só quando chega um 401. Não custa nada no uso normal, e a sessão que caiu de verdade (senha trocada, acesso desativado, "sair de todos") continua levando ao login.

## Pendente
- Liberar espaço no disco C: do computador do escritório. Só com o "sim" da Jessica: temporários, cache do npm e cache do Chrome dão uns 15 a 20 GB. Os Downloads, a Área de Trabalho e os Documentos são arquivos dela.

## Próxima sessão
- Se voltar a piscar: ver o runbook ("tela de login piscando") e o espaço livre do disco.
