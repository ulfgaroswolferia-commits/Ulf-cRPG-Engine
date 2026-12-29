export interface FrameSample {
  renderMs: number;
  sortedChildren: number;
  floorDynamicChildren: number;
  lightCount: number;
}

export interface FrameProfilerSnapshot {
  enabled: boolean;
  frameCount: number;
  renderMsAvg: number;
  renderMsP95: number;
  renderMsMax: number;
  avgSortedChildren: number;
  avgFloorDynamicChildren: number;
  avgLightCount: number;
  uiRefreshCount: number;
  hudRenderCount: number;
  hudDomReplaceCount: number;
}

/**
 * Lightweight rolling profiler for IsoSceneView frame render and HUD refresh telemetry.
 * Designed to have near-zero overhead when disabled (`enabled === false`).
 */
export class FrameProfiler {
  public enabled: boolean;
  private readonly capacity: number;
  private readonly renderMs: Float64Array;
  private readonly sortedChildren: Uint32Array;
  private readonly floorDynamicChildren: Uint32Array;
  private readonly lightCount: Uint16Array;
  private cursor = 0;
  private filled = 0;
  private totalFrames = 0;
  private uiRefreshCount = 0;
  private hudRenderCount = 0;
  private hudDomReplaceCount = 0;

  constructor(enabled = false, capacity = 120) {
    this.enabled = enabled;
    this.capacity = Math.max(8, capacity);
    this.renderMs = new Float64Array(this.capacity);
    this.sortedChildren = new Uint32Array(this.capacity);
    this.floorDynamicChildren = new Uint32Array(this.capacity);
    this.lightCount = new Uint16Array(this.capacity);
  }

  public recordFrame(sample: FrameSample): void {
    if (!this.enabled) return;
    const idx = this.cursor;
    this.renderMs[idx] = sample.renderMs;
    this.sortedChildren[idx] = sample.sortedChildren;
    this.floorDynamicChildren[idx] = sample.floorDynamicChildren;
    this.lightCount[idx] = sample.lightCount;
    this.cursor = (idx + 1) % this.capacity;
    if (this.filled < this.capacity) {
      this.filled += 1;
    }
    this.totalFrames += 1;
  }

  public recordUiRefresh(): void {
    if (!this.enabled) return;
    this.uiRefreshCount += 1;
  }

  public recordHudRender(domReplaced: boolean): void {
    if (!this.enabled) return;
    this.hudRenderCount += 1;
    if (domReplaced) {
      this.hudDomReplaceCount += 1;
    }
  }

  public reset(): void {
    this.cursor = 0;
    this.filled = 0;
    this.totalFrames = 0;
    this.uiRefreshCount = 0;
    this.hudRenderCount = 0;
    this.hudDomReplaceCount = 0;
  }

  public getSnapshot(): FrameProfilerSnapshot {
    const n = this.filled;
    if (n === 0) {
      return {
        enabled: this.enabled,
        frameCount: this.totalFrames,
        renderMsAvg: 0,
        renderMsP95: 0,
        renderMsMax: 0,
        avgSortedChildren: 0,
        avgFloorDynamicChildren: 0,
        avgLightCount: 0,
        uiRefreshCount: this.uiRefreshCount,
        hudRenderCount: this.hudRenderCount,
        hudDomReplaceCount: this.hudDomReplaceCount
      };
    }

    const sortedMs = new Array<number>(n);
    let sumMs = 0;
    let maxMs = 0;
    let sumSorted = 0;
    let sumFloor = 0;
    let sumLights = 0;

    for (let i = 0; i < n; i++) {
      const ms = this.renderMs[i];
      sortedMs[i] = ms;
      sumMs += ms;
      if (ms > maxMs) maxMs = ms;
      sumSorted += this.sortedChildren[i];
      sumFloor += this.floorDynamicChildren[i];
      sumLights += this.lightCount[i];
    }

    sortedMs.sort((a, b) => a - b);
    const p95Idx = Math.min(n - 1, Math.floor((n - 1) * 0.95));

    return {
      enabled: this.enabled,
      frameCount: this.totalFrames,
      renderMsAvg: Number((sumMs / n).toFixed(3)),
      renderMsP95: Number(sortedMs[p95Idx].toFixed(3)),
      renderMsMax: Number(maxMs.toFixed(3)),
      avgSortedChildren: Math.round(sumSorted / n),
      avgFloorDynamicChildren: Math.round(sumFloor / n),
      avgLightCount: Number((sumLights / n).toFixed(2)),
      uiRefreshCount: this.uiRefreshCount,
      hudRenderCount: this.hudRenderCount,
      hudDomReplaceCount: this.hudDomReplaceCount
    };
  }
}
