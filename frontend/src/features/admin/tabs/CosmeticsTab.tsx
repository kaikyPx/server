import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  disableAdminCosmetic,
  fetchAdminCosmetics,
  fetchNicknamePrice,
  saveAdminCosmetic,
  saveNicknamePrice,
  type AdminCosmeticItem,
  type CosmeticType,
} from '@/features/admin/services/admin-content.service';
import { useAdminStatus } from '@/features/admin/utils/adminFeedback';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

const MAX_PROXY_UPLOAD_BYTES = 850 * 1024;
const MAX_SOURCE_IMAGE_BYTES = 24 * 1024 * 1024;

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fallback seguro abaixo */
    }
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('O arquivo não é uma imagem válida.'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

async function compactImageForUpload(file: File): Promise<Blob> {
  if (file.size <= MAX_PROXY_UPLOAD_BYTES) return file;
  let bitmap: ImageBitmap | HTMLImageElement | undefined;
  try {
    bitmap = await decodeImage(file);
    const width = Number(
      (bitmap as ImageBitmap).width || (bitmap as HTMLImageElement).naturalWidth,
    );
    const height = Number(
      (bitmap as ImageBitmap).height || (bitmap as HTMLImageElement).naturalHeight,
    );
    if (!width || !height) throw new Error('Não foi possível identificar as dimensões da imagem.');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) throw new Error('O navegador não permite otimizar a imagem.');
    for (const edge of [1600, 1280, 1024, 800, 640, 512, 400]) {
      const scale = Math.min(1, edge / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.74, 0.6]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', quality),
        );
        if (
          blob &&
          blob.size > 0 &&
          blob.size <= MAX_PROXY_UPLOAD_BYTES &&
          ['image/webp', 'image/png', 'image/jpeg'].includes(blob.type)
        ) {
          return blob;
        }
      }
    }
    throw new Error(
      'Não foi possível reduzir a imagem para envio. Experimente uma imagem com resolução menor.',
    );
  } finally {
    if (bitmap && 'close' in bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

export default function CosmeticsTab() {
  const qc = useQueryClient();
  const [nicknamePrice, setNicknamePrice] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const [cosKey, setCosKey] = useState('');
  const [cosType, setCosType] = useState<CosmeticType>('deckbox');
  const [cosName, setCosName] = useState('');
  const [cosGolds, setCosGolds] = useState('5000');
  const [cosDiamonds, setCosDiamonds] = useState('0');
  const [cosOrder, setCosOrder] = useState('100');
  const [cosColor, setCosColor] = useState('#c7b0ff');
  const [cosImage, setCosImage] = useState('');
  const [cosExclusive, setCosExclusive] = useState(false);
  const [cosActive, setCosActive] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg, notifyStatus] = useAdminStatus({
    text: '',
    error: false,
  });

  const listQuery = useQuery({
    queryKey: ['admin', 'cosmetics'],
    queryFn: async () => {
      const res = await fetchAdminCosmetics();
      setStatusMsg((prev) => (prev.text ? prev : { text: 'Catálogo carregado.', error: false }));
      return res;
    },
  });

  const priceQuery = useQuery({
    queryKey: ['admin', 'nickname-price'],
    queryFn: fetchNicknamePrice,
  });

  useEffect(() => {
    if (priceQuery.data?.diamonds != null) {
      setNicknamePrice(String(priceQuery.data.diamonds));
    }
  }, [priceQuery.data]);

  function clearForm() {
    setEditing(null);
    setEditingName('');
    setCosKey('');
    setCosType('deckbox');
    setCosName('');
    setCosGolds('5000');
    setCosDiamonds('0');
    setCosOrder('100');
    setCosColor('#c7b0ff');
    setCosImage('');
    setCosExclusive(false);
    setCosActive(true);
  }

  function editItem(item: AdminCosmeticItem) {
    const k = item.key || item.itemKey || '';
    setEditing(k);
    setEditingName(item.name);
    setCosKey(k);
    setCosType((item.type as CosmeticType) || 'deckbox');
    setCosName(item.name);
    setCosGolds(String(item.price ?? item.priceCoins ?? 0));
    setCosDiamonds(String(item.priceDiamonds ?? 0));
    setCosOrder(String(item.sortOrder ?? 100));
    setCosColor(item.colorHex || '#c7b0ff');
    setCosImage(item.imageUrl || '');
    setCosActive((item.active ?? item.isActive) !== false);
    setCosExclusive(Boolean(item.exclusive ?? item.isExclusive));
  }

  const priceMutation = useMutation({
    mutationFn: async () => {
      const price = Number(nicknamePrice);
      if (!Number.isSafeInteger(price) || price < 1 || price > 100000) {
        throw new Error('Valor inválido (1 a 100.000 Diamantes).');
      }
      await saveNicknamePrice(price);
      return price;
    },
    onSuccess: async (price) => {
      notifyStatus({
        text: `Preço salvo: ${price.toLocaleString('pt-BR')} Diamantes por troca.`,
        error: false,
      });
      await qc.invalidateQueries({ queryKey: ['admin', 'nickname-price'] });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof Error ? err.message : 'Erro ao salvar preço.',
        error: true,
      });
    },
  });

  async function handleImageFileChange(file: File | undefined) {
    if (!file) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > MAX_SOURCE_IMAGE_BYTES
    ) {
      notifyStatus({
        text: 'Envie PNG, JPG ou WebP com até 24 MB; a imagem será otimizada automaticamente.',
        error: true,
      });
      return;
    }
    setUploading(true);
    try {
      notifyStatus({
        text:
          file.size > MAX_PROXY_UPLOAD_BYTES
            ? 'Otimizando imagem para envio…'
            : 'Enviando imagem…',
        error: false,
      });
      const body = await compactImageForUpload(file);
      const response = await fetch('/api/admin/cosmetics/image', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': body.type },
        body,
      });
      const data = (await response.json().catch(() => ({}))) as {
        imageUrl?: string;
        error?: string;
      };
      if (!response.ok) {
        if (response.status === 413) {
          throw new Error(
            'O servidor recusou a imagem por tamanho (HTTP 413). Confira o limite client_max_body_size no Nginx.',
          );
        }
        throw new Error(data.error || `Upload não concluído (HTTP ${response.status}).`);
      }
      if (!data.imageUrl) {
        throw new Error('O servidor não retornou o endereço da imagem.');
      }
      setCosImage(data.imageUrl);
      notifyStatus({
        text:
          body === file
            ? 'Arte enviada. Salve o cosmético para publicar.'
            : 'Arte otimizada e enviada com sucesso. Salve o cosmético para publicar.',
        error: false,
      });
    } catch (err) {
      notifyStatus({
        text: err instanceof Error ? err.message : 'Erro no envio da imagem.',
        error: true,
      });
    } finally {
      setUploading(false);
    }
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        key: cosKey.trim().toLowerCase(),
        type: cosType,
        name: cosName.trim(),
        price: Number(cosGolds),
        priceDiamonds: Number(cosDiamonds),
        imageUrl: cosImage || null,
        colorHex: cosType === 'color' ? cosColor : null,
        active: cosActive,
        exclusive: cosExclusive,
        sortOrder: Number(cosOrder),
      };
      return saveAdminCosmetic(payload, editing ?? undefined);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'cosmetics'] });
      clearForm();
      notifyStatus({ text: 'Cosmético salvo e catálogo atualizado.', error: false });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar cosmético.',
        error: true,
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (key: string) => disableAdminCosmetic(key),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'cosmetics'] });
      clearForm();
      notifyStatus({
        text: 'Item retirado da venda; jogadores que já compraram continuam proprietários.',
        error: false,
      });
    },
    onError: (err) => {
      notifyStatus({
        text: err instanceof ApiError ? err.message : 'Erro ao retirar item da venda.',
        error: true,
      });
    },
  });

  const items = listQuery.data?.items ?? [];

  return (
    <section
      id="panel-cosmetics"
      className="panel active"
      aria-labelledby="cosmetics-admin-title"
    >
      <div className="hero compact">
        <span className="eyebrow">VISUAIS DA ARENA</span>
        <h1 id="cosmetics-admin-title">
          Editor de <em>cosméticos.</em>
        </h1>
        <p>
          Cadastre deckboxes, sleeves, playmats, molduras e cores de nickname. Marque edições
          exclusivas e defina preços em Ouro, Diamantes ou ambos. Desativar um item remove-o da loja
          sem tirar sua propriedade de quem já o comprou.
        </p>
      </div>

      <article className="tile md-admin-nickname-price">
        <div className="tile-head">
          <h2>Preço da troca de Nickname</h2>
        </div>
        <p>Valor cobrado em Diamantes na alteração de nome. O servidor utiliza o preço salvo aqui.</p>
        <form
          id="md-admin-nickname-price-form"
          onSubmit={(e) => {
            e.preventDefault();
            priceMutation.mutate();
          }}
        >
          <label htmlFor="md-admin-nickname-price">Diamantes por troca</label>{' '}
          <input
            id="md-admin-nickname-price"
            type="number"
            min={1}
            max={100000}
            step={1}
            required
            value={nicknamePrice}
            onChange={(e) => setNicknamePrice(e.target.value)}
          />{' '}
          <button className="secondary" type="submit" disabled={priceMutation.isPending}>
            Salvar preço
          </button>
        </form>
      </article>

      <div className="admin-cosmetics-layout">
        <article className="tile">
          <div className="tile-head">
            <h2>Catálogo</h2>
            <button
              id="md-admin-cosmetics-reload"
              className="secondary"
              type="button"
              disabled={listQuery.isFetching}
              onClick={() => void listQuery.refetch()}
            >
              Atualizar
            </button>
          </div>
          <div id="md-admin-cosmetics-list" className="md-admin-cosmetics-list">
            {listQuery.isPending ? (
              'Abra a aba para carregar.'
            ) : items.length === 0 ? (
              'Nenhum cosmético cadastrado.'
            ) : (
              items.map((item) => {
                const k = item.key || item.itemKey || item.name;
                const pGold = item.price ?? item.priceCoins ?? 0;
                const pDia = item.priceDiamonds ?? 0;
                const isItemActive = (item.active ?? item.isActive) !== false;
                const isItemExclusive = Boolean(item.exclusive ?? item.isExclusive);
                return (
                  <article key={k} className="md-admin-cos-item">
                    <img
                      src={item.imageUrl || '/assets/metaduel-emblem.svg'}
                      alt={item.name}
                      loading="lazy"
                    />
                    <div>
                      <strong>{item.name}</strong>
                      <small>
                        {item.type} · {pGold} Ouro · {pDia} Diamantes ·{' '}
                        {isItemActive ? 'À venda' : 'Retirado'}
                        {isItemExclusive ? ' · Exclusivo' : ''}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => editItem(item)}
                    >
                      Editar
                    </button>
                  </article>
                );
              })
            )}
          </div>
        </article>

        <article className="tile">
          <div className="tile-head">
            <h2 id="md-admin-cosmetics-title">
              {editing ? `Editando ${editingName}` : 'Novo cosmético'}
            </h2>
            <button
              id="md-admin-cosmetics-new"
              type="button"
              className="secondary"
              onClick={clearForm}
            >
              + Novo
            </button>
          </div>

          <form
            id="md-admin-cosmetics-form"
            className="md-admin-cosmetics-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (uploading) return;
              saveMutation.mutate();
            }}
          >
            <label>
              Chave única
              <input
                id="md-cos-key"
                required
                minLength={3}
                maxLength={64}
                pattern="[a-z][a-z0-9_]+"
                placeholder="sleeve_dourado"
                disabled={Boolean(editing)}
                value={cosKey}
                onChange={(e) => setCosKey(e.target.value)}
              />
            </label>
            <label>
              Tipo
              <select
                id="md-cos-type"
                disabled={Boolean(editing)}
                value={cosType}
                onChange={(e) => setCosType(e.target.value as CosmeticType)}
              >
                <option value="deckbox">Deckbox</option>
                <option value="sleeve">Sleeve</option>
                <option value="playmat">Playmat</option>
                <option value="frame">Moldura</option>
                <option value="color">Cor do nickname</option>
              </select>
            </label>
            <label className="wide">
              Nome
              <input
                id="md-cos-name"
                required
                minLength={3}
                maxLength={100}
                placeholder="Sleeve do Faraó"
                value={cosName}
                onChange={(e) => setCosName(e.target.value)}
              />
            </label>
            <label>
              Preço em Golds
              <input
                id="md-cos-golds"
                type="number"
                min={0}
                max={10000000}
                step={1}
                value={cosGolds}
                required
                onChange={(e) => setCosGolds(e.target.value)}
              />
            </label>
            <label>
              Preço em Diamantes
              <input
                id="md-cos-diamonds"
                type="number"
                min={0}
                max={10000000}
                step={1}
                value={cosDiamonds}
                required
                onChange={(e) => setCosDiamonds(e.target.value)}
              />
            </label>
            <label>
              Ordem de exibição
              <input
                id="md-cos-order"
                type="number"
                min={-10000}
                max={10000}
                step={1}
                value={cosOrder}
                onChange={(e) => setCosOrder(e.target.value)}
              />
            </label>
            <label>
              Cor do nome (#RRGGBB)
              <input
                id="md-cos-color"
                type="color"
                value={cosColor}
                onChange={(e) => setCosColor(e.target.value)}
              />
            </label>
            <label className="wide">
              Imagem (PNG/JPG/WebP até 5 MB)
              <input
                id="md-cos-image-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  void handleImageFileChange(f);
                  e.target.value = '';
                }}
              />
              <small>
                Para deckboxes com transparência, prefira PNG ou WebP. O upload não altera itens
                existentes até clicar em Salvar.
              </small>
            </label>
            <label className="wide">
              Caminho da arte
              <input
                id="md-cos-image"
                readOnly
                placeholder="Envie uma imagem acima"
                value={cosImage}
              />
            </label>
            <div className="md-admin-cos-preview">
              <img
                id="md-cos-preview"
                src={cosImage || '/assets/metaduel-emblem.svg'}
                alt="Prévia do cosmético"
              />
            </div>
            <label className="wide md-admin-publish">
              <input
                id="md-cos-exclusive"
                type="checkbox"
                checked={cosExclusive}
                onChange={(e) => setCosExclusive(e.target.checked)}
              />{' '}
              Marcar como edição exclusiva (selo no catálogo e filtro Exclusivos)
            </label>
            <label className="wide md-admin-publish">
              <input
                id="md-cos-active"
                type="checkbox"
                checked={cosActive}
                onChange={(e) => setCosActive(e.target.checked)}
              />{' '}
              Disponível para comprar na loja
            </label>

            <div className="md-admin-cos-actions wide">
              <button
                type="submit"
                className="primary"
                id="md-cos-save"
                disabled={uploading || saveMutation.isPending}
              >
                Salvar cosmético
              </button>
              <button
                type="button"
                id="md-cos-delete"
                className="secondary"
                hidden={!editing || !cosActive}
                disabled={deleteMutation.isPending}
                onClick={async () => {
                  if (
                    !editing ||
                    !await confirmDialog(
                      'Retirar este cosmético da venda? Compras antigas serão preservadas.',
                    )
                  ) {
                    return;
                  }
                  deleteMutation.mutate(editing);
                }}
              >
                Remover da venda
              </button>
            </div>
          </form>
        </article>
      </div>

      <p
        id="md-admin-cosmetics-status"
        role="status"
        aria-live="polite"
        className={`global-message${statusMsg.error ? ' error' : ''}`}
      >
        {statusMsg.text}
      </p>
    </section>
  );
}
