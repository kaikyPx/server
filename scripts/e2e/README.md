# Teste de ponta a ponta com bot oponente

Dois scripts para jogar um duelo real contra um oponente automático, no servidor local.

## Pré-requisitos

- `.env` na raiz com o MySQL configurado e o servidor rodando (`npm run dev`).
- Dependências instaladas na raiz e em `frontend/` (o bot usa o `socket.io-client` do frontend).

## 1. Contas e decks

```bash
node scripts/e2e/setup-accounts.js
```

- Cadastra **TesteFusao** (conta A, para você jogar) e **TesteBot** (conta B, do bot) via `POST /api/auth/register`, com senhas aleatórias.
- Monta um deck ativo para cada uma direto no MySQL (`user_cards`, `decks`, `deck_cards`):
  - A: Polymerization, Flame Manipulator, Masaki, Turtle Oath, Crab Turtle + Monstros Normais; Extra com 3 Flame Swordsman.
  - B: 14 Monstros Normais ×3.
- As credenciais ficam em `scripts/e2e/test-accounts.local.json`, **ignorado pelo git**. Pode rodar de novo: reaproveita as contas (ou recria, se o login falhar) e substitui os decks `E2E …`.

## 2. Bot oponente

```bash
node scripts/e2e/bot.js
```

O bot faz login como TesteBot, conecta o socket (`auth: { token }`), entra na fila casual (`match:find`), joga o Jokenpô (`duel:janken:choose`), escolhe `order: 'second'` se vencer e, no duelo, passa todas as janelas (`CHAIN_PASS`, `FINAL_PHASE_PASS`, `RESOLVE_PENDING_CHOICE`) e encerra os turnos (`SELECT_PHASE END` → `END_TURN`). Sai quando o duelo termina.

Com `--summon` (`node scripts/e2e/bot.js --summon`), o bot também invoca em ataque, na Main Phase 1, um monstro de nível ≤ 4 da mão (um por turno). Serve para testar batalha, destruição e as animações de ataque.

Depois, entre no site com a conta A (credenciais no arquivo local) e procure um duelo casual.

## Variáveis

- `E2E_BASE_URL` — URL do servidor (padrão `http://127.0.0.1:<PORT do .env>`).
