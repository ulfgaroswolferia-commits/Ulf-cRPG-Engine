import { Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';

export function rgbaBufferToTexture(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
    ctx.putImageData(imgData, 0, 0);
  }
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'linear';
  return tex;
}

/**
 * Per-frame display-object pool. The scene is redrawn every ticker frame, so instead of
 * allocating (and leaking) thousands of Sprites / Graphics / Text objects per second we
 * recycle them. Text objects are cached by (style + content) because re-rasterizing text
 * into a canvas and uploading it to the GPU every frame is the most expensive operation.
 */
export class FrameDisplayPool {
  private readonly sprites: Sprite[] = [];
  private spriteCursor = 0;
  private readonly graphicsList: Graphics[] = [];
  private graphicsCursor = 0;
  private readonly texts = new Map<string, { text: Text; lastUsedFrame: number }>();
  private readonly textOccurrences = new Map<string, number>();
  private readonly styles = new Map<string, TextStyle>();
  private frame = 0;

  public beginFrame(): void {
    this.frame++;
    this.spriteCursor = 0;
    this.graphicsCursor = 0;
    this.textOccurrences.clear();
  }

  public sprite(texture: Texture): Sprite {
    let sp = this.sprites[this.spriteCursor];
    if (!sp) {
      sp = new Sprite(texture);
      this.sprites.push(sp);
    } else if (sp.texture !== texture) {
      sp.texture = texture;
    }
    this.spriteCursor++;
    sp.alpha = 1;
    sp.tint = 0xffffff;
    sp.scale.set(1, 1);
    sp.skew.set(0, 0);
    sp.rotation = 0;
    sp.anchor.set(0, 0);
    sp.blendMode = 'normal';
    sp.visible = true;
    return sp;
  }

  public graphics(): Graphics {
    let g = this.graphicsList[this.graphicsCursor];
    if (!g) {
      g = new Graphics();
      this.graphicsList.push(g);
    } else {
      g.clear();
    }
    this.graphicsCursor++;
    g.alpha = 1;
    g.position.set(0, 0);
    g.scale.set(1, 1);
    g.rotation = 0;
    g.zIndex = 0;
    g.visible = true;
    return g;
  }

  public text(
    content: string,
    styleKey: string,
    styleFactory: () => ConstructorParameters<typeof TextStyle>[0]
  ): Text {
    const baseKey = `${styleKey}\u0000${content}`;
    const occurrence = this.textOccurrences.get(baseKey) ?? 0;
    this.textOccurrences.set(baseKey, occurrence + 1);
    const key = `${baseKey}\u0000${occurrence}`;

    let entry = this.texts.get(key);
    if (!entry) {
      let style = this.styles.get(styleKey);
      if (!style) {
        style = new TextStyle(styleFactory());
        this.styles.set(styleKey, style);
      }
      entry = { text: new Text({ text: content, style }), lastUsedFrame: this.frame };
      this.texts.set(key, entry);
    }
    entry.lastUsedFrame = this.frame;
    entry.text.alpha = 1;
    entry.text.scale.set(1, 1);
    entry.text.zIndex = 0;
    return entry.text;
  }

  /** Releases GPU resources of objects that have not been used for a while. */
  public endFrame(): void {
    if (this.frame % 60 !== 0) return;
    for (const [key, entry] of this.texts) {
      if (this.frame - entry.lastUsedFrame > 120) {
        entry.text.destroy({ texture: true, textureSource: true });
        this.texts.delete(key);
      }
    }
    const keepSprites = Math.max(256, this.spriteCursor * 2);
    while (this.sprites.length > keepSprites) {
      this.sprites.pop()?.destroy();
    }
    const keepGraphics = Math.max(64, this.graphicsCursor * 2);
    while (this.graphicsList.length > keepGraphics) {
      this.graphicsList.pop()?.destroy();
    }
  }

  public destroy(): void {
    for (const sp of this.sprites) {
      if (!sp.destroyed) sp.destroy();
    }
    this.sprites.length = 0;
    for (const g of this.graphicsList) {
      if (!g.destroyed) g.destroy();
    }
    this.graphicsList.length = 0;
    for (const entry of this.texts.values()) {
      if (!entry.text.destroyed) {
        entry.text.destroy({ texture: true, textureSource: true });
      }
    }
    this.texts.clear();
    this.textOccurrences.clear();
    this.styles.clear();
  }
}
