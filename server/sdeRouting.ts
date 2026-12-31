import fs from 'node:fs';
import zlib from 'node:zlib';
import type { RouteFlag } from '../shared/types.ts';
import { resolveSdeDataFile } from './sdePaths.ts';

interface StargateGraphFile {
  buildNumber: number;
  releaseDate: string;
  security: Record<string, number>;
  adj: Record<string, number[]>;
}

interface LoadedGraph {
  buildNumber: number;
  /** Compact 0..N-1 integer node indexing for ultra-fast TypedArray BFS/Dijkstra. */
  idToIdx: Map<number, number>;
  idxToId: Int32Array;
  security: Float32Array;
  neighbors: Int32Array[];
}

const PENALTY_WEIGHT = 100_000;
const HIGHSEC_THRESHOLD = 0.45;
const ROUTE_CACHE_LIMIT = 5_000;

let cachedGraph: LoadedGraph | null | undefined;
const routeMemo = new Map<string, number | null>();

function loadStargateGraph(): LoadedGraph | null {
  if (cachedGraph !== undefined) return cachedGraph;
  const filePath = resolveSdeDataFile('stargate-graph.json.gz');
  if (!filePath) {
    cachedGraph = null;
    return null;
  }

  try {
    const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(filePath)).toString('utf8')) as StargateGraphFile;
    const systemIds = new Set<number>();
    for (const k of Object.keys(raw.adj)) systemIds.add(Number(k));
    for (const list of Object.values(raw.adj)) {
      for (const id of list) systemIds.add(Number(id));
    }

    const sortedIds = Array.from(systemIds).sort((a, b) => a - b);
    const n = sortedIds.length;
    const idToIdx = new Map<number, number>();
    const idxToId = new Int32Array(n);
    const security = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const id = sortedIds[i];
      idToIdx.set(id, i);
      idxToId[i] = id;
      security[i] = Number(raw.security[String(id)] ?? 0);
    }

    const neighbors: Int32Array[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const rawList = raw.adj[String(sortedIds[i])] ?? [];
      const mapped: number[] = [];
      for (const destId of rawList) {
        const destIdx = idToIdx.get(Number(destId));
        if (destIdx !== undefined) mapped.push(destIdx);
      }
      neighbors[i] = Int32Array.from(mapped);
    }

    cachedGraph = {
      buildNumber: Number(raw.buildNumber ?? 0),
      idToIdx,
      idxToId,
      security,
      neighbors,
    };
    return cachedGraph;
  } catch (err) {
    console.warn('[Cryo Ops] Stargate-Graph konnte nicht geladen werden:', err);
    cachedGraph = null;
    return null;
  }
}

/**
 * Unweighted BFS for EVE's `shortest` route flag.
 */
function bfsShortestJumps(graph: LoadedGraph, startIdx: number, goalIdx: number): number | null {
  const n = graph.idxToId.length;
  const dist = new Int32Array(n).fill(-1);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  dist[startIdx] = 0;
  queue[tail++] = startIdx;

  while (head < tail) {
    const cur = queue[head++];
    const nextDist = dist[cur] + 1;
    const adj = graph.neighbors[cur];
    for (let i = 0; i < adj.length; i++) {
      const nb = adj[i];
      if (dist[nb] !== -1) continue;
      if (nb === goalIdx) return nextDist;
      dist[nb] = nextDist;
      queue[tail++] = nb;
    }
  }
  return null;
}

/**
 * Binary-heap Dijkstra for EVE's `secure` (prefer >= 0.45) and `insecure` (prefer < 0.45) route flags.
 * Returns the exact jump count of the minimum-cost route.
 */
