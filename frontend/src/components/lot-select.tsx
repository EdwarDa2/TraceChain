'use client';

import { useState } from 'react';
import { useApiQuery, useApiResponse } from '../hooks/use-api';
import type { Lot } from '../lib/types';

export function LotSelect({ label, value, onChange }: {
  label: string; value: string; onChange: (value: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;
  const list = useApiResponse<Lot[]>(`/lots?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`);
  const rows = list.data?.data ?? [];
  const missing = Boolean(value) && !rows.some((lot) => lot.id === value);
  const selected = useApiQuery<Lot>(missing ? `/lots/${encodeURIComponent(value)}` : null);
  const total = list.data?.meta?.total ?? rows.length;

  return (
    <div className="lot-select">
      <label className="field">
        <span>{label}</span>
        <input type="search" value={search} placeholder="Buscar por código…"
          aria-label={`Buscar lote para ${label}`}
          onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        <select aria-label={label} required value={value}
          onChange={(event) => onChange(event.target.value)}>
          <option value="">Seleccionar…</option>
          {missing && <option value={value}>{selected.data?.code ?? value}</option>}
          {rows.map((lot) => <option key={lot.id} value={lot.id}>{lot.code} · {lot.productName}</option>)}
        </select>
      </label>
      <div className="lot-pagination">
        <button type="button" className="button button-quiet" disabled={page <= 1}
          onClick={() => setPage(page - 1)}>Anterior</button>
        <span aria-live="polite">{list.isError ? 'Sin resultados'
          : list.isPending ? 'Buscando…'
            : rows.length ? `Página ${page} de ${Math.max(1, Math.ceil(total / limit))} · ${total} lotes`
              : 'Sin coincidencias'}</span>
        <button type="button" className="button button-quiet"
          disabled={page * limit >= total} onClick={() => setPage(page + 1)}>Siguiente</button>
        {list.isError && <button type="button" className="button"
          onClick={() => list.refetch()}>Reintentar</button>}
      </div>
    </div>
  );
}
