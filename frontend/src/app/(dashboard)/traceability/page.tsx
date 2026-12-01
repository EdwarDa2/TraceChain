'use client';

import Link from 'next/link';
import { LotSelect } from '../../../components/lot-select';
import { GitBranch, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  DataTable, ErrorState, PageHeader, Panel, StatusBadge,
} from '../../../components/ui';
import { GraphViewer, type GraphNode } from '../../../components/graph-viewer';
import { useApiMutation } from '../../../hooks/use-api';
import { statusLabel } from '../../../lib/labels';
import type { TraceResult } from '../../../lib/types';

type Mode = 'FORWARD' | 'BACKWARD' | 'GENEALOGY' | 'COMMON_ORIGINS' | 'PATHS';
const MODES: { value: Mode; label: string }[] = [
  { value: 'FORWARD', label: 'Ver derivados' }, { value: 'BACKWARD', label: 'Ver antecedentes' },
  { value: 'GENEALOGY', label: 'Antecedentes y derivados' }, { value: 'COMMON_ORIGINS', label: 'Buscar orígenes comunes' },
  { value: 'PATHS', label: 'Ver conexión' },
];

export default function TraceabilityPage() {
  const [extra, setExtra] = useState<string[]>([]);
  const run = useApiMutation<TraceResult>();
  const [mode, setMode] = useState<Mode>('FORWARD');
  const [root, setRoot] = useState('');
  const [target, setTarget] = useState('');
  const [depth, setDepth] = useState(10);
  const [result, setResult] = useState<TraceResult | null>(null);
  const [executed, setExecuted] = useState<{ ids: string[]; mode: Mode; depth: number } | null>(null);
  const ids = mode === 'COMMON_ORIGINS' ? [root, target, ...extra] : mode === 'PATHS' ? [root, target] : [root];
  const valid = ids.every(Boolean) && new Set(ids).size === ids.length;
  const changed = executed && (mode !== executed.mode || depth !== executed.depth || ids.join() !== executed.ids.join());
  const [error, setError] = useState<unknown>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('mode');
    if (requested && MODES.some((item) => item.value === requested)) {
      setMode(requested as Mode);
    }
    const identifiers = (params.get('lotIds') ?? '').split(',').filter(Boolean).slice(0, 5);
    setExtra(identifiers.slice(2));
    if (identifiers.length > 0) setRoot(identifiers[0]);
    if (identifiers.length > 1) setTarget(identifiers[1]);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    setError(null);
    try {
      const query = `?maxDepth=${depth}`;
      const data = mode === 'FORWARD' || mode === 'BACKWARD' || mode === 'GENEALOGY'
        ? await run.mutateAsync({ path: `/traceability/${root}/${mode.toLowerCase()}${query}`, method: 'GET' })
        : mode === 'COMMON_ORIGINS'
          ? await run.mutateAsync({ path: '/traceability/common-origins',
            body: { lotIds: ids, maxDepth: depth } })
          : await run.mutateAsync({ path: '/traceability/paths',
            body: { sourceLotId: root, targetLotId: target, mode: 'SHORTEST', maxDepth: depth } });
      setExecuted({ ids, mode, depth });
      setResult(data);
      setSelected(null);
    } catch (cause) { setError(cause); }
  }

  const name = (id: string) => result?.lots.find(lot => lot.lotId === id)?.code
    ?? result?.graph.nodes.find(node => node.id === id || (node as GraphNode).entityId === id)?.label ?? id;

  return (
    <>
      <PageHeader title="Trazabilidad" description="Sigue un lote desde sus ingredientes hasta los productos derivados." />
      <Panel tight>
        <form className="trace-toolbar" onSubmit={submit}>
          <div className="trace-section">
            <span className="trace-label">¿Qué quieres analizar?</span>
            <div className="mode-pills" role="group" aria-label="Modalidad de trazabilidad">
              {MODES.map((item) => <button type="button" key={item.value}
                aria-pressed={mode === item.value} data-active={mode === item.value}
                onClick={() => setMode(item.value)}>{item.label}</button>)}
            </div>
          </div>
          <div className="trace-section">
            <span className="trace-label">Desde qué lote</span>
            <div className="trace-fields">
              <LotSelect label="Lote origen" value={root} onChange={setRoot} />
              {(mode === 'COMMON_ORIGINS' || mode === 'PATHS') &&
                <LotSelect label="Segundo lote" value={target} onChange={setTarget} />}
              {mode === 'COMMON_ORIGINS' && extra.map((id, i) =>
                <div className="trace-extra" key={i}>
                  <LotSelect label={`Lote ${i + 3}`} value={id}
                    onChange={value => setExtra(extra.map((item, j) => j === i ? value : item))} />
                  <button className="button button-quiet" type="button"
                    onClick={() => setExtra(extra.filter((_, j) => j !== i))}>Quitar lote {i + 3}</button>
                </div>)}
              {mode === 'COMMON_ORIGINS' && extra.length < 3 &&
                <button className="button add-lot" type="button"
                  onClick={() => setExtra([...extra, ''])}>+ Añadir otro lote</button>}
              <div className="trace-actions">
                <label className="field">
                  <span>Profundidad (niveles)</span>
                  <input required type="number" title="Cada nivel representa una transformación del lote"
                    min={1} max={20} value={depth} aria-label="Máximo de niveles"
                    onChange={(event) => setDepth(Number(event.target.value))} />
                </label>
                <button className="button button-primary" disabled={run.isPending || !valid} type="submit">
                  <Search size={14} aria-hidden /> Consultar
                </button>
              </div>
            </div>
            <p className={`trace-hint${valid ? '' : ' trace-hint-attention'}`}>
              {valid ? 'Cada nivel equivale a una transformación; la consulta distingue vacío, parcial y no disponible.'
                : 'Selecciona un lote distinto en cada campo y pulsa Consultar.'}
            </p>
          </div>
        </form>
      </Panel>

      {changed && <p role="status">Selección modificada. Pulsa Consultar para actualizar el resultado.</p>}
      {error ? <ErrorState error={error} /> : null}

      {result && executed ? (
        <div className="workspace" style={{ marginTop: 16 }}>
          <div className="workspace-main">
            <div className="panel" style={{ overflow: 'hidden' }}>
              <header className="panel-header">
                <div className="toolbar"><GitBranch size={15} aria-hidden />
                  <strong>{statusLabel(result.queryType)}</strong>
                  <span>{executed.ids.map(name).join(' · ')} · máximo {executed.depth} niveles</span>
                  <StatusBadge status={result.status} />
                </div>
                <span data-muted>{result.metadata.durationMs.toFixed(0)} ms</span>
              </header>
              <div className="graph-grid">
                <GraphViewer nodes={result.graph.nodes as GraphNode[]} edges={result.graph.edges}
                  rootIds={executed.ids} onSelect={setSelected} />
                <aside className="graph-detail">
                  <h3>Detalle del nodo</h3>
                  <p data-muted style={{ marginTop: 8 }}>
                    {selected ? `${selected.type}: ${selected.label}` : 'Selecciona un nodo del grafo.'}
                  </p>
                  {selected?.type === 'Lote' && selected.entityId &&
                    <Link href={`/inventory/${selected.entityId}`}>Abrir ficha del lote</Link>}
                  <p>{result.lots.length} lotes en el resultado · {result.graph.nodes.length} nodos visibles</p>
                  <p data-muted className="critical-note">Un origen común es una hipótesis, no una causa. La dependencia productiva no demuestra contaminación.</p>
                  {result.metadata.warnings.map((warning) =>
                    <div className="warning-strip" key={warning.code} style={{ marginTop: 8 }}>{warning.message}</div>)}
                </aside>
              </div>
            </div>
          </div>
          <div className="workspace-side">
            <Panel title="Resultados" tight>
              <DataTable columns={[
                { key: 'code', label: 'Lote', render: row => <Link href={`/inventory/${row.lotId}`}>{row.code}</Link> },
                { key: 'depth', label: 'Nivel' },
                { key: 'direction', label: 'Dirección', render: row => statusLabel(row.direction) },
              ]} rows={result.lots}
                empty="Sin lotes en el alcance consultado." />
            </Panel>
            {result.paths.length > 0 ? (
              <Panel title="Caminos" tight>
                <div className="result-list">
                  {result.paths.map((path, index) => (
                    <div className="result-row" key={index}>
                      <span>{path.nodeIds.map(name).join(' → ')}</span>
                      <strong>{path.depth}</strong>
                    </div>
                  ))}
                </div>
              </Panel>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="state" style={{ marginTop: 16 }}>
          El grafo aparecerá aquí después de ejecutar una consulta.
        </div>
      )}
    </>
  );
}
