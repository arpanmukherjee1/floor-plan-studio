import { CustomToneMapping, type Node, type WebGPURenderer } from 'three/webgpu';
import { agxToneMapping, dot, Fn, mix, vec3 } from 'three/tsl';
import { FILM_LOOK, HIGHLIGHTS } from '../lighting/filmLook';

/** The live view's tone mapping (Highlights and FilmLook in lighting/FrameLoop.tsx) for the photo renderer. */
const filmTone = Fn(([color, exposure]: [Node<'vec3'>, Node<'float'>]) => {
  const l0 = color.r.max(color.g, color.b, 1e-6).mul(exposure);
  const over = l0.sub(HIGHLIGHTS.from).max(0);
  const kept = l0.min(HIGHLIGHTS.from).add(over.div(over.mul(HIGHLIGHTS.strength).add(1)));
  const v = (agxToneMapping(color.mul(kept.div(l0)), exposure) as Node<'vec3'>).max(0).pow(1 / 2.2);
  const l = dot(v, vec3(0.2126, 0.7152, 0.0722));
  const c = mix(vec3(l), v, FILM_LOOK.saturation).clamp(0, 1);
  return mix(c, c.mul(c).mul(c.mul(-2).add(3)), FILM_LOOK.contrast).pow(2.2);
});

export function setFilmTone(renderer: WebGPURenderer): void {
  (renderer.library as unknown as { addToneMapping: (fn: unknown, type: number) => void }).addToneMapping(filmTone, CustomToneMapping);
  renderer.toneMapping = CustomToneMapping;
}
