// Extensions globales des shaders de three (avant toute compilation), sans toucher aux materiaux des autres modules :
//  - la 1re DirectionalLight porte deux cascades d'ombre (la 2e lumiere ne sert qu'a fournir la carte lointaine) ;
//  - la lumiere diffuse d'ambiance vient d'harmoniques spheriques continues (la LightProbe n'existe plus en r188), l'environnement PMREM ne sert qu'aux reflets ;
//  - le brouillard prend la couleur de l'horizon dans la direction regardee, avec une brume basse le matin ;
//  - les lampadaires eclairent par une grille en texture : cout borne par pixel, tous actifs, pas de recompilation.
import * as THREE from 'three';
import { LITE } from '../core/lite.js';
// Plan de skyG : 0 brouillard | 1 brume basse | 2-4 lampadaires | 5 mouille, temps, GI, reflets ecran | 6 vers le soleil, force des ombres de nuages
// 7 origine et pas de la grille GI proche | 8-31 horizon | 32-40 harmoniques du ciel | 41 rebond du sol | 42-53 cascades (3 lignes chacune) | 54-57 leurs reglages
// 58-61 projection precedente | 62 taille de l'image precedente, tan demi-champ | 63 biais de mip, image, couverture de brouillard, bruit
export const NG = 64, HORIZON = 8, NAZ = 24, SH = 32, CASC = 42, CASP = 54, PREV = 58;
/** grille d'eclairage indirect : GN cases de cote, GL couches ; atlas 4 GN x 2 GL GN (qualite basse : seule la tuile d'ombre des nuages sert ; 2 niveaux : fin autour du promeneur, large sur le bourg) */
export const GN = LITE ? 128 : 256, GL = 6, GI_STEP1 = 8, CLOUD_TILE = 6144;
/** uniformes globaux partages PAR REFERENCE entre tous les materiaux integres */
export const skyG = new Float32Array(NG * 4);
// Texture 1x1 en attendant streetlights.js ; isTexture masque pour que three partage la reference au lieu de cloner
export const lampTex = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType); lampTex.isTexture = false; lampTex.needsUpdate = true;
const placeholder = v => { const t = new THREE.DataTexture(new Float32Array(v), 1, 1, THREE.RGBAFormat, THREE.FloatType); t.isTexture = false; t.needsUpdate = true; return t; };
/** textures partagees remplacees a la creation par celles de sky-gi.js et sky-post.js (l'objet doit exister avant toute compilation) */
export const shared = { gi: placeholder([.5, 0, .25, 0]), prev: placeholder([0, 0, 0, 1e4]) };
export const LAMP_W = 256, LAMP_CELL = 10, LAMP_GRID = 200, LAMP_VIS = 64;

