/**
 * Composição PNG do Main + Extra para compartilhar o deck (porte do deck-share-image-016119).
 * Só usa Canvas 2D e imagens servidas pela mesma origem (/api/deck-share-art/:id), então o
 * canvas não fica contaminado por CORS e nada depende de eval/new Function (CSP script-src 'self').
 */

export interface DeckShareCard {
  id: number;
  name: string;
}

export interface DeckShareInput {
  name: string;
  main: DeckShareCard[];
  extra: DeckShareCard[];
}

export interface DeckShareResult {
  blob: Blob;
  missing: number;
  width: number;
  height: number;
}

const WIDTH = 2000;
const MARGIN = 72;
const COLUMNS = 10;
const GAP = 12;
const HEADER = 232;
const CARD_HEIGHT = 254;
const LABEL_HEIGHT = 35;
const CELL_WIDTH = (WIDTH - 2 * MARGIN - (COLUMNS - 1) * GAP) / COLUMNS;
const SLOT_HEIGHT = CARD_HEIGHT + LABEL_HEIGHT + GAP;
const ART_TIMEOUT_MS = 9000;
const ART_CONCURRENCY = 5;

function normalize(deck: DeckShareInput): DeckShareInput {
  const sanitize = (list: DeckShareCard[], max: number) =>
    list.slice(0, max).map((card) => ({
      id: Number(card.id),
      name: String(card.name || `Carta #${card.id || '?'}`).slice(0, 70),
    }));
  return {
    name: String(deck.name || 'Meu deck').slice(0, 100),
    main: sanitize(deck.main, 60),
    extra: sanitize(deck.extra, 15),
  };
}

export function deckShareArtPath(id: number): string | null {
  return Number.isSafeInteger(id) && id > 0 && id <= 9_999_999_999 ? `/api/deck-share-art/${id}` : null;
}

