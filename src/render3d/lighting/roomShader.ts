/**
 * Teaches every standard/physical material which light belongs to the spot it is shading:
 *  - outdoors: the sky (scene.environment), as three.js does everywhere;
 *  - inside a room: the baked light probes of that room, and reflections of the room instead of the sky.
 * This is what stops the sky from lighting interiors through the walls.
 *
 * It patches three's shader chunks once and feeds them shared uniforms, so materials stay untouched.
 * Materials with their own onBeforeCompile fall back to three's stock lighting.
 */
import { DataTexture, MeshStandardMaterial, ShaderChunk, Vector3, Vector4, type CubeTexture, type IUniform, type Texture } from 'three';

function blank(): DataTexture {
  const t = new DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
}

/** Shared by all materials; set by lightProbes.ts and roomReflections.ts. */
export const roomUniforms = {
  /** r = room id, g = openness to neighbouring rooms (see roomMap.ts). */
  fpRoomMap: { value: blank() as Texture },
  /** minX, minZ, 1/width, 1/depth */
  fpRoomRect: { value: new Vector4(1e6, 1e6, 1, 1) },
  /** Room id of every probe column. */
  fpProbeRooms: { value: blank() as Texture },
  /** World heights between which a spot over a room counts as indoors; above z, only if it doesn't face up (that is a roof). */
  fpIndoorY: { value: new Vector4(0, 0, 1e6, 0) },
  fpReflection: { value: null as CubeTexture | null },
  fpReflectionPos: { value: new Vector3() },
  fpReflectionMin: { value: new Vector3() },
  fpReflectionMax: { value: new Vector3() },
  /** room id the reflection belongs to, last mip level, strength 0..1 */
  fpReflectionInfo: { value: new Vector3() },
  /** Dims the baked light while a film lets the day run past the hour it was baked for. */
  fpIndoorLevel: { value: 1 },
} satisfies Record<string, IUniform>;

const PARS = /* glsl */ `
#if defined( FP_ROOMS ) && NUM_LIGHT_PROBE_GRIDS > 0
uniform highp sampler2D fpRoomMap;
uniform vec4 fpRoomRect;
uniform highp sampler2D fpProbeRooms;
uniform vec4 fpIndoorY;
uniform highp samplerCube fpReflection;
uniform vec3 fpReflectionPos;
uniform vec3 fpReflectionMin;
uniform vec3 fpReflectionMax;
uniform vec3 fpReflectionInfo;
uniform float fpIndoorLevel;

// x: room id (0 = outdoors), y: openness to other rooms
vec2 fpRoomAt( vec3 p, vec3 n ) {
	if ( p.y > fpIndoorY.z && n.y > 0.3 ) return vec2( 0.0 );
	vec2 uv = ( p.xz - fpRoomRect.xy ) * fpRoomRect.zw;
	if ( p.y < fpIndoorY.x || p.y > fpIndoorY.y || any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) return vec2( 0.0 );
	vec2 size = vec2( textureSize( fpRoomMap, 0 ) );
	float id = texelFetch( fpRoomMap, ivec2( min( uv * size, size - 1.0 ) ), 0 ).r;
	return vec2( floor( id * 255.0 + 0.5 ), textureLod( fpRoomMap, uv, 0.0 ).g );
}

float fpColumnWeight( ivec2 c, vec2 room ) {
	float id = floor( texelFetch( fpProbeRooms, c, 0 ).r * 255.0 + 0.5 );
	return id == room.x ? 1.0 : ( id > 0.0 ? room.y : 0.0 );
}

// Where to sample the probe atlas: trilinear, but ignoring probe columns that stand in another room.
vec3 fpProbeUvw( vec3 p, vec3 n, vec2 room ) {
	vec3 res = probesResolution[ 0 ];
	vec3 cell = ( probesMax[ 0 ] - probesMin[ 0 ] ) / res;
	vec3 g = clamp( ( p + n * cell * 0.5 - probesMin[ 0 ] ) / cell - 0.5, vec3( 0.0 ), res - 1.0 );
	vec2 b = min( floor( g.xz ), res.xz - 2.0 );
	vec2 f = g.xz - b;
	ivec2 c = ivec2( b );
	vec4 w = vec4( ( 1.0 - f.x ) * ( 1.0 - f.y ), f.x * ( 1.0 - f.y ), ( 1.0 - f.x ) * f.y, f.x * f.y ) + 1e-3;
	w *= vec4( fpColumnWeight( c, room ), fpColumnWeight( c + ivec2( 1, 0 ), room ), fpColumnWeight( c + ivec2( 0, 1 ), room ), fpColumnWeight( c + ivec2( 1, 1 ), room ) );
	float total = w.x + w.y + w.z + w.w;
	if ( total > 0.0 ) f = vec2( w.y + w.w, w.z + w.w ) / total;
	return ( vec3( b.x + f.x, g.y, b.y + f.y ) + 0.5 ) / res;
}

struct FpProbe { vec3 c[ 9 ]; };

FpProbe fpReadProbe( vec3 uvw ) {
	float nz = probesResolution[ 0 ].z;
	float slices = nz + 2.0;
	float depth = 7.0 * slices;
	float z = uvw.z * nz + 1.0;
	vec4 s[ 7 ];
	for ( int i = 0; i < 7; i ++ ) s[ i ] = textureLod( probesSH[ 0 ], vec3( uvw.xy, ( z + float( i ) * slices ) / depth ), 0.0 );
	FpProbe q;
	q.c[ 0 ] = s[ 0 ].xyz;
	q.c[ 1 ] = vec3( s[ 0 ].w, s[ 1 ].xy );
	q.c[ 2 ] = vec3( s[ 1 ].zw, s[ 2 ].x );
	q.c[ 3 ] = s[ 2 ].yzw;
	q.c[ 4 ] = s[ 3 ].xyz;
	q.c[ 5 ] = vec3( s[ 3 ].w, s[ 4 ].xy );
	q.c[ 6 ] = vec3( s[ 4 ].zw, s[ 5 ].x );
	q.c[ 7 ] = s[ 5 ].yzw;
	q.c[ 8 ] = s[ 6 ].xyz;
	return q;
}

vec3 fpProbeIrradiance( const in FpProbe q, vec3 d ) {
	vec3 r = q.c[ 0 ] * 0.886227;
	r += ( q.c[ 1 ] * d.y + q.c[ 2 ] * d.z + q.c[ 3 ] * d.x ) * 1.023328;
	r += ( q.c[ 4 ] * d.x * d.y + q.c[ 5 ] * d.y * d.z + q.c[ 7 ] * d.x * d.z ) * 0.858086;
	r += q.c[ 6 ] * ( 0.743125 * d.z * d.z - 0.247708 ) + q.c[ 8 ] * 0.429043 * ( d.x * d.x - d.y * d.y );
	// Ringing next to a bright window can undershoot: never drop below a share of the average.
	return max( r, q.c[ 0 ] * 0.12 );
}

// What a surface in a room mirrors: the room's own capture, corrected for where the walls are.
vec3 fpRoomRadiance( const in FpProbe q, vec3 p, vec3 dir, float rough, float roomId ) {
	vec3 soft = fpProbeIrradiance( q, dir ) * RECIPROCAL_PI;
	float mixed = roomId == fpReflectionInfo.x ? fpReflectionInfo.z : 0.0;
	if ( mixed <= 0.0 ) return soft * fpIndoorLevel;
	vec3 inv = 1.0 / dir;
	vec3 t = max( ( fpReflectionMax - p ) * inv, ( fpReflectionMin - p ) * inv );
	vec3 hit = p + dir * max( min( min( t.x, t.y ), t.z ), 0.0 );
	float lod = fpReflectionInfo.y * rough * ( 2.0 - rough );
	return mix( soft, textureLod( fpReflection, hit - fpReflectionPos, lod ).rgb, mixed ) * fpIndoorLevel;
}

vec3 fpReflect( vec3 viewDir, vec3 normal, float rough, mat4 view ) {
	vec3 r = normalize( mix( reflect( - viewDir, normal ), normal, pow4( rough ) ) );
	return transformDirectionByInverseViewMatrix( r, view );
}
#endif
`;

