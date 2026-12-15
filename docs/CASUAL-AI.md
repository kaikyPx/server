# MetaDuel IA — homologação casual (beta)

## Comportamento
- Após 20 segundos na fila casual, um tick de 1 segundo procura um adversário virtual, se não houver humano elegível. O tempo de validação do catálogo/deck pode aumentar a espera. Humano tem prioridade durante a preparação; cancelamento e desconexão não fabricam duelos. Limite padrão: 2 partidas simultâneas (inclui preparação e jokenpô); configurável de 1 a 4. Se estiver ocupado, permanece na fila.
- O bot é identificado como MetaDuel IA • Mestre (treino). Jokenpô, relógios, arena, reconexão e OCGCore 11.0 são reaproveitados. Não é um usuário real, não autentica e não aparece na fila ranqueada/torneios/convites.
- Partidas de treino existem em memória, não dão ouro, pontos, missões, XP de clã ou histórico MySQL. Reinício encerra treino em andamento, como o estado nativo não persistido. A fila casual normal entre humanos mantém a economia original.
- Deck de 40 cartas formado a partir do catálogo ativo até 31/12/2002, com preferências de controle/beatdown, validado pela banlist vigente. Não usa deck oculto do adversário. Se não houver cartas válidas suficientes, a fila continua buscando humano.
- IA híbrida local experimental: regras por carta, avaliação tática, busca limitada de sequências de ataques com cenários estimados de DEF oculta, parâmetros escolhidos por autojogo. Não contém código externo, modelo neural GOAT/WindBot ou simulação completa da árvore do motor. O worker recebe somente a visão autorizada do bot e a decisão anterior dele, com limite de heap JS e timeout de 2,5 s; o motor valida as respostas novamente. Falha de decisão encerra treino sem resultado competitivo. O benchmark não prova nível mestre contra humanos nem cobre todos os decks/cartas.

## Homologação WSL
Use uma pasta nova e a configuração do banco de testes isolado. Nunca copie o .env de produção para o WSL. O ZIP é a base de referência 26/11 mais os hotfixes confirmados até animação de recompensas; as dependências devem ser instaladas no Linux. A versão do Zod alterada diretamente na VPS não foi incorporada ao lockfile reconstruído. Não execute scripts antigos de ativação de produção desta base.

```bash
npm ci --include=dev
npm --prefix frontend ci --include=dev
npm run engine:install
METADUEL_CASUAL_AI=0 npm test
npm run typecheck:frontend
npm run build:frontend
```

Inicie com `METADUEL_CASUAL_AI=1 METADUEL_AI_MAX_MATCHES=2 PORT=3001 npm start` após confirmar DB_NAME de testes e desabilitar pagamentos e email. Teste sozinho (20s), dois humanos (pareamento imediato), cancelamento em 19s e durante preparação, ranqueado sozinho (sem IA), empate/vitória no jokenpô, reconexão, desistência, partidas completas, zero recompensas/histórico de treino, e dois treinos simultâneos. Verifique a saúde do motor e o consumo real da máquina.

## VPS
O recurso fica desligado por padrão. Somente depois de homologar no WSL, copie o hotfix, extraia, aguarde encerramento dos duelos e coloque manutenção. `bash /root/hotfix-casual-ai/deploy/install-casual-ai.sh /root/metaduel` verifica hashes, faz backup, instala, testa, compila, reinicia com flag desligada e verifica saúde. Se falhar, tenta restaurar fontes e dist; confira o resultado e o backup. Não altera banco, .env, dependências ou ponte nativa.

Ative explicitamente com `METADUEL_CASUAL_AI=1 METADUEL_AI_MAX_MATCHES=2 pm2 restart metaduel --update-env` e, após saúde confirmada, `pm2 save`. Desative com `METADUEL_CASUAL_AI=0 pm2 restart metaduel --update-env` e `pm2 save` (aguarde fim das partidas antes de reiniciar). Não é necessário reiniciar se ainda não for ativar.

## Evidências locais
`docs/casual-ai-benchmark.json` registra os resultados. A suíte local teve 2198 testes, 2180 aprovados, zero falhas, 18 ignorados; TypeScript e Vite passaram; 11 novos testes, incluindo 12 partidas reais e integração com fixtures SQL. O treinamento experimental (`node scripts/train-casual-ai.js`) fez 36 partidas para seleção do perfil e 24 independentes para avaliação. O perfil escolhido venceu 13 de 24 contra a variante sem busca, com 11 derrotas. Não há validação real em WSL, VPS, navegador conectado ao MySQL nem teste com humanos. Homologação obrigatória antes da ativação.