const decl = hd => /* glsl */`
#ifndef SKY_G
#define SKY_G
uniform highp vec4 skyG[ ${NG} ];
uniform highp sampler2D skyLamps;
#define SKY_BIAS skyG[ 63 ].x
vec3 skyHorizon( vec3 d ) {
  float a = atan( d.z, d.x ) * ${(NAZ / (2 * Math.PI)).toFixed(7)} + ${NAZ}.0; float f = fract( a ); int i = int( a ) % ${NAZ}; f = f * f * ( 3. - 2. * f );
  return mix( skyG[ ${HORIZON} + i ].rgb, skyG[ ${HORIZON} + ( i + 1 ) % ${NAZ} ].rgb, f );
}
// irradiance d'ambiance (harmoniques spheriques d'ordre 2, repere monde)
vec3 skyAmbient( vec3 n ) {
  vec3 r = skyG[ 32 ].rgb * .886227 + ( skyG[ 33 ].rgb * n.y + skyG[ 34 ].rgb * n.z + skyG[ 35 ].rgb * n.x ) * 1.023328;
  r += ( skyG[ 36 ].rgb * n.x * n.y + skyG[ 37 ].rgb * n.y * n.z + skyG[ 39 ].rgb * n.x * n.z ) * .858086 + skyG[ 38 ].rgb * ( .743125 * n.z * n.z - .247708 ) + skyG[ 40 ].rgb * .429043 * ( n.x * n.x - n.y * n.y );
  return max( r, vec3( 0. ) );
}
${hd ? hdDecl : ''}
#endif
`;
const hdDecl = /* glsl */`
uniform highp sampler2D skyGI, skyPrev;
float skyVis = 1.;   // part de ciel visible au point courant (reflets rugueux)
float skyIgn( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( .06711056, .00583715 ) ) ) ); }
vec4 skyTile( vec2 g, float layer, float slab ) { return textureLod( skyGI, vec2( slab * ${GN}. + g.x, layer * ${GN}. + g.y ) / vec2( ${GN * 4}., ${GN * GL * 2}. ), 0. ); }
/** ombre des nuages (1 = plein soleil) */
float skyCloud( vec3 p ) {
  vec2 g = clamp( p.xz / ${CLOUD_TILE}. + .5, 0., 1. ) * ${GN - 2}. + 1.;
  return mix( 1., skyTile( g, 0., 3. ).r, skyG[ 6 ].w );
}
/** eclairement indirect : ciel visible (oriente) + lumiere rebondie sur les facades et le sol */
vec3 skyIndirect( vec3 p, vec3 n, float noise ) {
  vec3 open = 3.1415927 * skyG[ 41 ].rgb * ( .5 - .5 * n.y );
  if ( skyG[ 5 ].z <= 0. ) return skyAmbient( n ) + open;
  float cell = skyG[ 7 ].z, lv = 0.; vec3 q = p + n * cell * .55; vec2 g = ( q.xz - skyG[ 7 ].xy ) / cell; vec2 e = abs( g / ${GN / 2}. - 1. );
  if ( max( e.x, e.y ) > .97 - .16 * noise ) { lv = ${GL}.; cell = ${GI_STEP1}.; q = p + n * 2.4; g = q.xz / cell + ${GN / 2}.; e = abs( g / ${GN / 2}. - 1. ); if ( max( e.x, e.y ) > .99 - .08 * noise ) return skyAmbient( n ) + open; }
  g = clamp( g, .5, ${GN}. - .5 );
  float h = max( q.y - skyTile( g, lv, 2. ).w, .5 ), u = min( ( sqrt( 1.44 + 2.32 * ( h - .5 ) ) - 1.2 ) / 1.16, ${GL - 1}. ), l0 = min( floor( u ), ${GL - 2}. ), f = u - l0; l0 += lv;
  vec4 v = mix( skyTile( g, l0, 0. ), skyTile( g, l0 + 1., 0. ), f ); vec3 b = mix( skyTile( g, l0, 1. ), skyTile( g, l0 + 1., 1. ), f ).rgb, c = mix( skyTile( g, l0, 2. ), skyTile( g, l0 + 1., 2. ), f ).xyz;
  float up = smoothstep( 21., 34., h ); v = mix( v, vec4( .5, 0., .25, 0. ), up ); b = mix( b, skyG[ 41 ].rgb * .5, up ); c = mix( c, vec3( 0., -.5, 0. ), up );
  float vis = clamp( ( v.x + 2. * dot( v.yzw, n ) + .02 ) / ( .5 + .5 * n.y + .02 ), .05, 1.12 ); skyVis = clamp( v.x * 2., 0., 1. );
  return skyAmbient( normalize( n + v.yzw * 1.6 ) ) * vis + 3.9 * b * max( 1. + 2. * dot( c, n ), .12 );
}
`;
const sub = (chunk, a, b) => { const s = THREE.ShaderChunk[chunk]; if (a.test ? !a.test(s) : !s.includes(a)) { console.error('[sky] motif introuvable dans', chunk, String(a).slice(0, 60)); return; } THREE.ShaderChunk[chunk] = s.replace(a, () => b); };

