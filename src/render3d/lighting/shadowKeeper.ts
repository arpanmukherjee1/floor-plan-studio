import type { Light, LightShadow, Object3D } from 'three';

type Shadowed = Light & { shadow: LightShadow };

/**
 * Lets shadow maps of lights that stand where they stood sit out one redraw. Only for when nothing else in the
 * scene changed: walking from lamp to lamp must not redraw the sun's large map.
 */
export class ShadowKeeper {
  private drawnAt = new WeakMap<Light, string>();
  private kept: LightShadow[] = [];

  keepUnmoved(scene: Object3D): void {
    for (const light of shadowed(scene)) {
      const at = place(light);
      if (this.drawnAt.get(light) === at && light.shadow.map) {
        light.shadow.autoUpdate = false;
        this.kept.push(light.shadow);
      }
      this.drawnAt.set(light, at);
    }
  }

  /** Every light is about to be redrawn where it stands now. */
  redrawAll(scene: Object3D): void {
    this.release();
    for (const light of shadowed(scene)) this.drawnAt.set(light, place(light));
  }

  /** From here on every light is redrawn again when asked. */
  release(): void {
    for (const shadow of this.kept) shadow.autoUpdate = true;
    this.kept = [];
  }
}

const place = (light: Light): string => light.matrixWorld.elements.slice(12, 15).join();

function shadowed(scene: Object3D): Shadowed[] {
  const out: Shadowed[] = [];
  scene.traverseVisible((o) => {
    const light = o as Shadowed;
    if (light.isLight && light.castShadow && light.shadow) out.push(light);
  });
  return out;
}
