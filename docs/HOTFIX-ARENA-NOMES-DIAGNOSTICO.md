# MetaDuel — nomes de seleções e diagnóstico de duelos

Base: versão migrada para OCGCore + MetaDuel_hotfix_arena_selecoes.zip. Não aplicar sobre Reborn ou motor JavaScript antigo. Não altera MySQL, catálogo anual, assets, versão nativa ou scripts Lua.

## Alterações

- Tipos de monstro e atributos são identificados pelo bit real do protocolo, inclusive máscaras de 64 bits; mantém as opções autorizadas pelo motor, sem filtrar tipos modernos arbitrariamente.
- Opções textuais resolvem IDs de descrição via strings da BabelCDB (code << 20 | index) e identificadores de sistema conferidos nos scripts oficiais. Correntes e efeitos distintos recebem a descrição disponível. Números que representam níveis/quantidades/valores continuam números. Quando a fonte não tem descrição, a interface indica explicitamente alternativa sem descrição em vez de adivinhar. Textos originais da BabelCDB podem estar em inglês.
- Comando manual de embaralhar mão removido da interface e bloqueado no servidor. Embaralhamentos determinados por efeitos permanecem nativos.
- MSG_RANDOM_SELECTED (81) e MSG_CARD_SELECTED (80) validados e descartados como notificações visuais, sem publicar referências privadas. Delinquent Duo reproduzia o erro 81 na versão anterior; passou após a correção.
- MSG_SORT_CHAIN (21) e MSG_SORT_CARD (25) agora têm seleção de ordem por imagens e nome, com índices transformados em ranks conforme playerop.cpp e processor.cpp. A escolha é entregue exclusivamente ao jogador autorizado.
- Falhas nativas/de protocolo/snapshot agora produzem uma linha de console `[duel:engine-failure]` com duelId, etapa, código, messageType, revision, turn, phase, promptKind e até 32 tipos de mensagem. Nenhum buffer, código de carta, senha ou conteúdo privado é registrado. A arena mantém mensagem genérica, sem prêmio. Mensagens ainda desconhecidas continuam bloqueadas.
- As duas partidas históricas não podem ser diagnosticadas retrospectivamente sem os registros de erro; as correções eliminam causas comprovadas, não todas as possíveis falhas do motor.

## Instalação

Parar servidor, extrair o hotfix na raiz da instalação migrada. Executar:

```bash
node --test tests/ocgcore-migration.test.js tests/ocgcore-arena-selection.test.js tests/ocgcore-prompt-diagnostics.test.js
npm run typecheck:frontend
npm run build:frontend
npm start
```

25 testes específicos aprovados no ambiente de desenvolvimento. TypeScript do aplicativo (`node frontend/node_modules/typescript/bin/tsc --noEmit -p frontend/tsconfig.app.json`) e Vite build (executável direto) aprovados. O wrapper .bin/tsc no ambiente de desenvolvimento estava com link desreferenciado; usou-se o binário direto. Não houve teste interativo de navegador/MySQL nem execução completa da suíte histórica nesta entrega.

## Diagnóstico no WSL

Se houver nova interrupção, iniciar o servidor com `npm start 2>&1 | tee ~/metaduel-duelos.log` e procurar `grep -F '[duel:engine-failure]' ~/metaduel-duelos.log`. Enviar apenas as linhas relevantes e informar a carta/jogada anterior, sem credenciais. O arquivo de log pode conter outros dados do servidor; não publicar integralmente.