let done = false;
export function patchChunks(quality, post) {
  if (done) return; done = true; const hd = quality !== 'low';
  THREE.ShaderChunk.common += decl(hd);
  for (const n of ['standard', 'physical', 'lambert', 'phong', 'toon', 'basic', 'points', 'sprite', 'dashed', 'matcap', 'normal']) if (THREE.ShaderLib[n]) { THREE.ShaderLib[n].uniforms.skyG = { value: skyG }; THREE.ShaderLib[n].uniforms.skyLamps = { value: lampTex }; if (hd) { THREE.ShaderLib[n].uniforms.skyGI = { value: shared.gi }; THREE.ShaderLib[n].uniforms.skyPrev = { value: shared.prev }; } }
  // --- brouillard
  sub('fog_pars_vertex', 'varying float vFogDepth;', 'varying float vFogDepth;\nvarying vec3 vFogOff;');
  sub('fog_vertex', 'vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvFogOff = mvPosition.xyz * mat3( viewMatrix );');
  sub('fog_pars_fragment', 'varying float vFogDepth;', 'varying float vFogDepth;\nvarying vec3 vFogOff;\n');
  sub('fog_fragment', 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', /* glsl */`
  if ( skyG[ 0 ].x > 0. ) {
    float fd = length( vFogOff ), dy = vFogOff.y / max( fd, .01 );
    // brume basse : integrale exponentielle analytique le long du rayon
    float k = dy * fd / skyG[ 1 ].z, k1 = abs( k ) < .001 ? 1. : ( 1. - exp( - clamp( k, -30., 30. ) ) ) / k;
    float mist = skyG[ 1 ].x * fd * exp( - max( ( cameraPosition.y - skyG[ 1 ].y ) / skyG[ 1 ].z, -2. ) ) * clamp( k1, 0., 40. );
    ${hd ? 'vec2 mq = ( cameraPosition.xz + vFogOff.xz * .8 ) * .011 + skyG[ 5 ].y * vec2( .006, .0025 ); mist *= 1. + .42 * sin( mq.x + 1.6 * sin( mq.y * .73 ) ) * sin( mq.y * 1.21 + 1.1 * sin( mq.x * .57 ) );' : ''}
    float haze = pow( fd / skyG[ 0 ].y, skyG[ 0 ].z ) + smoothstep( 2300., 3300., fd ) * 2.;
    fogFactor = 1. - exp( - haze - mist );
    vec3 fc = skyHorizon( vFogOff );${hd ? ' fc = mix( fc, skyAmbient( vec3( 0., 1., 0. ) ) * .3, .7 * mist / ( mist + haze + 1e-4 ) );   // la brume basse prend surtout la lumiere du ciel entier' : ''}
    #ifdef SKY_ADDITIVE
      gl_FragColor.rgb *= 1. - fogFactor;
    #else
      gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, fogFactor );${hd && post ? '\n      gl_FragColor.a *= 1. - fogFactor;' : ''}
    #endif
  } else gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );`);
  if (hd) sub('shadowmap_pars_fragment', /#if NUM_SUN_LIGHT_SHADOWS > 0\s+float getSunShadow\(/, SHADOW(quality) + '\n  #if NUM_SUN_LIGHT_SHADOWS > 0\n\n\t\tfloat getSunShadow(');
  // --- ombres : filtre 3x3 bilineaire regulier (sans bruit), fondu entre cascades
  else sub('shadowmap_pars_fragment', /#if NUM_SUN_LIGHT_SHADOWS > 0\s+float getSunShadow\(/, /* glsl */`
  #if defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
  float skyPcf( sampler2DShadow m, vec2 size, float bias, float radius, vec3 c ) {
    // noyau tente 5x5 de Castano en 9 lectures materielles
    c.z += bias; vec2 uv = c.xy * size, b = floor( uv + .5 ), st = uv + .5 - b, t = 1. / size; b -= .5;
    vec2 w0 = 4. - 3. * st, w2 = 1. + 3. * st, u0 = ( 3. - 2. * st ) / w0 - 2., u1 = ( 3. + st ) / 7., u2 = st / w2 + 2.;
    #define SKS( x, y ) texture( m, vec3( ( b + vec2( x, y ) * radius ) * t, c.z ) )
    return ( w0.x * w0.y * SKS( u0.x, u0.y ) + 7. * w0.y * SKS( u1.x, u0.y ) + w2.x * w0.y * SKS( u2.x, u0.y )
      + 7. * w0.x * SKS( u0.x, u1.y ) + 49. * SKS( u1.x, u1.y ) + 7. * w2.x * SKS( u2.x, u1.y )
      + w0.x * w2.y * SKS( u0.x, u2.y ) + 7. * w2.y * SKS( u1.x, u2.y ) + w2.x * w2.y * SKS( u2.x, u2.y ) ) / 144.;
  }
  float skyEdge( vec3 c ) { vec2 e = abs( c.xy * 2. - 1. ); return c.z > 1. ? 1. : smoothstep( .86, .98, max( e.x, e.y ) ); }
  float skySunShadow() {
    float s = 1.;
    vec3 n = vDirectionalShadowCoord[ 0 ].xyz; float f = skyEdge( n );
    #if NUM_DIR_LIGHT_SHADOWS > 1
      if ( f > 0. ) { vec3 q = vDirectionalShadowCoord[ 1 ].xyz; float g = skyEdge( q );
        if ( g < 1. ) s = mix( skyPcf( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias, 1., q ), 1., g ); }
    #endif
    if ( f < 1. ) s = mix( skyPcf( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, n ), s, f );
    return s;
  }
  #endif
  #if NUM_SUN_LIGHT_SHADOWS > 0

		float getSunShadow(`);
  const dir = THREE.ShaderChunk.lights_fragment_begin, i0 = dir.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), i1 = dir.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (i0 < 0 || i1 < i0) console.error('[sky] lights_fragment_begin a change'); else THREE.ShaderChunk.lights_fragment_begin = dir.slice(0, i0) + /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  #if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 0
  if ( skyG[ 0 ].x > 0. ) {
    DirectionalLight dl = directionalLights[ 0 ]; getDirectionalLightInfo( dl, directLight );
    if ( receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) directLight.color *= ${hd ? 'skySunShadow( cameraPosition + geometryPosition * mat3( viewMatrix ), normalize( nonPerturbedNormal * mat3( viewMatrix ) ) )' : 'skySunShadow()'};
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  } else
  #endif
  {
  DirectionalLight directionalLight;
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    directionalLight = directionalLights[ i ]; getDirectionalLightInfo( directionalLight, directLight );
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
  #pragma unroll_loop_end
  }
#endif
#if defined( RE_Direct )
  if ( skyG[ 2 ].x > 0. ) {
    vec3 lwp = cameraPosition + geometryPosition * mat3( viewMatrix );
    ivec2 lc = ivec2( floor( lwp.xz / ${LAMP_CELL}. ) ) + ${LAMP_GRID / 2};
    if ( lc.x >= 0 && lc.y >= 0 && lc.x < ${LAMP_GRID} && lc.y < ${LAMP_GRID} ) {
      int ci = ( lc.y * ${LAMP_GRID} + lc.x ) * 2;
      for ( int q = 0; q < ${quality === 'low' ? 1 : 2}; q ++ ) {
        vec4 ids = texelFetch( skyLamps, ivec2( ( ci + q ) % ${LAMP_W}, ( ci + q ) / ${LAMP_W} ), 0 );
        if ( ids.x < 0. ) break;
        for ( int j = 0; j < 4; j ++ ) {
          if ( ids[ j ] < 0. ) break;
          int b = int( ids[ j ] ); ivec2 lb = ivec2( b % ${LAMP_W}, b / ${LAMP_W} );
          vec4 l0 = texelFetch( skyLamps, lb, 0 ), l1 = texelFetch( skyLamps, lb + ivec2( 1, 0 ), 0 );
          vec3 L = l0.xyz - lwp; float d2 = dot( L, L ), R = l1.x;
          if ( d2 >= R * R ) continue;
          float on = smoothstep( 0., .22, skyG[ 2 ].y - l0.w ); if ( on <= 0. ) continue;
          float d = sqrt( d2 ), w = 1. - d2 * d2 / ( R * R * R * R ), hd = length( L.xz ), I = l1.y * on * w * w; L /= d;
          if ( l1.w > 0. ) { // projecteur de facade : eclaire vers le haut, dans la direction l1.zw encodee
            float az = l1.z; I *= smoothstep( .05, .6, dot( - L.xz, vec2( cos( az ), sin( az ) ) ) / max( length( L.xz ), .05 ) ) / ( d2 + 90. ) * smoothstep( .3, -.12, L.y );
            directLight.color = skyG[ 4 ].rgb * I;
          } else {
            I *= smoothstep( -.22, .3, L.y ) / ( d2 + 1.5 );
            ${quality === 'low' ? '' : `float va = ( atan( - L.z, - L.x ) / 6.2831853 + 1. ) * ${LAMP_VIS}.; int v0 = int( va ) % ${LAMP_VIS}, v1 = ( v0 + 1 ) % ${LAMP_VIS};
            float wd = mix( texelFetch( skyLamps, lb + ivec2( 2 + v0 / 4, 0 ), 0 )[ v0 % 4 ], texelFetch( skyLamps, lb + ivec2( 2 + v1 / 4, 0 ), 0 )[ v1 % 4 ], fract( va ) );
            I *= 1. - smoothstep( wd + .5, wd + 1.6, hd );`}
            directLight.color = skyG[ 3 ].rgb * I; if ( l1.z > .5 ) directLight.color *= vec3( floor( l1.z / 65536. ), mod( floor( l1.z / 256. ), 256. ), mod( l1.z, 256. ) ) / 255.;   // neons de 2077 : teinte codee
          }
          directLight.direction = normalize( ( viewMatrix * vec4( L, 0. ) ).xyz ); directLight.visible = true;
          if ( I > .0005 ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        }
      }
    }
  }
#endif
` + dir.slice(i1);
  sub('lights_fragment_begin', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );', 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor ); if ( skyG[ 0 ].x > 0. ) irradiance += ' + (hd ? 'skyIndirect( cameraPosition + geometryPosition * mat3( viewMatrix ), normalize( geometryNormal * mat3( viewMatrix ) ), skyIgn( gl_FragCoord.xy + skyG[ 63 ].y * 5.588238 ) )' : 'skyAmbient( geometryNormal * mat3( viewMatrix ) )') + ';');
  if (hd) patchHD(post);
  // --- pas d'irradiance diffuse depuis le PMREM (elle vient de la sonde, sans palier)
  sub('envmap_physical_pars_fragment', 'return PI * envMapColor.rgb * envMapIntensity;', 'return skyG[ 0 ].x > 0. ? vec3( 0. ) : PI * envMapColor.rgb * envMapIntensity;');
}

