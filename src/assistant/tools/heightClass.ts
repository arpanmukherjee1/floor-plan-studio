/** Flat or raised things never stand in the way: rugs lie under furniture, a pergola or parasol stands over it. */
export const itemHeightClass = (ref: string): 'solid' | 'clear' => (/^rug|rug\b|pergola|parasol|stairs|railing/i.test(ref) ? 'clear' : 'solid');
