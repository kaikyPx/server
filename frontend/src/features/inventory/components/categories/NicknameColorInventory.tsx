import { PlayerName } from '@/components/shared/player-name/PlayerName';
import { useSession } from '@/features/auth/hooks/useSession';
import type { CategoryInventoryProps } from '../../types/inventory.types';
import { OwnedCosmeticGrid } from '../OwnedCosmeticGrid';

/** Cores de nickname: a prévia é o próprio nome do jogador já pintado com a cor. */
export function NicknameColorInventory(props: CategoryInventoryProps) {
  const { data: user } = useSession();
  const name = user?.username || 'Duelista';

  return (
    <OwnedCosmeticGrid
      {...props}
      shape="square"
      renderArt={(item) => (
        <strong
          className="md-inv-color-preview"
          data-md-cosmetic-color={item.key}
          style={item.colorHex ? { color: item.colorHex } : undefined}
        >
          <PlayerName name={name} userId={user?.id}/>
        </strong>
      )}
    />
  );
}
