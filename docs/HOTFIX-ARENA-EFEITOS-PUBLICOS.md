# Hotfix — contadores, lançamentos e declarações públicas

Base obrigatória: MetaDuel original migrado ao OCGCore, com os hotfixes de seleções, nomes/diagnóstico e rolagem/fichas aplicados. Não se destina ao projeto Reborn independente.

## Alterações
- Contadores no campo: quantidade total obtida do snapshot oficial; animação de adição/remoção por mensagens do motor, sem recalcular regras. Marcador visível para ambos, inclusive na zona de Magia de Campo. Não mostra contadores de carta oculta. O tooltip identifica contadores de Magia e informa quantidades dos demais.
- Moedas e dados: corrigida a rejeição de IDs `duelo-revisão-evento` pelo componente React que esperava IDs antigos de duas partes. Resultados reais, animação de 2 s, revelação em 1,3 s, resultados múltiplos preservados. Modo leve mostra resultado imediatamente; nenhum aviso bloqueia cliques ou altera o relógio.
- Declarações: mensagens HINT_RACE, HINT_ATTRIB, HINT_CODE e HINT_NUMBER confirmadas pelo motor. Tipo de carta (Monstro, Magia, Armadilha) publicado apenas quando o prompt de opção tem a indicação específica HINTMSG_CARDTYPE e as opções autorizadas são desses tipos. Nome da carta em português quando disponível no tradutor já existente; imagem pelo ID público e nome canônico como fallback. Aviso de 3 s e registro no log. Não divulga o prompt privado nem escolhas genéricas.
- Sem alterações no banco, catálogo, loja, regras Lua ou biblioteca nativa. O TypeScript do adaptador e os dois JS compilados correspondentes estão no pacote. O visual recupera a contagem atual após reconectar, sem repetir avisos antigos na abertura da arena. Lacunas de revisão não reproduzem animações antigas. Se um evento ocorrer e a partida encerrar imediatamente, a tela de resultado poderá substituir a animação; o log permanece com o resultado.

## Instalação local
Com o servidor parado, extraia na raiz `~/metaduel-ocgcore-teste/metaduel`.

```bash
node --test tests/ocgcore-migration.test.js tests/ocgcore-arena-selection.test.js tests/ocgcore-prompt-diagnostics.test.js tests/ocgcore-arena-scroll-tokens.test.js tests/ocgcore-public-fx.test.js
npm run typecheck:frontend
npm run build:frontend
npm start 2>&1 | tee ~/metaduel-duelos.log
```

## Validação
39 testes específicos aprovados (30 anteriores e 9 novos). O motor nativo real foi usado para Breaker, Cup of Ace, Graceful Dice, Prohibition, DNA Surgery, DNA Transplant, Reversal Quiz e Reasoning. DNA Transplant é uma carta posterior a 2003 utilizada exclusivamente no fixture do motor, sem expansão de catálogo. Também foram testados eventos múltiplos, referências de zona e filtragem de hints. TypeScript do app React e build Vite aprovados, além de compilação isolada dos módulos TypeScript do adaptador. Testes isolados de componentes React no Chromium, com estado simulado em 1600×900, 390×844 e 844×390, verificaram resultados, modo leve, contador, aviso traduzido e cliques. A arte da declaração foi simulada no teste de navegador. A suíte histórica completa e duelos reais via Socket.IO/MySQL não foram executados nesta entrega; validar localmente. O número total de contadores é exibido, sem nomes individuais de todos os tipos raros de contador.
