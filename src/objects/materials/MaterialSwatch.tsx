import { useEffect, useState } from 'react';
import type { MaterialDef } from '../../types/model';
import { materialPreview } from '../preview/previews';

/** Rendered ball in the real material. Falls back to the flat colour until the picture is ready. */
export function MaterialSwatch({ def, className = 'h-10 w-10' }: { def: MaterialDef; className?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    // sliders change the material many times a second; wait for a pause
    const t = setTimeout(() => void materialPreview(def).then((url) => live && setSrc(url), () => undefined), src ? 200 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- src only picks the delay
  }, [def]);
  return src
    ? <img src={src} alt="" draggable={false} className={`${className} object-contain`} />
    : <span className={`${className} block rounded-full`} style={{ background: def.flatColor }} />;
}
