import { useLightingStore } from './lightingStore';
import { Slider } from './panelParts';

/** Brighter or darker than the automatic exposure, in photographic stops. */
export function ExposureSlider() {
  const { exposure, setExposure } = useLightingStore();
  return (
    <Slider
      label="Brightness"
      testid="exposure"
      value={exposure}
      shown={exposure ? `${exposure > 0 ? '+' : ''}${exposure.toFixed(1)}` : 'Auto'}
      min={-2}
      max={2}
      step={0.1}
      onChange={setExposure}
    />
  );
}