function dijkstraWeightedJumps(
  graph: LoadedGraph,
  startIdx: number,
  goalIdx: number,
  preferHighsec: boolean,
): number | null {
  const n = graph.idxToId.length;
  const bestCost = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  const hops = new Int32Array(n).fill(-1);

  // Parallel array min-heap (nodeIdx, cost) — avoids object allocations in hot loop
  const heapNodes: number[] = [startIdx];
  const heapCosts: number[] = [0];
  bestCost[startIdx] = 0;
  hops[startIdx] = 0;

  const push = (node: number, cost: number) => {
    let i = heapNodes.length;
    heapNodes.push(node);
    heapCosts.push(cost);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapCosts[parent] <= heapCosts[i]) break;
      const tn = heapNodes[parent];
      const tc = heapCosts[parent];
      heapNodes[parent] = heapNodes[i];
      heapCosts[parent] = heapCosts[i];
      heapNodes[i] = tn;
      heapCosts[i] = tc;
      i = parent;
    }
  };

  const pop = (): [number, number] => {
    const topNode = heapNodes[0];
    const topCost = heapCosts[0];
    const lastNode = heapNodes.pop()!;
    const lastCost = heapCosts.pop()!;
    if (heapNodes.length > 0) {
      heapNodes[0] = lastNode;
      heapCosts[0] = lastCost;
      let i = 0;
      const len = heapNodes.length;
      while (true) {
        const left = (i << 1) + 1;
        const right = left + 1;
        let smallest = i;
        if (left < len && heapCosts[left] < heapCosts[smallest]) smallest = left;
        if (right < len && heapCosts[right] < heapCosts[smallest]) smallest = right;
        if (smallest === i) break;
        const tn = heapNodes[i];
        const tc = heapCosts[i];
        heapNodes[i] = heapNodes[smallest];
        heapCosts[i] = heapCosts[smallest];
        heapNodes[smallest] = tn;
        heapCosts[smallest] = tc;
        i = smallest;
      }
    }
    return [topNode, topCost];
  };

  while (heapNodes.length > 0) {
    const [cur, curCost] = pop();
    if (curCost > bestCost[cur]) continue;
    if (cur === goalIdx) return hops[cur];

    const curHops = hops[cur];
    const adj = graph.neighbors[cur];
    for (let i = 0; i < adj.length; i++) {
      const nb = adj[i];
      const isHighsec = graph.security[nb] >= HIGHSEC_THRESHOLD;
      // Destination system itself is not penalized when entering if it's the final stop
      const penalized = nb !== goalIdx && (preferHighsec ? !isHighsec : isHighsec);
      const stepCost = penalized ? PENALTY_WEIGHT : 1;
      const nextCost = curCost + stepCost;
      if (nextCost < bestCost[nb]) {
        bestCost[nb] = nextCost;
        hops[nb] = curHops + 1;
        push(nb, nextCost);
      }
    }
  }

  return null;
}

/**
 * Computes exact EVE jump count offline using CCP's SDE stargate graph.
 * Returns `null` if either system is outside K-space (e.g., Wormhole/Pochven) or unreachable.
 */
export function computeOfflineRouteJumps(
  originSystemId: number,
  destSystemId: number,
  flag: RouteFlag = 'secure',
): number | null {
  if (!Number.isFinite(originSystemId) || !Number.isFinite(destSystemId)) return null;
  if (originSystemId === destSystemId) return 0;

  const a = originSystemId < destSystemId ? originSystemId : destSystemId;
  const b = originSystemId < destSystemId ? destSystemId : originSystemId;
  const cacheKey = `${flag}:${a}:${b}`;
  if (routeMemo.has(cacheKey)) {
    return routeMemo.get(cacheKey) ?? null;
  }

  const graph = loadStargateGraph();
  if (!graph) return null;

  const startIdx = graph.idToIdx.get(originSystemId);
  const goalIdx = graph.idToIdx.get(destSystemId);
  if (startIdx === undefined || goalIdx === undefined) return null;

  const jumps =
    flag === 'shortest'
      ? bfsShortestJumps(graph, startIdx, goalIdx)
      : dijkstraWeightedJumps(graph, startIdx, goalIdx, flag === 'secure');

  if (routeMemo.size >= ROUTE_CACHE_LIMIT) {
    // Evict oldest quarter to keep memory bounded
    let drop = Math.floor(ROUTE_CACHE_LIMIT / 4);
    for (const key of routeMemo.keys()) {
      routeMemo.delete(key);
      if (--drop <= 0) break;
    }
  }
  routeMemo.set(cacheKey, jumps);
  return jumps;
}

export function getOfflineStargateGraphStats(): {
  loaded: boolean;
  buildNumber: number;
  systems: number;
} {
  const graph = loadStargateGraph();
  return {
    loaded: graph !== null,
    buildNumber: graph?.buildNumber ?? 0,
    systems: graph?.idxToId.length ?? 0,
  };
}
