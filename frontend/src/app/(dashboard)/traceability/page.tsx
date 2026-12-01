'use client';

import Link from 'next/link';
import { LotSelect } from '../../../components/lot-select';
import { GitBranch, Search } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  DataTable, ErrorState, PageHeader, Panel, StatusBadge,
} from '../../../components/ui';
import { GraphViewer, type GraphNode } from '../../../components/graph-viewer';
import { useApiMutation, useApiResponse } from '../../../hooks/use-api';
import { statusLabel } from '../../../lib/labels';
import type { Lot, TraceResult } from '../../../lib/types';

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
  const lotCatalog = useApiResponse<Lot[]>('/lots?limit=100');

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
  const products: Record<string, string> = {};
  for (const lot of lotCatalog.data?.data ?? []) {
    products[lot.id] = lot.productName;
    products[`Lote:${lot.id}`] = lot.productName;
  }
  const entityOf = (node: GraphNode) => node.entityId
    ?? (node.id.includes(':') ? node.id.slice(node.id.indexOf(':') + 1) : node.id);
  const legend = result ? (result.queryType === 'BACKWARD'
    ? { root: 'Lote consultado', lots: `Lote${result.lots.length === 1 ? '' : 's'} antecedente${result.lots.length === 1 ? '' : 's'}` }
    : result.queryType === 'FORWARD'
      ? { root: 'Lote consultado', lots: `Lote${result.lots.length === 1 ? '' : 's'} derivado${result.lots.length === 1 ? '' : 's'}` }
      : { root: `Lote${(result.rootLotIds ?? executed?.ids ?? []).length === 1 ? '' : 's'} consultado${(result.rootLotIds ?? executed?.ids ?? []).length === 1 ? '' : 's'}`,
        lots: 'Lotes relacionados' }) : undefined;

  const summary = (() => {
    if (!result) return '';
    const nodes = result.graph.nodes as GraphNode[];
    const edges = result.graph.edges;
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const lotProcess = nodes.find((process) => process.type === 'Proceso' && edges.some((edge) =>
      edge.target === process.id && nodeById.get(edge.source)?.type === 'Lote') && edges.some((edge) =>
      edge.source === process.id && nodeById.get(edge.target)?.type === 'Lote'));
    if (!lotProcess) {
      return `La consulta devolvió ${result.lots.length} ${result.lots.length === 1 ? 'lote' : 'lotes'} y ${nodes.length} nodos visibles.`;
    }
    const inputs = edges.filter((edge) => edge.target === lotProcess.id
      && nodeById.get(edge.source)?.type === 'Lote');
    const outputEdge = edges.find((edge) => edge.source === lotProcess.id
      && nodeById.get(edge.target)?.type === 'Lote');
    const outputNode = outputEdge ? nodeById.get(outputEdge.target) : undefined;
    const outputCode = outputNode?.label ?? 'lote producido';
    const outputProduct = outputNode ? products[entityOf(outputNode)] : undefined;
    return `La orden ${lotProcess.label} utilizó ${inputs.length} ${inputs.length === 1 ? 'lote' : 'lotes'} para producir ${outputCode}${outputProduct ? ` · ${outputProduct}` : ''}.`;
  })();

  const selectedRelation = selected ? (() => {
    const identifier = entityOf(selected);
    if (executed?.ids.includes(identifier)) return 'Lote consultado';
    const lot = result?.lots.find((item) => item.lotId === identifier);
    if (lot) return `${statusLabel(lot.direction)} · nivel ${lot.depth}`;
    return selected.type === 'Proceso' ? 'Paso de transformación' : 'Relación no disponible en el alcance';
  })() : '';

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
                  rootIds={executed.ids} onSelect={setSelected} productNames={products} legend={legend} />
                <aside className="graph-detail">
                  <h3>Detalle del nodo</h3>
                  {selected ? (
                    <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                      <p><strong>{selected.label}</strong>{selected.type === 'Proceso' ? ' · Orden de producción' : ''}</p>
                      {products[entityOf(selected)]
                        ? <p data-muted>{products[entityOf(selected)]}</p> : null}
                      <p data-muted>{selectedRelation}</p>
                      {selected.type === 'Lote' && selected.entityId &&
                        <Link href={`/inventory/${selected.entityId}`}>Abrir ficha del lote</Link>}
                    </div>
                  ) : (
                    <p data-muted style={{ marginTop: 8 }}>{summary}</p>
                  )}
                  <p>{result.lots.length} {result.lots.length === 1 ? 'lote' : 'lotes'} en el resultado · {result.graph.nodes.length} nodos visibles</p>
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
