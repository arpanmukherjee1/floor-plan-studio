import { Pass } from 'postprocessing';
import { HalfFloatType, NoBlending, NormalBlending, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three';

const VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';

/** Last pass of the still picture: shows the average of all frames since `restart`. */
export class AccumulatePass extends Pass {
  private sum = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private frames = 0;
  private add = new ShaderMaterial({
    uniforms: { picture: { value: null }, share: { value: 1 } },
    vertexShader: VERTEX,
    fragmentShader: 'uniform sampler2D picture; uniform float share; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(picture, vUv).rgb, share); }',
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  });
  private show = new ShaderMaterial({
    uniforms: { picture: { value: this.sum.texture } },
    vertexShader: VERTEX,
    fragmentShader: 'uniform sampler2D picture; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(picture, vUv).rgb, 1.0);\n#include <colorspace_fragment>\n}',
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    toneMapped: false,
  });

  constructor() {
    super('AccumulatePass');
    this.needsSwap = false;
  }

  restart(): void {
    this.frames = 0;
  }

  override render(renderer: WebGLRenderer, input: WebGLRenderTarget | null, output: WebGLRenderTarget | null): void {
    this.add.uniforms.picture.value = input!.texture;
    this.add.uniforms.share.value = 1 / ++this.frames;
    this.add.blending = this.frames === 1 ? NoBlending : NormalBlending;
    this.fullscreenMaterial = this.add;
    renderer.setRenderTarget(this.sum);
    renderer.render(this.scene, this.camera);
    this.fullscreenMaterial = this.show;
    renderer.setRenderTarget(this.renderToScreen ? null : output);
    renderer.render(this.scene, this.camera);
  }

  override setSize(width: number, height: number): void {
    this.sum.setSize(width, height);
  }

  override dispose(): void {
    this.sum.dispose();
    this.add.dispose();
    this.show.dispose();
    super.dispose();
  }
}

/** Where in the pixel the n-th frame looks, -0.5..0.5: spread evenly however many follow (Halton sequence). */
export function pixelShift(n: number): [x: number, y: number] {
  const halton = (base: number) => {
    let [i, f, r] = [n + 1, 1, 0];
    for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
    return r - 0.5;
  };
  return [halton(2), halton(3)];
}
