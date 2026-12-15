import { apiClient } from '@/lib/api';

export interface DiamondPackage {
  code?: string;
  name?: string;
  diamonds: number;
  priceCents?: number;
  priceBrl?: number;
}

export interface DiamondPackagesResponse {
  packages: DiamondPackage[];
  shopEnabled: boolean;
  checkoutAvailable: boolean;
}

export interface DiamondOrder {
  id: number;
  diamonds: number;
  priceBrl: number;
  status: string;
  method?: string;
  createdAt?: string;
}

export interface DiamondCheckoutResponse {
  orderId?: number;
  initPoint?: string;
  sandboxInitPoint?: string;
  checkoutUrl?: string;
}

export interface PixTopupResponse {
  orderId: number;
  status: string;
  qrCode?: string;
  qrCodeBase64?: string;
  ticketUrl?: string;
  expiresAt?: string;
}

export function fetchDiamondPackages() {
  return apiClient.get<DiamondPackagesResponse>('/api/diamond-topups/packages', {
    cache: 'no-store',
  });
}

export function fetchDiamondOrders() {
  return apiClient.get<{ orders: DiamondOrder[] }>('/api/diamond-topups/orders', {
    cache: 'no-store',
  });
}

export function createDiamondCheckout(diamonds: number) {
  return apiClient.post<DiamondCheckoutResponse>('/api/diamond-topups/checkout', { diamonds });
}

export function createPixTopup(diamonds: number, cpf?: string) {
  return apiClient.post<PixTopupResponse>('/api/diamond-topups/pix', {
    diamonds,
    cpf: cpf?.trim() || undefined,
  });
}

export function fetchDiamondPixDetails(orderId: number) {
  return apiClient.post<PixTopupResponse>(`/api/diamond-topups/pix/${orderId}/details`);
}

export function syncDiamondOrders() {
  return apiClient.post<{ ok: boolean; credited?: number }>('/api/diamond-topups/sync');
}
