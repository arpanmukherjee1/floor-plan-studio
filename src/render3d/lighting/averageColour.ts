/**
 * The mean of whole textures, as the light that comes off them. The GPU has it already, as the last of a texture's
 * mipmaps; reading pictures on the CPU for it would take seconds for the textures of a house.
 */
import { FloatType, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Texture, WebGLRenderTarget, type WebGLRenderer } from 'three';

type Source = Texture['source'];
export type Mean = readonly [r: number, g: number, b: number];

const ROOM = 256; // textures measured in one go
const known = new WeakMap<Source, Mean | null>();

/** Undefined: not measured yet. Null: cannot be measured. */
export function meanOf(t: Texture): Mean | null | undefined {
  if (!t.image || !t.generateMipmaps || t.isRenderTargetTexture || !(t.image instanceof HTMLImageElement || t.image instanceof HTMLCanvasElement || t.image instanceof ImageBitmap)) return null;
  return known.get(t.source);
}

export const averageMaterial = new ShaderMaterial({
  uniforms: { map: { value: null } },
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: 'uniform sampler2D map; void main() { gl_FragColor = vec4(textureLod(map, vec2(0.5), 20.0).rgb, 1.0); }',
  depthTest: false,
  depthWrite: false,
});

export class Averages {
  private target = new WebGLRenderTarget(ROOM, 1, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  private quad = new Mesh(new PlaneGeometry(2, 2), averageMaterial);
  private scene = new Scene().add(this.quad);
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private queue: Texture[];
  private drawn: Source[] = [];
  private reading = false;

  constructor(private gl: WebGLRenderer, textures: Iterable<Texture>) {
    this.quad.frustumCulled = false;
    const sources = new Map<Source, Texture>();
    for (const t of textures) if (meanOf(t) === undefined) sources.set(t.source, t);
    this.queue = [...sources.values()];
  }

  /** Works until the given time; also puts the textures on the GPU. True when every one is known. */
  work(until: number): boolean {
    if (this.reading) return false;
    if (!this.queue.length && !this.drawn.length) return true;
    const { gl, target } = this;
    const [before, clear] = [gl.getRenderTarget(), gl.autoClear];
    gl.autoClear = false;
    try {
      while (this.queue.length && this.drawn.length < ROOM) {
        if (performance.now() > until) return false;
        const t = this.queue.pop()!;
        averageMaterial.uniforms.map.value = t;
        target.viewport.set(this.drawn.length, 0, 1, 1);
        gl.setRenderTarget(target);
        gl.render(this.scene, this.camera);
        this.drawn.push(t.source);
      }
    } finally {
      gl.autoClear = clear;
      gl.setRenderTarget(before);
    }
    this.reading = true;
    const sources = this.drawn;
    const pixels = new Float32Array(sources.length * 4);
    const done = (ok: boolean) => {
      sources.forEach((s, i) => known.set(s, ok ? [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]] : null));
      this.drawn = [];
      this.reading = false;
    };
    gl.readRenderTargetPixelsAsync(target, 0, 0, sources.length, 1, pixels).then(() => done(true), () => done(false));
    return false;
  }

  dispose(): void {
    this.target.dispose();
    this.quad.geometry.dispose();
  }
}
