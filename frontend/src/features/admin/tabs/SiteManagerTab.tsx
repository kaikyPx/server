import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import {
  deleteHomeBanner,
  deleteSiteContent,
  fetchHomeBanners,
  fetchSectionHeroes,
  fetchSiteContent,
  resetSectionHero,
  saveHomeBanner,
  saveSectionHero,
  saveSiteContent,
  type AdminHomeBanner,
  type AdminSectionHero,
  type AdminSiteContentItem,
} from '@/features/admin/services/admin-content.service';
import { uploadAdminRawImage } from '@/features/admin/services/admin.service';
import { notifyAdmin } from '@/features/admin/utils/adminFeedback';
import { confirmDialog } from '@/components/shared/dialogs/gameDialog.store';

const HERO_FALLBACK: Record<string, AdminSectionHero> = {
  duelo: {
    pageKey: 'duelo',
    eyebrow: 'PORTÕES DA ARENA · META DUEL',
    title: 'ARENA DE DUELOS',
    description: 'Duelo ranqueado ou casual.',
    imageUrl: '/assets/section-heroes/arena-duelos.webp',
    imagePosition: 'center',
    published: true,
  },
  torneios: {
    pageKey: 'torneios',
    eyebrow: 'ARENA / CIRCUITO COMPETITIVO',
    title: 'Central de torneios',
    description: 'Acompanhe torneios em andamento.',
    imageUrl: '/assets/section-heroes/central-torneios.webp',
    imagePosition: 'center',
    published: true,
  },
};

const SITE_PAGES: Record<string, string> = {
  inicio: 'Início',
  loja: 'Loja',
  torneios: 'Torneios',
  ranking: 'Ranking',
  perfil: 'Perfil',
  decks: 'Deckbuild',
  duelo: 'Duelo',
  clans: 'Clãs',
  colecao: 'Coleção',
  cartas: 'Catálogo',
};

const SITE_TYPE_LABELS: Record<string, string> = {
  'home-news': 'Últimas notícias',
  'home-roadmap': 'Próximos capítulos',
};

