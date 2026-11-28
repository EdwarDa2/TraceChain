'use client';

import { useApiQuery } from '../hooks/use-api';
import type { Lot } from '../lib/types';

/** Muestra el lote recognoscible: código · producto, con el UUID en segundo plano. */
export function LotLabel({ lotId, fallback }: { lotId: string; fallback?: string }) {
  const { data: lot } = useApiQuery<Lot>(`/lots/${lotId}`);
  return (
    <span className="lot-label">
      <span title={lotId}>{lot?.code ?? fallback ?? lotId.slice(0, 8)}</span>
      {lot?.productName ? <span className="lot-label-detail">{lot.productName}</span> : null}
    </span>
  );
}
