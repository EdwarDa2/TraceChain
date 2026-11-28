'use client';

import { useState } from 'react';
import { useApiQuery, useApiResponse } from '../hooks/use-api';
import type { Lot } from '../lib/types';
import { Field } from './ui';

export function LotSelect({ label, value, onChange }: {
  label: string; value: string; onChange: (value: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const limit = 20;
  const list = useApiResponse<Lot[]>(`/lots?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`);
  const rows = list.data?.data ?? [];
  const missing = Boolean(value) && !rows.some(lot => lot.id === value);
  const selected = useApiQuery<Lot>(missing ? `/lots/${encodeURIComponent(value)}` : null);
  return <div className="form-grid">
    <Field label="Filtrar opciones por código"><input type="search" value={search}
      onChange={e => { setSearch(e.target.value); setPage(1); }} /></Field>
    <Field label={label}><select aria-label={label} required value={value} onChange={e => onChange(e.target.value)}>
      <option value="">Seleccionar…</option>
      {missing && <option value={value}>{selected.data?.code ?? value}</option>}
      {rows.map(lot => <option key={lot.id} value={lot.id}>{lot.code} · {lot.productName}</option>)}
    </select></Field>
    <div className="toolbar">
      <button type="button" className="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</button>
      <span aria-live="polite">{list.isError ? 'Error al consultar los lotes' : list.isPending ? 'Buscando…'
        : rows.length ? `Página ${page} · ${list.data?.meta?.total ?? rows.length} lotes` : 'Sin coincidencias'}</span>
      <button type="button" className="button" disabled={page * limit >= (list.data?.meta?.total ?? 0)}
        onClick={() => setPage(page + 1)}>Siguiente</button>
      {list.isError && <button type="button" className="button" onClick={() => list.refetch()}>Reintentar</button>}
    </div>
  </div>;
}