function measureLayout(deck: DeckShareInput) {
  const mainRows = Math.max(1, Math.ceil(deck.main.length / COLUMNS));
  const extraRows = Math.max(1, Math.ceil(deck.extra.length / COLUMNS));
  const mainTop = HEADER + 66;
  const extraTop = mainTop + mainRows * SLOT_HEIGHT + 108;
  return { width: WIDTH, height: extraTop + extraRows * SLOT_HEIGHT + 82, mainTop, extraTop };
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function textEllipsis(ctx: CanvasRenderingContext2D, value: string, maxWidth: number): string {
  let text = String(value);
  if (ctx.measureText(text).width <= maxWidth) return text;
  while (text.length > 1 && ctx.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1);
  return `${text}…`;
}

function drawHeading(ctx: CanvasRenderingContext2D, title: string, subtitle: string, total: number, y: number) {
  ctx.fillStyle = '#debd71';
  ctx.font = '800 23px system-ui,sans-serif';
  ctx.fillText(subtitle, MARGIN, y);
  ctx.fillStyle = '#f5f4e8';
  ctx.font = 'bold 34px system-ui,sans-serif';
  ctx.fillText(title, MARGIN, y + 41);
  ctx.fillStyle = '#bbd4d4';
  ctx.font = 'bold 26px system-ui,sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${total} CARTAS`, WIDTH - MARGIN, y + 39);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(102,228,200,.24)';
  ctx.fillRect(MARGIN, y + 55, WIDTH - 2 * MARGIN, 2);
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  card: DeckShareCard,
  image: HTMLImageElement | null,
  x: number,
  y: number,
) {
  ctx.fillStyle = '#0a1d27';
  roundedRect(ctx, x - 3, y - 3, CELL_WIDTH + 6, CARD_HEIGHT + LABEL_HEIGHT + 7, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(125,210,185,.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (image) {
    ctx.drawImage(image, x, y, CELL_WIDTH, CARD_HEIGHT);
  } else {
    ctx.fillStyle = '#102e36';
    ctx.fillRect(x, y, CELL_WIDTH, CARD_HEIGHT);
    ctx.fillStyle = '#4b8691';
    ctx.font = 'bold 65px system-ui,sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✦', x + CELL_WIDTH / 2, y + CARD_HEIGHT / 2);
    ctx.fillStyle = '#d3d9d0';
    ctx.font = 'bold 17px system-ui,sans-serif';
    ctx.fillText(`#${Number.isSafeInteger(card.id) ? card.id : '?'}`, x + CELL_WIDTH / 2, y + CARD_HEIGHT - 14);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = '#081b25';
  ctx.fillRect(x, y + CARD_HEIGHT, CELL_WIDTH, LABEL_HEIGHT);
  ctx.fillStyle = '#e0eee9';
  ctx.font = 'bold 14px system-ui,sans-serif';
  ctx.fillText(textEllipsis(ctx, card.name, CELL_WIDTH - 12), x + 6, y + CARD_HEIGHT + 22);
}

function loadArt(id: number): Promise<HTMLImageElement | null> {
  const path = deckShareArtPath(id);
  if (!path) return Promise.resolve(null);
  return new Promise((resolve) => {
    const art = new Image();
    let settled = false;
    const done = (value: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      art.onload = null;
      art.onerror = null;
      resolve(value);
    };
    const timer = setTimeout(() => done(null), ART_TIMEOUT_MS);
    art.onload = () => done(art.naturalWidth > 0 ? art : null);
    art.onerror = () => done(null);
    art.src = path;
  });
}

/** Cada arte é baixada uma única vez, mesmo com cópias repetidas, com até 5 em paralelo. */
async function preloadArts(deck: DeckShareInput): Promise<Map<number, HTMLImageElement | null>> {
  const unique = [...new Set([...deck.main, ...deck.extra].map((card) => card.id))];
  const images = new Map<number, HTMLImageElement | null>();
  let next = 0;
  const workers = Array.from({ length: Math.min(ART_CONCURRENCY, unique.length) }, async () => {
    while (next < unique.length) {
      const id = unique[next++];
      images.set(id, await loadArt(id));
    }
  });
  await Promise.all(workers);
  return images;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Falha ao criar PNG.'))), 'image/png'),
  );
}

export function safeDeckFileName(name: string): string {
  return (
    String(name || 'metaduel-deck')
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 70) || 'metaduel-deck'
  );
}

export async function renderDeckShareImage(input: DeckShareInput): Promise<DeckShareResult> {
  const deck = normalize(input);
  if (!deck.main.length && !deck.extra.length) throw new Error('O deck não possui cartas no Main nem no Extra.');
  const layout = measureLayout(deck);
  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Seu navegador não oferece suporte à criação de imagens.');

  const background = ctx.createLinearGradient(0, 0, layout.width, layout.height);
  background.addColorStop(0, '#071923');
  background.addColorStop(0.6, '#0b1c27');
  background.addColorStop(1, '#1b1632');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = 'rgba(210,181,100,.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, layout.width - 44, layout.height - 44);
  ctx.fillStyle = '#d7b967';
  ctx.font = 'bold 34px system-ui,sans-serif';
  ctx.fillText('✦ META DUEL · TCG ONLINE', MARGIN, 93);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui,sans-serif';
  ctx.fillText(textEllipsis(ctx, deck.name, WIDTH - 2 * MARGIN), MARGIN, 167);
  ctx.fillStyle = '#92c3c2';
  ctx.font = '25px system-ui,sans-serif';
  ctx.fillText('GALERIA DE DECKS · MAIN + EXTRA', MARGIN, 204);

  const images = await preloadArts(deck);
  let missing = 0;
  for (const section of ['main', 'extra'] as const) {
    const list = deck[section];
    const top = section === 'main' ? layout.mainTop : layout.extraTop;
    drawHeading(
      ctx,
      section === 'main' ? 'MAIN DECK' : 'EXTRA DECK',
      section === 'main' ? '01 / BARALHO PRINCIPAL' : '02 / BARALHO EXTRA',
      list.length,
      top - 74,
    );
    list.forEach((card, index) => {
      const image = images.get(card.id) ?? null;
      if (!image) missing += 1;
      const col = index % COLUMNS;
      const row = Math.floor(index / COLUMNS);
      drawCard(ctx, card, image, MARGIN + col * (CELL_WIDTH + GAP), top + row * SLOT_HEIGHT);
    });
  }
  return { blob: await toBlob(canvas), missing, width: layout.width, height: layout.height };
}
