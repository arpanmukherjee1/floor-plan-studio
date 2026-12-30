import type { DepthFusion } from './depthFusion';
import { buildProgram, clampAndFilter, createRenderTexture, deleteRenderTexture, type RenderTexture } from './glUtils';
import type { Mat4 } from './matrix';
import { encodeSheet, makeShot, MAX_PAGES, PhotoPicker, type PhotoSet, type Shot } from './photoSet';

/** Photos from the phone camera, copied on the GPU while scanning and read back once at the end. */

const LONG_EDGE = 816; // px kept of each photo

/** The camera image as WebXR's camera-access feature exposes it. */
export interface CameraImage {
  width: number;
  height: number;
  texture: WebGLTexture;
}

export class CameraPhotos implements PhotoSet {
  shots: Shot[] = [];
  photo = { w: 0, h: 0 };
  sheet = { w: 0, h: 0 };
  private columns = 0;
  private perPage = 0;
  private pages: RenderTexture[] = [];
  readonly picker = new PhotoPicker();
  private readonly program: WebGLProgram;
  private readonly quad: WebGLBuffer;

  constructor(private readonly gl: WebGLRenderingContext) {
    this.program = buildProgram(
      gl,
      'attribute vec2 p; varying vec2 t; void main(){ t=p*.5+.5; gl_Position=vec4(p,0.,1.); }',
      'precision mediump float; varying vec2 t; uniform sampler2D tex; void main(){ gl_FragColor=vec4(texture2D(tex,t).rgb,1.); }',
      ['p'],
    );
    this.quad = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  }

  get pageCount(): number {
    return this.pages.length;
  }
  get full(): boolean {
    return this.perPage > 0 && this.shots.length >= this.perPage * MAX_PAGES;
  }

  /** Keep the current view when it adds something. `image` is only asked for when the photo is wanted. */
  consider(fusion: DepthFusion, projection: Mat4, pose: Mat4, seconds: number, image: () => CameraImage | null): void {
    if (this.full) return;
    const accept = this.picker.consider(fusion, pose, seconds);
    const camera = accept && image();
    if (!accept || !camera) return;
    if (!this.perPage) this.layOutSheet(camera);
    const slot = this.shots.length % this.perPage;
    const page = Math.floor(this.shots.length / this.perPage);
    if (page >= this.pages.length) this.pages.push(createRenderTexture(this.gl, this.sheet.w, this.sheet.h));
    const x = (slot % this.columns) * this.photo.w;
    const y = Math.floor(slot / this.columns) * this.photo.h;
    this.copy(camera.texture, this.pages[page].framebuffer, x, y, this.photo.w, this.photo.h);
    this.shots.push(makeShot(pose, projection, fusion.depth, { x, y, page }));
    accept();
  }

  private layOutSheet(camera: { width: number; height: number }): void {
    const k = LONG_EDGE / Math.max(camera.width, camera.height);
    const w = Math.round(camera.width * k);
    const h = Math.round(camera.height * k);
    const side = Math.min(4096, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number);
    this.setLayout({ w, h }, { w: Math.floor(side / w) * w, h: Math.floor(side / h) * h });
  }

  setLayout(photo: PhotoSet['photo'], sheet: PhotoSet['sheet']): void {
    this.photo = photo;
    this.sheet = sheet;
    this.columns = sheet.w / photo.w;
    this.perPage = (this.columns * sheet.h) / photo.h;
  }

  readPhoto({ page, x, y }: Shot): Uint8Array {
    return this.readPixels(this.pages[page], this.photo.w, this.photo.h, x, y);
  }

  writePhoto({ page, x, y }: Shot, px: Uint8Array): void {
    const gl = this.gl;
    while (page >= this.pages.length) this.pages.push(createRenderTexture(gl, this.sheet.w, this.sheet.h));
    gl.bindTexture(gl.TEXTURE_2D, this.pages[page].texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, this.photo.w, this.photo.h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private copy(from: WebGLTexture, to: WebGLFramebuffer, x: number, y: number, w: number, h: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.viewport(x, y, w, h);
    gl.useProgram(this.program);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from);
    clampAndFilter(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.enable(gl.DEPTH_TEST);
  }

  private readPixels(target: RenderTexture, w: number, h: number, x = 0, y = 0): Uint8Array {
    const gl = this.gl;
    const px = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return px;
  }

  readThumbs(): Uint8Array[] {
    const w = this.sheet.w >> 2;
    const h = this.sheet.h >> 2;
    const small = createRenderTexture(this.gl, w, h);
    const thumbs = this.pages.map((p) => {
      this.copy(p.texture, small.framebuffer, 0, 0, w, h);
      return this.readPixels(small, w, h);
    });
    deleteRenderTexture(this.gl, small);
    return thumbs;
  }

  encodePage(page: number): Promise<Blob> {
    return encodeSheet(this.readPixels(this.pages[page], this.sheet.w, this.sheet.h), this, page);
  }

  dispose(): void {
    this.pages.forEach((p) => deleteRenderTexture(this.gl, p));
    this.pages = [];
    this.gl.getExtension('WEBGL_lose_context')?.loseContext(); // browsers only keep a few contexts alive
  }
}
