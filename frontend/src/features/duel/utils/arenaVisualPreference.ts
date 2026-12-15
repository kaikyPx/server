/** A preferência mobile é separada da desktop; a rotação não troca o perfil do telefone. */
export const DESKTOP_FX_KEY = 'metaduel:arena-visual-effects:v1';
export const MOBILE_FX_KEY = 'metaduel:arena-visual-effects:mobile:v1';
export const MOBILE_FX_QUERY = '(any-pointer: coarse) and (max-width: 1180px)';

export function isMobileArenaDevice(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(MOBILE_FX_QUERY)?.matches);
}

export function visualPreferenceKey(mobile: boolean): string {
  return mobile ? MOBILE_FX_KEY : DESKTOP_FX_KEY;
}

export function defaultLowFx(mobile: boolean, stored: string | null, reducedMotion: boolean, saveData: boolean): boolean {
  if (stored === 'on') return false;
  if (stored === 'off') return true;
  return mobile ? false : reducedMotion || saveData;
}
