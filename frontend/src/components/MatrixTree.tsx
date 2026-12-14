import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { MatrixNode, MatrixTreeResponse } from '../types';
import { Button, ErrorState, LoadingSkeleton } from './ui';

interface Props {
  versionId: string;
  mode: 'admin' | 'member';
  levels?: number;
  rootNodeId?: string;
}

function nodeLabel(node: MatrixNode): string {
  if (node.isSystemRoot) return 'System root';
  return node.member?.fullName ?? 'Vacant position';
}

export function MatrixTree({ versionId, mode, levels = 3, rootNodeId }: Props) {
  const [nodes, setNodes] = useState<Record<string, MatrixNode>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [rootId, setRootId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fullscreen, setFullscreen] = useState(false);
  const [loadingChildren, setLoadingChildren] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const endpoint =
    mode === 'admin'
      ? `/matrix/plans/${versionId}/tree?levels=${levels}${rootNodeId ? `&rootNodeId=${rootNodeId}` : ''}`
      : `/matrix/my-tree/${versionId}?levels=${levels}`;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['matrix-tree', versionId, mode, levels, rootNodeId ?? null],
    queryFn: async () => (await api.get<MatrixTreeResponse>(endpoint)).data,
    enabled: Boolean(versionId),
  });

  useEffect(() => {
    if (!data) return;
    const map: Record<string, MatrixNode> = {};
    data.nodes.forEach((node) => {
      map[node.id] = node;
    });
    setNodes(map);
    setRootId(data.rootNodeId);
    const initialExpanded: Record<string, boolean> = {};
    data.nodes.forEach((node) => {
      if (node.childCount > 0) initialExpanded[node.id] = true;
    });
    setExpanded(initialExpanded);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [data]);

  const mergeNodes = useCallback((incoming: MatrixNode[]) => {
    setNodes((current) => {
      const next = { ...current };
      incoming.forEach((node) => {
        next[node.id] = node;
      });
      return next;
    });
  }, []);

  const loadChildren = useCallback(
    async (nodeId: string) => {
      setLoadingChildren(nodeId);
      setError(null);
      try {
        const response = await api.get<MatrixTreeResponse>(`/matrix/nodes/${nodeId}/children?levels=1`);
        mergeNodes(response.data.nodes);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoadingChildren(null);
      }
    },
    [mergeNodes],
  );

  const toggle = useCallback(
    async (node: MatrixNode) => {
      const isOpen = expanded[node.id];
      if (isOpen) {
        setExpanded((current) => ({ ...current, [node.id]: false }));
        return;
      }
      const hasLoadedChildren = Object.values(nodes).some((candidate) => candidate.parentId === node.id);
      if (!hasLoadedChildren && node.childCount > 0) {
        await loadChildren(node.id);
      }
      setExpanded((current) => ({ ...current, [node.id]: true }));
    },
    [expanded, nodes, loadChildren],
  );

  const childrenOf = useCallback(
    (nodeId: string) =>
      Object.values(nodes)
        .filter((node) => node.parentId === nodeId)
        .sort((a, b) => a.position - b.position),
    [nodes],
  );

  const root = rootId ? nodes[rootId] : null;
  const width = data?.version.width ?? 0;
  const height = data?.version.height ?? 0;

  const toggleFullscreen = async () => {
    const element = containerRef.current;
    if (!element) return;
    if (!document.fullscreenElement) {
      await element.requestFullscreen().catch(() => undefined);
      setFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => undefined);
      setFullscreen(false);
    }
  };

  const onMouseDown = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('button')) return;
    dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
  };
  const onMouseMove = (event: React.MouseEvent) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.panX + (event.clientX - dragRef.current.x),
      y: dragRef.current.panY + (event.clientY - dragRef.current.y),
    });
  };
  const onMouseUp = () => {
    dragRef.current = null;
  };

  const renderNode = (node: MatrixNode, depthGuard = 0): JSX.Element => {
    if (depthGuard > 25) return <></>;
    const children = childrenOf(node.id);
    const isOpen = expanded[node.id];
    const canExpand = node.childCount > 0 || node.freePositions.length > 0;
    const isRoot = node.isSystemRoot;

    return (
      <div key={node.id} className="flex items-start gap-0">
        <div
          className={`w-[190px] shrink-0 rounded-md border px-2.5 py-2 ${
            isRoot
              ? 'border-slate-300 bg-slate-100'
              : node.member
                ? 'border-slate-200 bg-white shadow-card'
                : 'border-dashed border-slate-300 bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {isRoot ? 'ROOT' : `L${node.depth} · P${node.position}`}
            </span>
            {node.member?.isDirectReferral ? (
              <span className="rounded bg-brand-50 px-1 text-[9px] font-medium text-brand-700">Direct</span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[12px] font-semibold text-slate-900">{nodeLabel(node)}</p>
          <p className="truncate text-[11px] text-slate-500">{node.member?.memberCode ?? '—'}</p>
          <div className="mt-1 flex items-center justify-between gap-1">
            <span className="flex items-center gap-1 text-[10px] text-slate-500">
              <Users className="h-3 w-3" /> {node.descendantCount} team
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                node.member?.status === 'ACTIVE'
                  ? 'bg-emerald-500'
                  : node.member
                    ? 'bg-amber-500'
                    : 'bg-slate-300'
              }`}
              title={node.member?.status ?? 'Vacant'}
            />
          </div>
          {canExpand ? (
            <button
              type="button"
              onClick={() => void toggle(node)}
              className="mt-1 flex w-full items-center justify-center gap-1 rounded border border-slate-200 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50"
            >
              {loadingChildren === node.id ? (
                'Loading…'
              ) : isOpen ? (
                <>
                  <ChevronDown className="h-3 w-3" /> Collapse
                </>
              ) : (
                <>
                  <ChevronRight className="h-3 w-3" /> Expand ({node.childCount})
                </>
              )}
            </button>
          ) : null}
        </div>

        {isOpen ? (
          <div className="ml-3 flex flex-col gap-1.5 border-l border-slate-200 pl-3">
            {children.map((child) => renderNode(child, depthGuard + 1))}
            {node.depth < height
              ? node.freePositions.slice(0, Math.max(width - children.length, 0)).map((position) => (
                  <div
                    key={`${node.id}-free-${position}`}
                    className="w-[190px] rounded-md border border-dashed border-slate-200 bg-white/60 px-2.5 py-2"
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                      L{node.depth + 1} · P{position}
                    </p>
                    <p className="text-[11px] text-slate-400">Available position</p>
                  </div>
                ))
              : null}
          </div>
        ) : null}
      </div>
    );
  };

  const content = useMemo(() => {
    if (isLoading) return <LoadingSkeleton rows={5} />;
    if (isError) return <ErrorState message="Could not load the matrix tree" onRetry={() => void refetch()} />;
    if (!root) return <ErrorState message="No matrix position found for this plan version" />;
    return (
      <div
        className="min-h-[320px] cursor-grab select-none overflow-hidden p-4 active:cursor-grabbing"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
      >
        <div
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0' }}
          className="inline-block"
        >
          {renderNode(root)}
        </div>
      </div>
    );
  }, [isLoading, isError, root, pan, zoom, expanded, nodes, loadingChildren, height, width, refetch]);

  return (
    <div
      ref={containerRef}
      className={`card overflow-hidden ${fullscreen ? 'fixed inset-0 z-50 rounded-none' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
            {width} × {height}
          </span>
          <span>{Object.keys(nodes).length} loaded nodes</span>
          {data?.truncated ? <span className="text-amber-600">Deeper levels load on demand</span> : null}
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" onClick={() => setZoom((value) => Math.max(0.4, Number((value - 0.1).toFixed(2))))}>
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-10 text-center text-[11px] tabular-nums text-slate-600">{Math.round(zoom * 100)}%</span>
          <Button size="sm" onClick={() => setZoom((value) => Math.min(1.8, Number((value + 0.1).toFixed(2))))}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>
          {mode === 'admin' && data ? (
            <Button size="sm" onClick={() => setRootId(data.rootNodeId)}>
              <Crosshair className="h-3.5 w-3.5" /> Root
            </Button>
          ) : null}
          <Button size="sm" onClick={() => void toggleFullscreen()}>
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>
      {error ? <div className="border-b border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-700">{error}</div> : null}
      {content}
    </div>
  );
}