async function compactSectionHeroImage(file: File): Promise<Blob> {
  const limit = 850 * 1024;
  if (file.size <= limit) return file;
  let bitmap: ImageBitmap | HTMLImageElement | undefined;
  try {
    bitmap =
      typeof createImageBitmap === 'function'
        ? await createImageBitmap(file)
        : await new Promise<HTMLImageElement>((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('Imagem inválida.'));
            reader.onload = () => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = () => reject(new Error('Imagem inválida.'));
              img.src = String(reader.result || '');
            };
            reader.readAsDataURL(file);
          });
    const width =
      (bitmap as ImageBitmap).width || (bitmap as HTMLImageElement).naturalWidth;
    const height =
      (bitmap as ImageBitmap).height || (bitmap as HTMLImageElement).naturalHeight;
    if (!width || !height) throw new Error('Imagem sem dimensões válidas.');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('O navegador não conseguiu processar a imagem.');
    for (const maxEdge of [1920, 1600, 1280, 1024, 800, 640, 480]) {
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.84, 0.72, 0.58]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', quality),
        );
        if (blob && blob.size && blob.size <= limit) return blob;
      }
    }
    throw new Error('Imagem grande demais para otimizar. Envie uma arte menor.');
  } finally {
    if (bitmap && 'close' in bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}

export default function SiteManagerTab() {
  const qc = useQueryClient();

  // --- Section 1: Capas de seções (md-section-heroes-admin) ---
  const [secPage, setSecPage] = useState('duelo');
  const [secEyebrow, setSecEyebrow] = useState('');
  const [secTitle, setSecTitle] = useState('');
  const [secDesc, setSecDesc] = useState('');
  const [secImage, setSecImage] = useState('');
  const [secPosition, setSecPosition] = useState('center');
  const [secPublished, setSecPublished] = useState(true);
  const [secUploading, setSecUploading] = useState(false);
  const [secStatus, setSecStatus] = useState<{ text: string; error: boolean }>({
    text: '',
    error: false,
  });

  // --- Section 2: Home Banners (home-banner-admin) ---
  const [editingBannerId, setEditingBannerId] = useState(0);
  const [bannerImage, setBannerImage] = useState('');
  const [bannerLabel, setBannerLabel] = useState('');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');
  const [bannerPrimaryLabel, setBannerPrimaryLabel] = useState('');
  const [bannerPrimaryTarget, setBannerPrimaryTarget] = useState('');
  const [bannerSecondaryLabel, setBannerSecondaryLabel] = useState('');
  const [bannerSecondaryTarget, setBannerSecondaryTarget] = useState('');
  const [bannerOrder, setBannerOrder] = useState('0');
  const [bannerPublished, setBannerPublished] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerStatus, setBannerStatus] = useState<{ text: string; error: boolean }>({
    text: '',
    error: false,
  });

  // --- Section 3: Site Content / Editorial (site-layout) ---
  const [currentPostId, setCurrentPostId] = useState(0);
  const [postPage, setPostPage] = useState('inicio');
  const [postType, setPostType] = useState('poster');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postLabel, setPostLabel] = useState('');
  const [postImage, setPostImage] = useState('');
  const [postActionLabel, setPostActionLabel] = useState('');
  const [postActionView, setPostActionView] = useState('');
  const [postOrder, setPostOrder] = useState('0');
  const [postPublished, setPostPublished] = useState(false);
  const [postFilter, setPostFilter] = useState('');
  const [postUploading, setPostUploading] = useState(false);
  const [siteStatus, setSiteStatus] = useState<{ text: string; error: boolean }>({
    text: '',
    error: false,
  });

  // Queries
  const heroesQuery = useQuery({
    queryKey: ['admin', 'section-heroes'],
    queryFn: fetchSectionHeroes,
  });

  const bannersQuery = useQuery({
    queryKey: ['admin', 'home-banners'],
    queryFn: async () => {
      const res = await fetchHomeBanners();
      setBannerStatus((prev) =>
        prev.text ? prev : { text: 'Banners sincronizados.', error: false },
      );
      return res;
    },
  });

  const contentQuery = useQuery({
    queryKey: ['admin', 'site-content'],
    queryFn: async () => {
      const res = await fetchSiteContent();
      setSiteStatus((prev) =>
        prev.text ? prev : { text: 'Publicações sincronizadas.', error: false },
      );
      return res;
    },
  });

  const heroItems = heroesQuery.data?.items ?? [];
  const heroDefaults = heroesQuery.data?.defaults ?? HERO_FALLBACK;
  const currentHero = heroItems.find((item) => (item.pageKey ?? item.page) === secPage);

  // Sync section hero selection
  useEffect(() => {
    const items = heroesQuery.data?.items ?? [];
    const defaults = heroesQuery.data?.defaults ?? HERO_FALLBACK;
    const item = items.find((x) => (x.pageKey ?? x.page) === secPage);
    const source = item || defaults[secPage];
    setSecEyebrow(source?.eyebrow || '');
    setSecTitle(source?.title || '');
    setSecDesc(source?.description || '');
    setSecImage(source?.imageUrl || '');
    setSecPosition(source?.imagePosition || 'center');
    setSecPublished(item ? Boolean(item.published) : Boolean(defaults[secPage]?.published));
    setSecStatus({
      text: item
        ? item.published
          ? 'Capa personalizada publicada.'
          : 'Rascunho salvo. A capa padrão continua visível, quando disponível.'
        : source?.imageUrl
          ? 'Usando a imagem padrão.'
          : 'Sem imagem nesta página. Envie uma arte para ativar o banner.',
      error: false,
    });
  }, [secPage, heroesQuery.data]);

  async function handleSectionImageUpload(file: File | undefined) {
    if (!file) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 24 * 1024 * 1024
    ) {
      notifyAdmin({ text: 'Envie PNG, JPEG ou WebP de até 24 MB.', error: true });
      return;
    }
    setSecUploading(true);
    try {
      notifyAdmin({ text: 'Otimizando e enviando imagem…', error: false });
      const body = await compactSectionHeroImage(file);
      const response = await fetch('/api/admin/site-content/upload', {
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
        throw new Error(
          response.status === 413
            ? 'O Nginx rejeitou o tamanho da imagem (413).'
            : data.error || `Falha no upload (${response.status}).`,
        );
      }
      if (!data.imageUrl) throw new Error('Upload não retornou a imagem.');
      setSecImage(data.imageUrl);
      setSecPublished(true);
      notifyAdmin({
        text: 'Imagem enviada. Marque Publicar e clique em Salvar cabeçalho.',
        error: false,
      });
    } catch (err) {
      notifyAdmin({
        text: err instanceof Error ? err.message : 'Erro no envio da imagem.',
        error: true,
      });
    } finally {
      setSecUploading(false);
    }
  }

  const saveHeroMutation = useMutation({
    mutationFn: () =>
      saveSectionHero(secPage, {
        eyebrow: secEyebrow.trim(),
        title: secTitle.trim(),
        description: secDesc.trim(),
        imageUrl: secImage,
        imagePosition: secPosition,
        published: secPublished,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'section-heroes'] });
      notifyAdmin({
        text: 'Capa salva. Os jogadores verão as alterações ao atualizar o site.',
        error: false,
      });
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar cabeçalho.',
        error: true,
      });
    },
  });

  const resetHeroMutation = useMutation({
    mutationFn: () => resetSectionHero(secPage),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'section-heroes'] });
      notifyAdmin({ text: 'Cabeçalho padrão restaurado.', error: false });
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao restaurar padrão.',
        error: true,
      });
    },
  });

  // Home Banners handlers
  function resetBanner() {
    setEditingBannerId(0);
    setBannerImage('');
    setBannerLabel('');
    setBannerTitle('');
    setBannerSubtitle('');
    setBannerPrimaryLabel('');
    setBannerPrimaryTarget('');
    setBannerSecondaryLabel('');
    setBannerSecondaryTarget('');
    setBannerOrder('0');
    setBannerPublished(false);
  }

  function editBanner(item: AdminHomeBanner) {
    setEditingBannerId(Number(item.id));
    setBannerImage(item.imageUrl || '');
    setBannerLabel(String(item.label ?? ''));
    setBannerTitle(String(item.title ?? ''));
    setBannerSubtitle(String(item.subtitle ?? ''));
    setBannerPrimaryLabel(String(item.primaryLabel ?? ''));
    setBannerPrimaryTarget(String(item.primaryTarget ?? ''));
    setBannerSecondaryLabel(String(item.secondaryLabel ?? ''));
    setBannerSecondaryTarget(String(item.secondaryTarget ?? ''));
    setBannerOrder(String(item.sortOrder ?? '0'));
    setBannerPublished(Boolean(item.published));
  }

  async function handleBannerUpload(file: File | undefined) {
    if (!file) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024 ||
      file.size < 1
    ) {
      notifyAdmin({ text: 'Envie PNG, JPEG ou WebP de até 5 MB.', error: true });
      return;
    }
    setBannerUploading(true);
    try {
      notifyAdmin({ text: 'Enviando imagem…', error: false });
      const data = await uploadAdminRawImage<{ imageUrl: string }>(
        '/api/admin/site-content/upload',
        file,
      );
      if (data.imageUrl) {
        setBannerImage(data.imageUrl);
        notifyAdmin({
          text: 'Imagem enviada. Salve o banner para publicar.',
          error: false,
        });
      }
    } catch (err) {
      notifyAdmin({
        text: err instanceof Error ? err.message : 'Erro no upload.',
        error: true,
      });
    } finally {
      setBannerUploading(false);
    }
  }

  const saveBannerMutation = useMutation({
    mutationFn: () =>
      saveHomeBanner(
        {
          imageUrl: bannerImage,
          title: bannerTitle,
          subtitle: bannerSubtitle,
          label: bannerLabel,
          primaryLabel: bannerPrimaryLabel,
          primaryTarget: bannerPrimaryTarget,
          secondaryLabel: bannerSecondaryLabel,
          secondaryTarget: bannerSecondaryTarget,
          sortOrder: Number(bannerOrder),
          published: bannerPublished,
        },
        editingBannerId || undefined,
      ),
    onSuccess: async () => {
      resetBanner();
      await qc.invalidateQueries({ queryKey: ['admin', 'home-banners'] });
      notifyAdmin({
        text: 'Banner salvo. Atualize a página inicial para visualizar a publicação.',
        error: false,
      });
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar banner.',
        error: true,
      });
    },
  });

  const deleteBannerMutation = useMutation({
    mutationFn: () => deleteHomeBanner(editingBannerId),
    onSuccess: async () => {
      resetBanner();
      await qc.invalidateQueries({ queryKey: ['admin', 'home-banners'] });
      notifyAdmin({ text: 'Banner excluído.', error: false });
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao excluir banner.',
        error: true,
      });
    },
  });

  // Site Content handlers
  function resetPost() {
    setCurrentPostId(0);
    setPostPage('inicio');
    setPostType('poster');
    setPostTitle('');
    setPostBody('');
    setPostLabel('');
    setPostImage('');
    setPostActionLabel('');
    setPostActionView('');
    setPostOrder('0');
    setPostPublished(false);
  }

  function newHomeItem(type: 'home-news' | 'home-roadmap') {
    resetPost();
    setPostType(type);
    setPostPage('inicio');
    setPostFilter('inicio');
    setPostLabel(type === 'home-news' ? 'NOVIDADE' : 'Em planejamento');
    setSiteStatus({
      text:
        type === 'home-news'
          ? 'Crie uma notícia para o portal.'
          : 'Crie um próximo capítulo para o portal.',
      error: false,
    });
  }

  function editPost(item: AdminSiteContentItem) {
    setCurrentPostId(Number(item.id));
    const t = item.type || item.kind || 'poster';
    const p = ['home-news', 'home-roadmap'].includes(t)
      ? 'inicio'
      : item.pageKey || item.page || 'inicio';
    setPostPage(p);
    setPostType(t);
    setPostTitle(item.title || '');
    setPostBody(item.body || '');
    setPostLabel(item.label || '');
    setPostActionLabel(item.actionLabel || '');
    setPostActionView(item.actionView || '');
    setPostOrder(String(item.sortOrder ?? 0));
    setPostPublished(Boolean(item.published ?? item.isPublished));
    setPostImage(item.imageUrl || '');
  }

  async function handlePostUpload(file: File | undefined) {
    if (!file) return;
    if (
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024 ||
      file.size < 1
    ) {
      notifyAdmin({ text: 'Use PNG, JPEG ou WebP de até 5 MB.', error: true });
      return;
    }
    setPostUploading(true);
    try {
      notifyAdmin({ text: 'Enviando pôster…', error: false });
      const result = await uploadAdminRawImage<{ imageUrl: string }>(
        '/api/admin/site-content/upload',
        file,
      );
      if (result.imageUrl) {
        setPostImage(result.imageUrl);
        notifyAdmin({
          text: 'Imagem enviada. Salve a publicação para exibi-la no site.',
          error: false,
        });
      }
    } catch (err) {
      notifyAdmin({
        text: err instanceof Error ? err.message : 'Erro no envio do pôster.',
        error: true,
      });
    } finally {
      setPostUploading(false);
    }
  }

  const savePostMutation = useMutation({
    mutationFn: () =>
      saveSiteContent(
        {
          pageKey: postPage,
          type: postType,
          title: postTitle.trim(),
          body: postBody.trim(),
          label: postLabel.trim(),
          imageUrl: postImage,
          actionLabel: postActionLabel.trim(),
          actionView: postActionView,
          sortOrder: Number(postOrder),
          published: postPublished,
        },
        currentPostId || undefined,
      ),
    onSuccess: async () => {
      resetPost();
      await qc.invalidateQueries({ queryKey: ['admin', 'site-content'] });
      notifyAdmin({
        text: 'Publicação salva. Os jogadores verão a alteração ao atualizar a página.',
        error: false,
      });
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao salvar publicação.',
        error: true,
      });
    },
  });

  const deletePostMutation = useMutation({
    mutationFn: () => deleteSiteContent(currentPostId),
    onSuccess: async () => {
      resetPost();
      await qc.invalidateQueries({ queryKey: ['admin', 'site-content'] });
      notifyAdmin({ text: 'Publicação excluída.', error: false });
    },
    onError: (err) => {
      notifyAdmin({
        text: err instanceof ApiError ? err.message : 'Erro ao excluir publicação.',
        error: true,
      });
    },
  });

  const banners = bannersQuery.data?.items ?? [];
  const allPosts = contentQuery.data?.items ?? [];
  const filteredPosts = allPosts.filter(
    (x) => !postFilter || (x.pageKey ?? x.page) === postFilter,
  );
  const isHomeKind = ['home-news', 'home-roadmap'].includes(postType);

  const previewSectionEyebrow = secEyebrow || heroDefaults[secPage]?.eyebrow || '';
  const previewSectionTitle = secTitle || heroDefaults[secPage]?.title || '';
  const previewSectionDesc = secDesc || heroDefaults[secPage]?.description || '';

  const bannerPreviewButtons = [bannerPrimaryLabel.trim(), bannerSecondaryLabel.trim()].filter(
    Boolean,
  );

  const postPreviewTag =
    postLabel ||
    (postType === 'poster'
      ? 'EM DESTAQUE'
      : postType === 'home-news'
        ? 'NOVIDADE'
        : postType === 'home-roadmap'
          ? 'Em planejamento'
          : 'COMUNICADO');

  return (
    <section id="panel-site" className="panel active" aria-labelledby="site-title-heading">
      <div className="hero compact">
        <span className="eyebrow">PORTAL / CONTEÚDO EDITORIAL</span>
        <h1 id="site-title-heading">
          Gerenciar <em>o site.</em>
        </h1>
        <p>
          Adicione pôsteres, avisos e notícias nas páginas do MetaDuel. Publique quando estiver
          pronto, ou deixe como rascunho. Não modifica a lógica dos duelos.
        </p>
      </div>

      {/* BLOCO 1: CAPAS E CABEÇALHOS DAS PÁGINAS */}
      <section
        className="md-section-admin"
        id="md-section-heroes-admin"
        aria-labelledby="md-section-heading"
      >
        <div className="tile-head">
          <div>
            <span className="eyebrow">IMAGENS DE FUNDO / CAPAS DE SEÇÕES</span>
            <h2 id="md-section-heading">Capas e cabeçalhos das páginas</h2>
            <p>
              Personalize a imagem e os textos de cada área do MetaDuel. A sombra cobre toda a arte,
              preservando a leitura. O editor não altera o campo de duelo em andamento.
            </p>
          </div>
        </div>

        <div className="md-section-admin-layout">
          <form
            id="md-section-form"
            className="md-section-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (secUploading) return;
              saveHeroMutation.mutate();
            }}
          >
            <label className="wide">
              Seção do site
              <select
                id="md-section-page"
                value={secPage}
                onChange={(e) => setSecPage(e.target.value)}
              >
                <option value="duelo">Arena de Duelos</option>
                <option value="torneios">Central de Torneios</option>
                <option value="inicio">Início · Bem-vindo à Arena</option>
                <option value="ranking">Ranking</option>
                <option value="cartas">Catálogo de cartas</option>
                <option value="colecao">Minha coleção</option>
                <option value="loja">Loja</option>
                <option value="decks">Deckbuild · Meus decks</option>
                <option value="missoes">Missões e recompensas</option>
                <option value="clans">Clãs</option>
                <option value="chat">Chat</option>
                <option value="perfil">Perfil do jogador</option>
              </select>
            </label>
            <label className="wide">
              Imagem de fundo (PNG, JPG ou WebP)
              <input
                type="file"
                id="md-section-upload"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  void handleSectionImageUpload(f);
                  e.target.value = '';
                }}
              />
              <small>
                Recomendado: 1600 × 500 px ou maior, horizontal. Arquivos grandes são otimizados
                antes do envio.
              </small>
            </label>
            <input type="hidden" id="md-section-image-url" value={secImage} />
            <label className="wide">
              Etiqueta acima do título
              <input
                id="md-section-eyebrow"
                maxLength={90}
                placeholder="Ex.: ARENA / CIRCUITO COMPETITIVO"
                value={secEyebrow}
                onChange={(e) => setSecEyebrow(e.target.value)}
              />
            </label>
            <label className="wide">
              Título
              <input
                id="md-section-title"
                maxLength={120}
                placeholder="Ex.: Central de Torneios"
                value={secTitle}
                onChange={(e) => setSecTitle(e.target.value)}
              />
            </label>
            <label className="wide">
              Descrição
              <textarea
                id="md-section-description"
                maxLength={350}
                rows={3}
                placeholder="Texto exibido sobre a imagem"
                value={secDesc}
                onChange={(e) => setSecDesc(e.target.value)}
              />
            </label>
            <label>
              Enquadramento da imagem
              <select
                id="md-section-position"
                value={secPosition}
                onChange={(e) => setSecPosition(e.target.value)}
              >
                <option value="center">Centro</option>
                <option value="left">Lado esquerdo</option>
                <option value="right">Lado direito</option>
              </select>
            </label>
            <label className="md-section-published">
              <input
                type="checkbox"
                id="md-section-published"
                checked={secPublished}
                onChange={(e) => setSecPublished(e.target.checked)}
              />{' '}
              Publicar a personalização
            </label>
            <div className="md-section-actions wide">
              <button
                type="submit"
                id="md-section-save"
                className="primary"
                disabled={secUploading || saveHeroMutation.isPending}
              >
                Salvar cabeçalho
              </button>
              <button
                type="button"
                id="md-section-reset"
                className="secondary"
                disabled={!currentHero || resetHeroMutation.isPending}
                onClick={async () => {
                  if (
                    !currentHero ||
                    !await confirmDialog('Restaurar a arte e os textos padrão desta seção?')
                  ) {
                    return;
                  }
                  resetHeroMutation.mutate();
                }}
              >
                Restaurar padrão
              </button>
            </div>
          </form>

          <div>
            <div className="md-section-preview-shell">
              <div
                className={`md-section-preview${secImage ? ' has-image' : ''}`}
                id="md-section-preview"
              >
                <img
                  id="md-section-preview-image"
                  src={secImage || undefined}
                  alt="Imagem de fundo selecionada"
                  data-focus={secPosition}
                />
                <div>
                  <small id="md-section-preview-eyebrow">{previewSectionEyebrow}</small>
                  <h3 id="md-section-preview-title">{previewSectionTitle}</h3>
                  <p id="md-section-preview-description">{previewSectionDesc}</p>
                </div>
              </div>
            </div>
            <p className="md-section-image-hint">
              As duas imagens de referência estão incluídas como artes padrão. Para personalizar,
              escolha a seção, envie sua arte e salve. Despublicar deixa a arte padrão ativa.
              Restaurar padrão remove somente a personalização, nunca a imagem enviada.
            </p>
            <p
              className={`md-section-status${secStatus.error ? ' error' : ''}`}
              role="status"
              aria-live="polite"
              id="md-section-status"
            >
              {secStatus.text}
            </p>
          </div>
        </div>
      </section>

      {/* BLOCO 2: BANNERS DA ARENA (HOME BANNERS) */}
      <div className="home-banner-admin">
        <div className="tile-head">
          <div>
            <span className="eyebrow">DESTAQUE DA PÁGINA INICIAL</span>
            <h2>Banners da Arena</h2>
            <p className="footnote">
              Personalize o grande banner “Bem-vindo à Arena” com imagens e links. Com vários
              banners publicados, o site apresenta um carrossel automático. Sem banners ativos, a
              arte original continua aparecendo.
            </p>
          </div>
          <button
            id="home-banner-new"
            className="secondary"
            type="button"
            onClick={() => {
              resetBanner();
              setBannerStatus({ text: 'Novo banner.', error: false });
            }}
          >
            + Novo banner
          </button>
        </div>

        <div className="home-banner-admin-layout">
          <article className="tile">
            <h3 id="home-banner-edit-title">
              {editingBannerId ? `Editando banner #${editingBannerId}` : 'Novo banner principal'}
            </h3>
            <form
              id="home-banner-form"
              className="home-banner-editor-form"
              onSubmit={(e) => {
                e.preventDefault();
                saveBannerMutation.mutate();
              }}
            >
              <label className="full">
                Imagem de fundo (PNG, JPEG ou WebP, até 5 MB)
                <input
                  type="file"
                  id="home-banner-upload"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={bannerUploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    void handleBannerUpload(f);
                    e.target.value = '';
                  }}
                />
                <small>
                  Recomendado: imagem horizontal, 1600 × 520 px. Use a mesma biblioteca de imagens
                  do Gerenciador de Site.
                </small>
              </label>
              <input id="home-banner-image-url" type="hidden" value={bannerImage} />

              <div
                className="home-banner-preview full"
                id="home-banner-preview"
                aria-label="Prévia do banner"
              >
                {!bannerImage ? (
                  <span>Envie uma imagem para visualizar o banner.</span>
                ) : (
                  <>
                    <img src={bannerImage} alt="Imagem de fundo do banner" />
                    <div className="home-banner-preview-copy">
                      {bannerLabel.trim() ? <small>{bannerLabel.trim()}</small> : null}
                      {bannerTitle.trim() ? <h3>{bannerTitle.trim()}</h3> : null}
                      {bannerSubtitle.trim() ? <p>{bannerSubtitle.trim()}</p> : null}
                      {bannerPreviewButtons.length > 0 ? (
                        <div className="home-banner-preview-actions">
                          {bannerPreviewButtons.map((lbl, i) => (
                            <span key={i}>{lbl}</span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </>
                )}
              </div>

              <label className="full">
                Etiqueta (opcional)
                <input
                  id="home-banner-label"
                  maxLength={60}
                  placeholder="Ex.: EVENTO DA SEMANA"
                  value={bannerLabel}
                  onChange={(e) => setBannerLabel(e.target.value)}
                />
              </label>
              <label className="full">
                Título sobre a imagem (opcional)
                <input
                  id="home-banner-title"
                  maxLength={120}
                  placeholder="Ex.: Um novo desafio chegou!"
                  value={bannerTitle}
                  onChange={(e) => setBannerTitle(e.target.value)}
                />
              </label>
              <label className="full">
                Descrição (opcional)
                <textarea
                  id="home-banner-subtitle"
                  maxLength={350}
                  rows={3}
                  placeholder="Mensagem que aparece no destaque."
                  value={bannerSubtitle}
                  onChange={(e) => setBannerSubtitle(e.target.value)}
                />
              </label>

              <div className="full divider-title">BOTÃO PRINCIPAL</div>
              <label>
                Texto
                <input
                  id="home-banner-primary-label"
                  maxLength={48}
                  placeholder="Ex.: Ver torneio"
                  value={bannerPrimaryLabel}
                  onChange={(e) => setBannerPrimaryLabel(e.target.value)}
                />
              </label>
              <label>
                Destino
                <input
                  id="home-banner-primary-target"
                  maxLength={350}
                  placeholder="Ex.: torneios ou https://site.com"
                  value={bannerPrimaryTarget}
                  onChange={(e) => setBannerPrimaryTarget(e.target.value)}
                />
              </label>

              <div className="full divider-title">BOTÃO SECUNDÁRIO</div>
              <label>
                Texto
                <input
                  id="home-banner-secondary-label"
                  maxLength={48}
                  placeholder="Ex.: Visitar loja"
                  value={bannerSecondaryLabel}
                  onChange={(e) => setBannerSecondaryLabel(e.target.value)}
                />
              </label>
              <label>
                Destino
                <input
                  id="home-banner-secondary-target"
                  maxLength={350}
                  placeholder="Ex.: loja ou https://site.com"
                  value={bannerSecondaryTarget}
                  onChange={(e) => setBannerSecondaryTarget(e.target.value)}
                />
              </label>

              <p className="full footnote">
                Para navegar dentro do jogo, use{' '}
                <strong>
                  inicio, duelo, decks, loja, torneios, ranking, perfil, clans, colecao
                </strong>{' '}
                ou <strong>cartas</strong>. Para sites externos, use apenas links HTTPS completos.
                Deixe os dois campos do botão vazios para ocultá-lo.
              </p>

              <label>
                Ordem de exibição
                <input
                  type="number"
                  id="home-banner-order"
                  value={bannerOrder}
                  min={-9999}
                  max={9999}
                  onChange={(e) => setBannerOrder(e.target.value)}
                />
              </label>
              <label className="home-banner-published">
                <input
                  type="checkbox"
                  id="home-banner-published"
                  checked={bannerPublished}
                  onChange={(e) => setBannerPublished(e.target.checked)}
                />{' '}
                Publicar no portal
              </label>

              <div className="full site-editor-actions">
                <button
                  type="submit"
                  className="primary"
                  id="home-banner-save"
                  disabled={saveBannerMutation.isPending}
                >
                  Salvar banner
                </button>
                <button
                  type="button"
                  id="home-banner-delete"
                  className="secondary"
                  hidden={!editingBannerId}
                  disabled={deleteBannerMutation.isPending}
                  onClick={async () => {
                    if (
                      !editingBannerId ||
                      !await confirmDialog('Excluir este banner permanentemente?')
                    ) {
                      return;
                    }
                    deleteBannerMutation.mutate();
                  }}
                >
                  Excluir
                </button>
              </div>
            </form>
            <p
              id="home-banner-status"
              className={`global-message${bannerStatus.error ? ' error' : ''}`}
              role="status"
              aria-live="polite"
            >
              {bannerStatus.text}
            </p>
          </article>

          <article className="tile">
            <div className="tile-head">
              <div>
                <span className="eyebrow">BIBLIOTECA DE BANNERS</span>
                <h3>Banners cadastrados</h3>
              </div>
              <button
                type="button"
                id="home-banner-refresh"
                className="secondary"
                disabled={bannersQuery.isFetching}
                onClick={() => void bannersQuery.refetch()}
              >
                ↻
              </button>
            </div>
            <p className="footnote">
              Clique em Editar para trocar imagem, textos, links, posição ou publicação. Apenas
              banners publicados aparecem aos jogadores.
            </p>
            <div id="home-banner-list" className="home-banner-list">
              {banners.length === 0
                ? 'Nenhum banner cadastrado. O banner padrão continua ativo.'
                : banners.map((item) => (
                    <article key={item.id} className="home-banner-row">
                      <img src={item.imageUrl} alt="" loading="lazy" />
                      <div>
                        <strong>{item.title || 'Banner sem texto'}</strong>
                        <small>
                          {item.published ? 'PUBLICADO' : 'RASCUNHO'} · ordem {item.sortOrder}
                        </small>
                      </div>
                      <button
                        className="secondary"
                        type="button"
                        onClick={() => editBanner(item)}
                      >
                        Editar
                      </button>
                    </article>
                  ))}
            </div>
          </article>
        </div>
      </div>

      {/* BLOCO 3: ATALHOS EDITORIAIS E PUBLICAÇÕES */}
      <div className="site-editorial-shortcuts" aria-label="Publicações da página inicial">
        <div>
          <strong>Publicações da página inicial</strong>
          <p>
            Escreva notícias e próximos capítulos. Salve como rascunho ou publique quando desejar.
          </p>
        </div>
        <button
          type="button"
          id="site-new-news"
          className="primary"
          onClick={() => newHomeItem('home-news')}
        >
          + Últimas notícias
        </button>
        <button
          type="button"
          id="site-new-roadmap"
          className="secondary"
          onClick={() => newHomeItem('home-roadmap')}
        >
          + Próximo capítulo
        </button>
      </div>

      <div className="site-layout">
        <article className="tile site-editor-tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">EDITOR DE CONTEÚDO</span>
              <h2 id="site-edit-label">
                {currentPostId ? `Editando #${currentPostId}` : 'Nova publicação'}
              </h2>
            </div>
            <button
              type="button"
              id="site-new"
              className="secondary"
              onClick={() => {
                resetPost();
                setSiteStatus({ text: 'Nova publicação.', error: false });
              }}
            >
              + Novo
            </button>
          </div>

          <form
            id="site-form"
            className="site-editor-form"
            onSubmit={(e) => {
              e.preventDefault();
              savePostMutation.mutate();
            }}
          >
            <label>
              Página de destino
              <select
                id="site-page"
                required
                disabled={isHomeKind}
                value={postPage}
                onChange={(e) => setPostPage(e.target.value)}
              >
                <option value="inicio">Início</option>
                <option value="loja">Loja</option>
                <option value="torneios">Torneios</option>
                <option value="ranking">Ranking</option>
                <option value="perfil">Perfil</option>
                <option value="decks">Deckbuild</option>
                <option value="duelo">Duelo</option>
                <option value="clans">Clãs</option>
                <option value="colecao">Coleção</option>
                <option value="cartas">Catálogo de cartas</option>
              </select>
            </label>
            <label>
              Tipo de bloco
              <select
                id="site-type"
                value={postType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setPostType(nextType);
                  if (['home-news', 'home-roadmap'].includes(nextType)) {
                    setPostPage('inicio');
                  }
                }}
              >
                <option value="poster">Pôster / banner</option>
                <option value="noticia">Notícia / informação</option>
                <option value="aviso">Aviso / comunicado</option>
                <option value="home-news">Últimas notícias &amp; atualizações (Início)</option>
                <option value="home-roadmap">Próximos capítulos (Início)</option>
              </select>
            </label>
            <label className="full">
              Título
              <input
                id="site-title"
                maxLength={120}
                required
                placeholder="Ex.: Chegou uma nova coleção!"
                value={postTitle}
                onChange={(e) => setPostTitle(e.target.value)}
              />
            </label>
            <label className="full">
              Descrição
              <textarea
                id="site-body"
                maxLength={1200}
                rows={4}
                placeholder="Explique a atualização ou evento para os duelistas."
                value={postBody}
                onChange={(e) => setPostBody(e.target.value)}
              />
            </label>
            <label className="full">
              <span id="site-label-caption">
                {postType === 'home-roadmap'
                  ? 'Status do capítulo (ex.: Em desenvolvimento)'
                  : 'Chamada / etiqueta'}
              </span>
              <input
                id="site-label"
                maxLength={60}
                placeholder="Ex.: EVENTO ESPECIAL"
                value={postLabel}
                onChange={(e) => setPostLabel(e.target.value)}
              />
            </label>
            <label className="full">
              Imagem do pôster (PNG, JPEG, WebP até 5 MB)
              <input
                id="site-upload"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                disabled={postUploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  void handlePostUpload(f);
                  e.target.value = '';
                }}
              />
              <input id="site-image-url" type="hidden" value={postImage} />
              <small>
                A imagem é enviada ao servidor e fica disponível para os jogadores após a
                publicação.
              </small>
            </label>
            <div className="full site-image-shell">
              <img
                id="site-image-preview"
                alt="Prévia da imagem enviada"
                src={postImage || undefined}
                hidden={!postImage}
              />
            </div>
            <label>
              Texto do botão (opcional)
              <input
                id="site-action-label"
                maxLength={48}
                placeholder="Ex.: Visitar loja"
                value={postActionLabel}
                onChange={(e) => setPostActionLabel(e.target.value)}
              />
            </label>
            <label>
              Destino do botão
              <select
                id="site-action-view"
                value={postActionView}
                onChange={(e) => setPostActionView(e.target.value)}
              >
                <option value="">Sem botão</option>
                <option value="loja">Loja</option>
                <option value="torneios">Torneios</option>
                <option value="ranking">Ranking</option>
                <option value="duelo">Duelo</option>
                <option value="decks">Deckbuild</option>
                <option value="inicio">Início</option>
                <option value="perfil">Perfil</option>
                <option value="colecao">Coleção</option>
                <option value="cartas">Catálogo</option>
                <option value="clans">Clãs</option>
              </select>
            </label>
            <label>
              Ordem de exibição
              <input
                id="site-order"
                type="number"
                min={-9999}
                max={9999}
                value={postOrder}
                onChange={(e) => setPostOrder(e.target.value)}
              />
            </label>
            <label className="site-published-label">
              <input
                id="site-published"
                type="checkbox"
                checked={postPublished}
                onChange={(e) => setPostPublished(e.target.checked)}
              />{' '}
              Publicar para jogadores
            </label>

            <div className="full site-editor-actions">
              <button
                className="primary"
                id="site-save"
                type="submit"
                disabled={savePostMutation.isPending}
              >
                Salvar conteúdo
              </button>
              <button
                className="secondary"
                id="site-delete"
                type="button"
                hidden={!currentPostId}
                disabled={deletePostMutation.isPending}
                onClick={async () => {
                  if (
                    !currentPostId ||
                    !await confirmDialog('Excluir esta publicação permanentemente?')
                  ) {
                    return;
                  }
                  deletePostMutation.mutate();
                }}
              >
                Excluir publicação
              </button>
            </div>
          </form>

          <div
            className="site-editor-preview"
            id="site-preview"
            aria-label="Prévia do conteúdo"
          >
            <div className="site-preview-copy">
              <small>{postPreviewTag}</small>
              <h3>{postTitle || 'Título da publicação'}</h3>
              <p>{postBody || 'Aqui aparece a descrição que os jogadores vão ler.'}</p>
            </div>
          </div>
        </article>

        <article className="tile site-manager-tile">
          <div className="tile-head">
            <div>
              <span className="eyebrow">BIBLIOTECA EDITORIAL</span>
              <h2>Publicações</h2>
            </div>
            <button
              id="site-refresh"
              type="button"
              className="secondary"
              disabled={contentQuery.isFetching}
              onClick={() => void contentQuery.refetch()}
            >
              ↻
            </button>
          </div>

          <label>
            Filtrar por página
            <select
              id="site-filter"
              value={postFilter}
              onChange={(e) => setPostFilter(e.target.value)}
            >
              <option value="">Todas as páginas</option>
              <option value="inicio">Início</option>
              <option value="loja">Loja</option>
              <option value="torneios">Torneios</option>
              <option value="ranking">Ranking</option>
              <option value="perfil">Perfil</option>
              <option value="decks">Deckbuild</option>
              <option value="duelo">Duelo</option>
              <option value="clans">Clãs</option>
              <option value="colecao">Coleção</option>
              <option value="cartas">Catálogo</option>
            </select>
          </label>
          <small id="site-count">{filteredPosts.length} publicação(ões)</small>

          <div id="site-items" className="site-managed-list">
            {contentQuery.isPending ? (
              'Carregando publicações…'
            ) : filteredPosts.length === 0 ? (
              'Nenhuma publicação nesta página. Crie a primeira acima.'
            ) : (
              filteredPosts.map((item) => {
                const pageKey = item.pageKey ?? item.page ?? 'inicio';
                const kind = item.type ?? item.kind ?? 'poster';
                const isPub = Boolean(item.published ?? item.isPublished);
                return (
                  <article key={item.id} className="site-managed-row">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt="" loading="lazy" />
                    ) : null}
                    <div>
                      <strong>{item.title}</strong>
                      <small>
                        {SITE_PAGES[pageKey] || pageKey} · {SITE_TYPE_LABELS[kind] || kind} ·{' '}
                        {isPub ? 'PUBLICADA' : 'RASCUNHO'} · ordem {item.sortOrder ?? 0}
                      </small>
                      <p>{item.body}</p>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => editPost(item)}
                    >
                      Editar
                    </button>
                  </article>
                );
              })
            )}
          </div>
        </article>
      </div>

      <p
        id="site-status"
        className={`global-message${siteStatus.error ? ' error' : ''}`}
        role="status"
        aria-live="polite"
      >
        {siteStatus.text}
      </p>
      <p className="footnote">
        O editor acrescenta blocos às páginas existentes, sem permitir código HTML ou scripts.
        Pôsteres publicados aparecem ao abrir/atualizar o portal. Arquivos enviados ficam em
        public/uploads/site-posters e devem ser incluídos no backup.
      </p>
    </section>
  );
}
