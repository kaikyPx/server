export const ATTRIBUTE_LABELS: Record<string, string> = { FIRE: 'Fogo', WATER: 'Água', EARTH: 'Terra', WIND: 'Vento', LIGHT: 'Luz', DARK: 'Trevas', DIVINE: 'Divino' };
export function attributeLabel(attribute: string): string { return ATTRIBUTE_LABELS[attribute] ?? attribute; }
