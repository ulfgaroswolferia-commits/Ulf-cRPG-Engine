import type { Texture } from 'pixi.js';

export interface DualPbrTexturePairLike {
  albedo: Texture;
  normalMat: Texture;
}

/**
 * Safely destroys a DualPbrTexturePair without double-destroying when normalMat aliases albedo.
 */
export function disposeDualPbrTexturePair(pair: DualPbrTexturePairLike): void {
  if (pair.normalMat && pair.normalMat !== pair.albedo) {
    pair.normalMat.destroy(true);
  }
  pair.albedo.destroy(true);
}

/**
 * Generic bounded LRU cache with deterministic resource disposal.
 * Used by IsoSceneView to keep GPU VRAM and backing canvases bounded across map transitions.
 */
export class LruTextureCache<K, V> {
  private readonly map = new Map<K, V>();
  private readonly maxEntries: number;
  private readonly disposeValue: (value: V, key: K) => void;

  constructor(maxEntries: number, disposeValue: (value: V, key: K) => void) {
    this.maxEntries = Math.max(1, maxEntries);
    this.disposeValue = disposeValue;
  }

  public get size(): number {
    return this.map.size;
  }

  public has(key: K): boolean {
    return this.map.has(key);
  }

  public peek(key: K): V | undefined {
    return this.map.get(key);
  }

  public get(key: K): V | undefined {
    const val = this.map.get(key);
    if (val === undefined) return undefined;
    // Refresh LRU recency
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  public set(key: K, value: V): void {
    const existing = this.map.get(key);
    if (existing !== undefined) {
      this.map.delete(key);
      if (existing !== value) {
        this.disposeValue(existing, key);
      }
    } else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.entries().next().value as [K, V] | undefined;
      if (oldest !== undefined) {
        this.map.delete(oldest[0]);
        this.disposeValue(oldest[1], oldest[0]);
      }
    }
    this.map.set(key, value);
  }

  public delete(key: K): boolean {
    const existing = this.map.get(key);
    if (existing === undefined) return false;
    this.map.delete(key);
    this.disposeValue(existing, key);
    return true;
  }

  /**
   * Evicts every entry matching `predicate` and disposes its GPU resources.
   * Returns the number of evicted entries.
   */
  public evictMatching(predicate: (value: V, key: K) => boolean): number {
    let evicted = 0;
    for (const [key, value] of Array.from(this.map.entries())) {
      if (predicate(value, key)) {
        this.map.delete(key);
        this.disposeValue(value, key);
        evicted += 1;
      }
    }
    return evicted;
  }

  /**
   * Evicts oldest entries not in `keepKeys` until `size <= targetSize`.
   */
  public evictOldestOutsideSet(keepKeys: ReadonlySet<K>, targetSize: number): number {
    const limit = Math.max(0, targetSize);
    if (this.map.size <= limit) return 0;
    let evicted = 0;
    for (const [key, value] of Array.from(this.map.entries())) {
      if (this.map.size <= limit) break;
      if (keepKeys.has(key)) continue;
      this.map.delete(key);
      this.disposeValue(value, key);
      evicted += 1;
    }
    return evicted;
  }

  public clear(): void {
    for (const [key, value] of this.map.entries()) {
      this.disposeValue(value, key);
    }
    this.map.clear();
  }

  public values(): IterableIterator<V> {
    return this.map.values();
  }

  public entries(): IterableIterator<[K, V]> {
    return this.map.entries();
  }
}
