import { useEffect } from 'react';
import { registerDebug } from '../testbridge/debugApi';
import { Inspector } from './panels/Inspector';
import { Library } from './panels/Library';
import { MovementTimeline } from './panels/MovementTimeline';
import { PartList } from './panels/PartList';
import { ProfileEditor } from './panels/ProfileEditor';
import { Toolbar } from './panels/Toolbar';
import { createFromTemplate, currentObject, refreshThumbnail, useCurrentObject } from './state/objectActions';
import { useStudioStore } from './state/studioStore';
import { objectThumbnail } from './preview/previews';
import { objectFromTemplate, TEMPLATES } from './templates';
import { useStudioShortcuts } from './useStudioShortcuts';
import { StudioViewport } from './viewport/StudioViewport';

/** Object Studio: full-screen modeller for custom furniture (EditorMode 'objects'). */
export function ObjectStudio() {
  const object = useCurrentObject();
  const { selected, scope } = useStudioStore();
  useStudioShortcuts();
  useEffect(() => {
    // for e2e and snapshots
    registerDebug('studioTemplate', (id) => createFromTemplate(TEMPLATES.find((t) => t.id === id)!));
    registerDebug('templatePicture', (id) => {
      const { object, materials } = objectFromTemplate(TEMPLATES.find((t) => t.id === id)!);
      return objectThumbnail(object, materials);
    });
    registerDebug('studioObject', () => currentObject() ?? null);
    registerDebug('studioSet', (patch) => useStudioStore.setState(patch as object));
    // leaving through the top bar skips Save, so keep the library picture current here
    return () => {
      const o = currentObject();
      if (o) void refreshThumbnail(o.id);
    };
  }, []);

  const outlined = scope === 'profile' ? object?.parts.find((p) => p.id === selected[0]) : undefined;
  return (
    <div data-testid="object-studio" className="absolute inset-0 flex flex-col">
      {!object ? (
        <Library />
      ) : (
        <>
          <Toolbar object={object} />
          <div className="flex min-h-0 flex-1">
            <PartList object={object} />
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="relative min-h-0 flex-1">
                <StudioViewport object={object} />
                {outlined && <ProfileEditor part={outlined} />}
              </div>
              {object.animation && <MovementTimeline object={object} animation={object.animation} />}
            </div>
            <Inspector object={object} />
          </div>
        </>
      )}
    </div>
  );
}
