import type { DepthFusion } from './depthFusion';
import { buildProgram } from './glUtils';
import { multiply, invertRigid, type Mat4 } from './matrix';

/** Draws the captured points over the camera picture while scanning, coloured red (near) to blue (far). */

const NEWEST = 300_000; // enough to show; keeps phones smooth
const CAPACITY = 1_000_000;

const VERTEX = `
attribute vec3 p; uniform mat4 vp; uniform float size; varying vec3 col;
vec3 ramp(float x){
  vec4 a=vec4(1.,x,x*x,x*x*x); vec2 b=a.zw*a.z;
  return vec3(dot(a,vec4(.13572138,4.61539260,-42.66032258,132.13108234))+dot(b,vec2(-152.94239396,59.28637943)),
              dot(a,vec4(.09140261,2.19418839,4.84296658,-14.18503333))+dot(b,vec2(4.27729857,2.82956604)),
              dot(a,vec4(.10667330,12.64194608,-60.58204836,110.36276771))+dot(b,vec2(-89.90310912,27.34824973)));
}
void main(){
  gl_Position=vp*vec4(p,1.);
  float d=gl_Position.w;
  gl_PointSize=clamp(size/max(d,.05),1.5,20.);
  col=ramp(.08+.84*(1.-clamp((d-.3)/4.,0.,1.)));
}`;
const FRAGMENT = `precision mediump float; varying vec3 col;
void main(){ vec2 v=gl_PointCoord-.5; if(dot(v,v)>.25) discard; gl_FragColor=vec4(col,1.); }`;

export class PointsView {
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private uploaded = 0;

  constructor(private readonly gl: WebGLRenderingContext) {
    this.program = buildProgram(gl, VERTEX, FRAGMENT, ['p']);
    this.buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, CAPACITY * 12, gl.DYNAMIC_DRAW);
  }

  draw(fusion: DepthFusion, projection: Mat4, pose: Mat4, viewportHeight: number): void {
    const gl = this.gl;
    const { points, pointCount } = fusion;
    gl.useProgram(this.program);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (this.uploaded < pointCount) {
      gl.bufferSubData(gl.ARRAY_BUFFER, this.uploaded * 12, points.subarray(this.uploaded * 3, pointCount * 3));
      this.uploaded = pointCount;
    }
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'vp'), false, multiply(projection, invertRigid(pose)));
    gl.uniform1f(gl.getUniformLocation(this.program, 'size'), viewportHeight * 0.008);
    const from = Math.max(0, pointCount - NEWEST);
    if (pointCount) gl.drawArrays(gl.POINTS, from, pointCount - from);
  }
}
