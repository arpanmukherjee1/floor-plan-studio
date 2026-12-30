/**
 * Air between the viewer and far things: they fade into the sky's own horizon colour. Shared by the ground and
 * the foliage, so woods and fields turn pale together. Goes after `opaque_fragment`; AIR_PARS goes after `common`,
 * and the material needs the uniform `siteScale` (site/scale.ts).
 */
export const AIR_PARS = 'uniform float siteScale;';
export const AIR = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  float airWay = length(vViewPosition);
  if (airWay > 20.0) {
    vec3 airRay = inverseTransformDirection(-vViewPosition / airWay, viewMatrix);
    vec3 airSky = textureLod(envMap, envMapRotation * normalize(vec3(airRay.x, 0.04, airRay.z)), roughnessToMip(0.25)).rgb * envMapIntensity;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, airSky, max(1.0 - exp(-pow(airWay / (420.0 * siteScale), 1.6)), smoothstep(190.0, 250.0, airWay / siteScale)));
  }
#endif
`;