// --- Ombres du soleil : 4 cascades dans 2 atlas, penombre selon la distance au bloqueur, disque de Vogel tourne a chaque image (lisse par l'antialiasing temporel)
const SHADOW = q => /* glsl */`
  #if defined( SHADOWMAP_TYPE_PCF ) && NUM_DIR_LIGHT_SHADOWS > 1
  vec3 skyCasc( int i, vec3 p ) { int b = ${CASC} + i * 3; return vec3( dot( skyG[ b ].xyz, p ) + skyG[ b ].w, dot( skyG[ b + 1 ].xyz, p ) + skyG[ b + 1 ].w, dot( skyG[ b + 2 ].xyz, p ) + skyG[ b + 2 ].w ); }
  float skyTap( int i, vec2 uv, float z ) {
    uv = clamp( uv, .001, .999 ); vec3 c = vec3( uv.x * .5 + ( ( i & 1 ) == 1 ? .5 : 0. ), uv.y, z );
    return i < 2 ? textureLod( directionalShadowMap[ 0 ], c, 0. ) : textureLod( directionalShadowMap[ 1 ], c, 0. );
  }
  float skySunShadow( vec3 p, vec3 gn ) {
    float cl = skyCloud( p ); if ( cl < .01 ) return 0.;
    float ign = skyIgn( gl_FragCoord.xy + skyG[ 63 ].y * 5.588238 ), ig2 = fract( ign * 7.31 + .37 ); int i = 0; vec3 c;
    for ( ; i < 4; i ++ ) { c = skyCasc( i, p ); vec2 e = abs( c.xy * 2. - 1. ); if ( max( e.x, e.y ) < .97 - .14 * ig2 && c.z < 1. ) break; }
    if ( i > 3 ) return cl;
    vec4 cp = skyG[ ${CASP} + i ]; float tw = cp.x * cp.y, nl = clamp( dot( gn, skyG[ 6 ].xyz ), .08, 1. ), sn = sqrt( 1. - nl * nl ), tn = min( sn / nl, 3. );
    c = skyCasc( i, p + gn * tw * ( .6 + 1.3 * sn ) ); c.z -= ( .004 + tw * .5 ) / cp.z;
    int N = ${q === 'ultra' ? 14 : 8}; float w = tw * 1.25, a = ign * 6.2831853;
    if ( i < 3 ) {
      float rs = max( .14, tw * 2.2 ), o0 = 0., o1 = 0., o2 = 0., o3 = 0., z = c.z - rs * tn * .8 / cp.z;
      for ( int k = 0; k < 4; k ++ ) { float r = sqrt( ( float( k ) + .5 ) / 4. ) * rs / cp.y, t = float( k ) * 2.3999632 + a; o0 += 1. - skyTap( i, c.xy + r * vec2( cos( t ), sin( t ) ), z - .05 / cp.z ); }
      if ( o0 > .01 ) {
        for ( int k = 0; k < 2; k ++ ) { float r = sqrt( ( float( k ) + .5 ) / 2. ) * rs / cp.y, t = float( k ) * 3.1415927 + a; vec2 q = c.xy + r * vec2( cos( t ), sin( t ) );
          o1 += 2. - 2. * skyTap( i, q, z - .9 / cp.z ); o2 += 2. - 2. * skyTap( i, q, z - 3.2 / cp.z ); o3 += 2. - 2. * skyTap( i, q, z - 9.5 / cp.z ); }
        o1 = min( o1, o0 ); o2 = min( o2, o1 ); o3 = min( o3, o2 );
        w = clamp( ( ( o0 - o1 ) * .3 + ( o1 - o2 ) * 1.8 + ( o2 - o3 ) * 5.5 + o3 * 15. ) / o0 * .0135, w, .34 );
      }
      if ( o0 < .01 || o0 > 3.99 ) N = ${q === 'ultra' ? 9 : 6};   // plein soleil ou pleine ombre : moins de lectures
    }
    float s = 0.; c.z -= min( w * tn * .7, .25 ) / cp.z;
    for ( int k = 0; k < N; k ++ ) { float r = sqrt( ( float( k ) + ig2 ) / float( N ) ) * w / cp.y, t = float( k ) * 2.3999632 + a; s += skyTap( i, c.xy + r * vec2( cos( t ), sin( t ) ), c.z ); }
    return s / float( N ) * cl;
  }
  #endif`;

