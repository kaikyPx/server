import { createContext, useContext, type ComponentPropsWithoutRef } from 'react';
import { DEFAULT_CARD_BACK, restoreDefaultBack } from '../../utils/sleeveArt';
export const DuelSleeves = createContext({ own: DEFAULT_CARD_BACK, opponent: DEFAULT_CARD_BACK, ownSeat: 0 });
export const useDuelSleeves = () => useContext(DuelSleeves);
export function SleeveBack({ side, ...props }: Omit<ComponentPropsWithoutRef<'img'>, 'src' | 'onError'> & {side: 'own' | 'opponent'}) {
  const sleeves = useDuelSleeves();
  return <img {...props} src={sleeves[side]} onError={e => restoreDefaultBack(e.currentTarget)} />;
}
