import type { DepthBox3D } from '../core/depthSorter';
import type { ActorEntity } from '../rpg/gameLoop';
import type { WorldPropEntity } from '../core/worldMap';

export type PooledRenderNodeKind = 'prop' | 'actor' | 'fauna';

/**
 * Reusable renderable node struct used inside IsoSceneView.renderFrame()
 * to eliminate per-entity object + closure allocations every frame.
 */
export interface PooledRenderableNode extends DepthBox3D {
  kind: 'prop' | 'actor';
  nodeKind: PooledRenderNodeKind;
  propRef: WorldPropEntity | null;
  actorRef: ActorEntity | null;
  faunaIndex: number;
  // Precomputed prop screen/lighting payload
  scrX: number;
  scrY: number;
  rotRx: number;
  rotRy: number;
  rotW: number;
  rotH: number;
  propElevation: number;
  fovFactor: number;
  isPlayer: boolean;
}

/**
 * Fixed-growth object pool for PooledRenderableNode instances.
 * Call `reset()` at the start of each frame and `acquire()` per visible entity.
 */
export class RenderNodePool {
  private readonly pool: PooledRenderableNode[] = [];
  private usedCount = 0;

  public reset(): void {
    // Clear object references on previously used slots to avoid retaining old map entities
    for (let i = 0; i < this.usedCount; i++) {
      const node = this.pool[i];
      node.propRef = null;
      node.actorRef = null;
      node.faunaIndex = -1;
    }
    this.usedCount = 0;
  }

  public get activeCount(): number {
    return this.usedCount;
  }

  public get capacity(): number {
    return this.pool.length;
  }

  public acquire(): PooledRenderableNode {
    if (this.usedCount < this.pool.length) {
      return this.pool[this.usedCount++];
    }
    const node: PooledRenderableNode = {
      id: '',
      rxMin: 0,
      rxMax: 0,
      ryMin: 0,
      ryMax: 0,
      zMin: 0,
      zMax: 0,
      occludesVision: false,
      kind: 'prop',
      nodeKind: 'prop',
      propRef: null,
      actorRef: null,
      faunaIndex: -1,
      scrX: 0,
      scrY: 0,
      rotRx: 0,
      rotRy: 0,
      rotW: 1,
      rotH: 1,
      propElevation: 0,
      fovFactor: 1,
      isPlayer: false
    };
    this.pool.push(node);
    this.usedCount++;
    return node;
  }
}
