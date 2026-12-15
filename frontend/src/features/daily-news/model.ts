export type NewsPost = { day: string; slot: number; title: string; imageUrl: string; published: boolean; revision: string };
export type NewsOffer = { day: string; items: NewsPost[] };
export const validNewsImage = (url: string) => /^\/uploads\/site-posters\/[0-9a-f]{32}\.(png|jpg|webp)$/.test(url);
