export const DEFAULT_CARD_BACK = '/assets/cards/metaduel-card-back.svg';
const BUILTIN_SLEEVES: Record<string, string> = {
  sleeve_millennium_eye: '/assets/cosmetics/millennium_eye_sleeve.jpg',
  sleeve_uchiha_bloodline: '/assets/cosmetics/uchiha_bloodline_sleeve.jpg',
};
const SAFE_ART = /^\/(?:assets|uploads)\/cosmetics\/[a-zA-Z0-9_-]+\.(?:png|webp|jpe?g|svg)$/;
export function sleeveArtFor(key: string | null | undefined, art: ReadonlyMap<string, string> | undefined): string {
  if (!key || !/^sleeve_[a-z0-9_]+$/.test(key)) return DEFAULT_CARD_BACK;
  const custom = art?.get(key);
  return custom && SAFE_ART.test(custom) ? custom : BUILTIN_SLEEVES[key] ?? DEFAULT_CARD_BACK;
}
export function sleeveForSeat(controller: unknown, ownSeat: number, own: string, opponent: string): string {
  if (controller !== 0 && controller !== 1) return DEFAULT_CARD_BACK;
  return controller === ownSeat ? own : opponent;
}
export function restoreDefaultBack(img: HTMLImageElement) {
  if (img.getAttribute('src') !== DEFAULT_CARD_BACK) img.src = DEFAULT_CARD_BACK;
}
