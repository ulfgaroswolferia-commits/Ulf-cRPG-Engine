import { describe, expect, it } from 'vitest';
import { FrameProfiler } from '../../src/renderer/frameProfiler';

describe('FrameProfiler', () => {
  it('does not record samples when disabled', () => {
    const profiler = new FrameProfiler(false, 16);
    profiler.recordFrame({ renderMs: 12, sortedChildren: 40, floorDynamicChildren: 5, lightCount: 3 });
    profiler.recordUiRefresh();
    profiler.recordHudRender(true);

    const snap = profiler.getSnapshot();
    expect(snap.enabled).toBe(false);
    expect(snap.frameCount).toBe(0);
    expect(snap.uiRefreshCount).toBe(0);
    expect(snap.hudRenderCount).toBe(0);
  });

  it('computes rolling avg, p95, max and HUD counters when enabled', () => {
    const profiler = new FrameProfiler(true, 10);
    for (let i = 1; i <= 10; i++) {
      profiler.recordFrame({
        renderMs: i * 2,
        sortedChildren: 100 + i,
        floorDynamicChildren: 10,
        lightCount: 4
      });
    }
    profiler.recordUiRefresh();
    profiler.recordUiRefresh();
    profiler.recordHudRender(false);
    profiler.recordHudRender(true);

    const snap = profiler.getSnapshot();
    expect(snap.frameCount).toBe(10);
    expect(snap.renderMsAvg).toBe(11);
    expect(snap.renderMsP95).toBe(18);
    expect(snap.renderMsMax).toBe(20);
    expect(snap.avgSortedChildren).toBe(106);
    expect(snap.avgFloorDynamicChildren).toBe(10);
    expect(snap.avgLightCount).toBe(4);
    expect(snap.uiRefreshCount).toBe(2);
    expect(snap.hudRenderCount).toBe(2);
    expect(snap.hudDomReplaceCount).toBe(1);

    profiler.reset();
    expect(profiler.getSnapshot().frameCount).toBe(0);
    expect(profiler.getSnapshot().hudDomReplaceCount).toBe(0);
  });
});