function patchHD(post) {
  // reflets a l'ecran : l'image precedente est parcourue dans la direction reflechie, sinon carte d'environnement locale
  THREE.ShaderChunk.envmap_physical_pars_fragment = /* glsl */`
#if defined( USE_ENVMAP ) && ! defined( SKY_NO_SSR )
vec4 skySSR( vec3 vp, vec3 vd, float rough ) {
  float fade = skyG[ 5 ].w * ( 1. - smoothstep( .28, .46, rough ) ), z0 = length( vp ); if ( fade <= 0. || z0 > 160. ) return vec4( 0. );
  mat3 R = mat3( viewMatrix ); vec3 o = cameraPosition + vp * R, d = vd * R; mat4 P = mat4( skyG[ ${PREV} ], skyG[ ${PREV + 1} ], skyG[ ${PREV + 2} ], skyG[ ${PREV + 3} ] );
  vec4 a = P * vec4( o, 1. ), b = P * vec4( d, 0. ); vec2 sz = skyG[ 62 ].xy; float t = .06 + z0 * .006, pt = 0., jit = skyIgn( gl_FragCoord.xy + skyG[ 63 ].y * 5.588238 ), k = 1.34; t *= 1. + jit * .34;
  for ( int i = 0; i < 20; i ++ ) {
    vec4 c = a + b * t; if ( c.w < .1 ) break; vec2 uv = c.xy / c.w * .5 + .5; if ( uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1. ) break;
    float s = texelFetch( skyPrev, ivec2( uv * sz ), 0 ).a, df = c.w - s;
    if ( df > .015 + c.w * .002 ) {
      if ( df > ( t - pt ) * 1.6 + .35 + c.w * .03 ) { pt = t; t *= k; continue; }   // passe derriere un objet mince
      float lo = pt, hi = t; for ( int j = 0; j < 4; j ++ ) { float m = .5 * ( lo + hi ); c = a + b * m; uv = c.xy / c.w * .5 + .5; if ( c.w > texelFetch( skyPrev, ivec2( uv * sz ), 0 ).a ) hi = m; else lo = m; }
      vec2 e = smoothstep( vec2( 0. ), vec2( .08 ), uv ) * smoothstep( vec2( 0. ), vec2( .08 ), 1. - uv );
      return vec4( min( textureLod( skyPrev, uv, 0. ).rgb, vec3( 12. ) ), fade * e.x * e.y );
    }
    pt = t; t *= k; if ( t > 220. ) break;
  }
  return vec4( 0. );
}
#endif
` + THREE.ShaderChunk.envmap_physical_pars_fragment;
  sub('envmap_physical_pars_fragment', /vec4 envMapColor = textureLod\( envMap, envMapRotation \* reflectVec, roughnessToMip\( roughness \) \);\s*return envMapColor\.rgb \* envMapIntensity;/, `vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );
      vec3 skyR = envMapColor.rgb * envMapIntensity * mix( 1., min( skyVis * 1.25 + .04, 1. ), smoothstep( .3, .75, roughness ) );
      #ifndef SKY_NO_SSR
        if ( roughness < .46 ) { vec4 r = skySSR( - vViewPosition, reflect( - viewDir, normal ), roughness ); skyR = mix( skyR, r.rgb, r.a ); }
      #endif
      return skyR;`);
  // pluie recente : sol et dessus assombris et lisses, flaques dans les creux plats
  THREE.ShaderChunk.lights_physical_fragment = /* glsl */`
float skyWet = skyG[ 5 ].x; if ( skyWet > 0. ) {
  vec3 wn = nonPerturbedNormal * mat3( viewMatrix ), wq = cameraPosition - vViewPosition * mat3( viewMatrix ); float up = smoothstep( .35, .9, wn.y );
  vec2 s = wq.xz * .37; float pud = sin( s.x + 1.7 * sin( s.y * .7 ) ) * sin( s.y * 1.13 + 1.3 * sin( s.x * .61 ) ) + .45 * sin( s.x * 3.1 + s.y * 1.3 ) * sin( s.y * 2.7 - s.x );
  float skyRuis = smoothstep( .86, .98, skyWet );   // sous la pluie : pellicule d'eau partout, flaques plus larges
  pud = smoothstep( .52 - .30 * skyRuis, .66 - .26 * skyRuis, pud ) * smoothstep( .985, .9985, wn.y ) * smoothstep( .45, 1., skyWet ); float k = skyWet * ( .25 + .75 * up ) * smoothstep( .3, .75, roughnessFactor );
  diffuseColor.rgb *= 1. - .42 * k; roughnessFactor = mix( roughnessFactor, mix( mix( .42, .23, skyRuis ), .05, pud ), k * mix( .8, 1., pud ) ); normal = normalize( mix( normal, nonPerturbedNormal, pud * .96 ) );
}
` + THREE.ShaderChunk.lights_physical_fragment;
  // alpha = part de lumiere indirecte du pixel : l'occlusion ecran n'agit que sur elle, les ombres de contact que sur le reste
  if (post) sub('opaque_fragment', 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );', /* glsl */`
#if defined( OPAQUE ) || defined( ALPHA_TO_COVERAGE )
  #ifdef STANDARD
    diffuseColor.a = clamp( dot( reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular, vec3( .3, .6, .1 ) ) / max( dot( outgoingLight, vec3( .3, .6, .1 ) ), 1e-4 ), 0., 1. );
  #else
    diffuseColor.a = .5;
  #endif
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`);
}

/** textures plus nettes sous suréchantillonnage temporel : biais de mip ajoute a tout texture( s, uv ) des materiaux de la scene */
export function hookBias(gl) {
  const src = gl.shaderSource.bind(gl);
  gl.shaderSource = (sh, s) => { if (gl.getShaderParameter(sh, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER && s.includes('#define SKY_G')) s = biased(s); return src(sh, s); };
}
const NOBIAS = /hadowMap|skyLamps|skyGI|skyPrev|envMap|dfgLUT|ltc_/;
export function biased(s) {
  let out = '', i = 0; const re = /\b(texture2D|texture|textureGrad)\s*\(/g; let m;
  while ((m = re.exec(s))) {
    if (/#define\s+$/.test(s.slice(Math.max(0, m.index - 12), m.index))) continue;
    let d = 1, j = re.lastIndex; const cut = [j]; for (; d && j < s.length; j++) { const c = s[j]; if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; else if (c === ',' && d === 1) cut.push(j + 1); }
    const first = s.slice(cut[0], (cut[1] || j) - 1); if (NOBIAS.test(first)) continue;
    if (m[1] === 'textureGrad') { if (cut.length !== 4) continue; const inner = s.slice(cut[0], cut[2] - 1); out += s.slice(i, m.index) + `textureGrad(${biased(inner)},(${s.slice(cut[2], cut[3] - 1)})*exp2(SKY_BIAS),(${s.slice(cut[3], j - 1)})*exp2(SKY_BIAS))`; i = re.lastIndex = j; }
    else if (cut.length === 2) { out += s.slice(i, m.index) + `${m[1]}(${first},${biased(s.slice(cut[1], j - 1))},SKY_BIAS)`; i = re.lastIndex = j; }
  }
  return out + s.slice(i);
}
