import { Product, SaleTransaction } from '../types';
import { getAuthToken } from './api';

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function parseAiResponse(res: Response, fallbackError: string): Promise<{ text: string }> {
  const rawText = await res.text();
  let data: any = null;

  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && data.error) ||
      (rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 200) : '');
    throw new Error(message || `${fallbackError} (HTTP ${res.status})`);
  }

  if (!data || typeof data.text !== 'string' || !data.text.trim()) {
    throw new Error(`${fallbackError}: respons AI kosong atau tidak valid.`);
  }

  return { text: data.text };
}

export const generateStockAdvice = async (
  products: Product[],
  recentSales: SaleTransaction[]
): Promise<string> => {
  const res = await fetch('/api/ai/stock-advice', {
    method: 'POST',
    headers: buildAuthHeaders(),
    body: JSON.stringify({
      products,
      sales: recentSales,
    }),
  });

  const data = await parseAiResponse(res, 'Gagal menjalankan analisis restock AI');
  return data.text;
};

export const estimateProjectMaterials = async (
  projectDescription: string,
  availableProducts: Product[]
): Promise<{ text: string }> => {
  const res = await fetch('/api/ai/estimate-project', {
    method: 'POST',
    headers: buildAuthHeaders(),
    body: JSON.stringify({
      projectDescription,
      products: availableProducts,
    }),
  });

  return await parseAiResponse(res, 'Gagal menghitung estimasi kebutuhan bahan tas via AI');
};
