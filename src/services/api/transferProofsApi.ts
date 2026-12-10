import { ApiError, apiRequest, apiUrl, renewToken } from './apiConfig';
import { session } from '../auth/session';

export type TransferProofStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export interface BackendTransferProof {
  id: string;
  orderId: string;
  customerId: string;
  amount: string | number;
  referenceNumber?: string | null;
  status: TransferProofStatus;
  mimeType: string;
  sizeBytes: number;
  rejectionReason?: string | null;
  reviewedById?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  order?: {
    id: string;
    number: number;
    status: string;
    version: number;
    total: string | number;
    paymentStatus: string;
    facilityId: string;
    facility?: { id: string; name: string } | null;
    customer?: {
      id: string;
      user?: { name: string; email: string; phone?: string | null } | null;
    } | null;
  };
}

export async function listTransferProofs(
  status?: TransferProofStatus,
): Promise<BackendTransferProof[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<BackendTransferProof[]>(`/orders/transfer-proofs${query}`, {
    method: 'GET',
    token: session.getToken(),
  });
}

export async function listOrderTransferProofs(
  orderId: string,
): Promise<BackendTransferProof[]> {
  return apiRequest<BackendTransferProof[]>(`/orders/${orderId}/transfer-proofs`, {
    method: 'GET',
    token: session.getToken(),
  });
}

export async function fetchTransferProofImageUrl(
  orderId: string,
  proofId: string,
): Promise<string> {
  const send = (token: string | null) =>
    fetch(`${apiUrl}/orders/${orderId}/transfer-proofs/${proofId}/image`, {
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
      cache: 'no-store',
    });

  let response: Response;
  try {
    const token = session.getToken();
    response = await send(token);
    if (response.status === 401 && token) {
      const renewed = await renewToken();
      if (renewed) response = await send(renewed);
    }
  } catch {
    throw new ApiError('No se pudo conectar con el servidor.', 0);
  }
  if (!response.ok) {
    throw new ApiError('No se pudo cargar el comprobante.', response.status);
  }
  return URL.createObjectURL(await response.blob());
}

export async function reviewTransferProof(
  orderId: string,
  proofId: string,
  payload: {
    expectedVersion: number;
    decision: 'APPROVE' | 'REJECT';
    note?: string;
    rejectionReason?: string;
  },
) {
  return apiRequest(`/orders/${orderId}/transfer-proofs/${proofId}/review`, {
    method: 'POST',
    token: session.getToken(),
    body: JSON.stringify(payload),
  });
}
