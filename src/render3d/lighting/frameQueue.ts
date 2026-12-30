/**
 * Keeps the page from handing the graphics card more pictures than it can draw. Without this they pile up when a
 * frame is heavy, until the driver makes everybody wait for the whole pile at once: a freeze of a second or two.
 */
export class FrameQueue {
  private waiting: WebGLSync[] = [];

  /** @param longest frames that may be under way. Fewer leaves the GPU idle at times, more brings the freezes back. */
  constructor(private gl: WebGL2RenderingContext, private longest = 3) {}

  /** Whether there is room for another frame. */
  get free(): boolean {
    const { gl } = this;
    while (this.waiting.length && (gl.isContextLost() || gl.getSyncParameter(this.waiting[0], gl.SYNC_STATUS) === gl.SIGNALED)) gl.deleteSync(this.waiting.shift()!);
    return this.waiting.length < this.longest;
  }

  /** Call after a frame has been drawn. */
  drawn(): void {
    const { gl } = this;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.waiting.push(sync);
    gl.flush();
  }

  dispose(): void {
    this.waiting.forEach((s) => this.gl.deleteSync(s));
    this.waiting = [];
  }
}
