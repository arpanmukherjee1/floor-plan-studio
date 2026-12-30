import { useMemo } from 'react';
import type { Site } from '../../types/model';
import { useFilmStore } from './filmStore';

const NONE: Site['zones'] = [];

/** The site at the hour and stage a film asks for. The project keeps its own time of day. */
export function useFilmSite(site: Site): Site {
  const timeOfDay = useFilmStore((s) => s.timeOfDay);
  const bare = useFilmStore((s) => s.bare);
  return useMemo(() => (timeOfDay === null && !bare ? site : { ...site, timeOfDay: timeOfDay ?? site.timeOfDay, zones: bare ? NONE : site.zones }), [site, timeOfDay, bare]);
}
