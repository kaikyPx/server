# MetaDuel — rolagem nas seleções e imagens de fichas

Base: migração completa para OCGCore, hotfix de seleções e hotfix de nomes/diagnóstico.

## Alterações
- PromptPanel separa cabeçalho, conteúdo rolável (mouse, teclado, toque) e rodapé de ações. Confirmar, Cancelar, Concluir, Passar, Sim/Não, Confirmar zonas/contadores/ordem permanecem fora da rolagem. Ações individuais continuam nos respectivos itens.
- CSS limitado ao modal da arena; não altera a geometria das zonas nem os demais painéis. Em telas pequenas usa o limite de altura do CSS responsivo existente.
- O adaptador identifica fichas pelo tipo da BabelCDB e usa seu próprio ID no endpoint de arte existente. As fichas não precisam pertencer a nenhum deck, loja ou coleção. As imagens são enviadas somente para cartas já reveladas no estado individual do motor.
- Caso a arte externa falhe, o campo, o inspetor e as seleções usam uma imagem SVG local. Há quatro ilustrações de reserva distintas para as fichas de Bode Expiatório; as demais fichas usam uma ilustração genérica. Essas imagens de reserva não são artes oficiais. Os scripts Lua, o catálogo e o banco não foram alterados.

## Instalação
Pare o servidor. Na pasta `~/metaduel-ocgcore-teste/metaduel`, extraia o hotfix. Execute:

```sh
node --test tests/ocgcore-migration.test.js tests/ocgcore-arena-selection.test.js tests/ocgcore-prompt-diagnostics.test.js tests/ocgcore-arena-scroll-tokens.test.js
npm run typecheck:frontend
npm run build:frontend
npm start 2>&1 | tee ~/metaduel-duelos.log
```

Não precisa reinstalar dependências, recompilar o addon, importar cartas nem executar migrations. Atualize o navegador após o build.

## Validações executadas
- 30/30 testes específicos (25 anteriores e cinco novos), incluindo invocação real das quatro fichas de Scapegoat e da ficha de Fiend's Sanctuary, visibilidade para os dois jogadores, bloqueio de fichas em decks, fallback e estrutura do modal.
- TypeScript do projeto React (`tsc --noEmit -p tsconfig.app.json`) e build Vite completos com dependências da base original.
- Chromium headless, componente PromptPanel real com CSS da arena, lista de 40 opções e erro de imagem simulado: seleção da 40ª carta e confirmação do índice 39 em 1600×900, 1280×720, 390×844, 844×390 e 640×360; rodapé dentro da tela e posição preservada ao rolar. Teste isolado do componente, não uma partida completa com Socket.IO e MySQL.
- API externa de imagens não respondeu neste ambiente, portanto não foram verificadas as artes oficiais de cada ficha. O fallback local foi validado no Chromium.
- Suíte histórica integral e duelos completos entre navegadores permanecem pendentes.