const DIFFUSE = /* glsl */ `
	#if defined( FP_ROOMS ) && NUM_LIGHT_PROBE_GRIDS > 0
		vec3 fpPos = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 fpNormal = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
		// Far enough ahead that the outside of a front door, hung deep in its wall, counts as outdoors.
		vec2 fpRoom = fpRoomAt( fpPos + fpNormal * 0.13, fpNormal );
		FpProbe fpProbe;
		if ( fpRoom.x > 0.0 ) {
			fpProbe = fpReadProbe( fpProbeUvw( fpPos, fpNormal, fpRoom ) );
			irradiance += fpProbeIrradiance( fpProbe, fpNormal ) * fpIndoorLevel;
		}
	#elif NUM_LIGHT_PROBE_GRIDS > 0`;

const IRRADIANCE = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
const RADIANCE = 'radiance += iblRadiance;';
const CLEARCOAT = 'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );';
const indoorsElse = (indoors: string, otherwise: string) => `
	#if defined( FP_ROOMS ) && NUM_LIGHT_PROBE_GRIDS > 0
		if ( fpRoom.x > 0.0 ) { ${indoors} } else
	#endif
	{ ${otherwise} }`;

// A lamp whose light does not reach a spot costs nothing there. Unlit is black, so the picture is the same.
const DIRECT = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

let installed = false;

/** Call once before the first render. */
export function installRoomShader(): void {
  if (installed) return;
  installed = true;
  const swap = (chunk: 'lights_fragment_begin' | 'lights_fragment_maps', find: string, put: string) => {
    if (!ShaderChunk[chunk].includes(find)) throw new Error(`three.js shader changed: "${find}" not found in ${chunk}`);
    ShaderChunk[chunk] = ShaderChunk[chunk].replace(find, () => put);
  };
  ShaderChunk.lightprobes_pars_fragment += PARS;
  swap('lights_fragment_begin', '#if NUM_LIGHT_PROBE_GRIDS > 0', DIFFUSE);
  if (!ShaderChunk.lights_fragment_begin.includes(DIRECT)) throw new Error('three.js shader changed: direct light not found');
  ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replaceAll(DIRECT, `if ( directLight.visible && directLight.color != vec3( 0.0 ) ) { ${DIRECT} }`);
  swap('lights_fragment_maps', IRRADIANCE, indoorsElse('', IRRADIANCE));
  swap(
    'lights_fragment_maps',
    RADIANCE,
    indoorsElse('radiance += fpRoomRadiance( fpProbe, fpPos, fpReflect( geometryViewDir, geometryNormal, material.roughness, viewMatrix ), material.roughness, fpRoom.x );', RADIANCE),
  );
  swap(
    'lights_fragment_maps',
    CLEARCOAT,
    indoorsElse(
      'clearcoatRadiance += fpRoomRadiance( fpProbe, fpPos, fpReflect( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness, viewMatrix ), material.clearcoatRoughness, fpRoom.x );',
      CLEARCOAT,
    ),
  );
  MeshStandardMaterial.prototype.onBeforeCompile = function addRooms(shader) {
    Object.assign(shader.uniforms, roomUniforms);
    shader.fragmentShader = `#define FP_ROOMS\n${shader.fragmentShader}`;
  };
}
