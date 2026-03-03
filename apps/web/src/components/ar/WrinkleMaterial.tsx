import { useRef, useMemo } from "react";
import * as THREE from "three";

/**
 * Custom ShaderMaterial that blends between 3 normal maps based on joint flexion.
 *
 * Uniforms:
 *   - normalMapFlat: relaxed state normal map
 *   - normalMapMid: moderate flex normal map
 *   - normalMapDeep: heavy flex normal map
 *   - blendAB: flat → mid blend (0-1)
 *   - blendBC: mid → deep blend (0-1)
 *   - diffuseMap: base color texture
 */

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPosition;

  #ifdef USE_SKINNING
    #include <skinning_pars_vertex>
  #endif

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);

    #ifdef USE_SKINNING
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <skinning_vertex>
      vPosition = (modelViewMatrix * skinned).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * skinned;
    #else
      vPosition = (modelViewMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #endif
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D diffuseMap;
  uniform sampler2D normalMapFlat;
  uniform sampler2D normalMapMid;
  uniform sampler2D normalMapDeep;
  uniform float blendAB;
  uniform float blendBC;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPosition;

  void main() {
    // Sample normal maps
    vec3 nFlat = texture2D(normalMapFlat, vUv).xyz * 2.0 - 1.0;
    vec3 nMid = texture2D(normalMapMid, vUv).xyz * 2.0 - 1.0;
    vec3 nDeep = texture2D(normalMapDeep, vUv).xyz * 2.0 - 1.0;

    // Blend normals
    vec3 blendedNormal = mix(nFlat, nMid, blendAB);
    blendedNormal = mix(blendedNormal, nDeep, blendBC);
    blendedNormal = normalize(blendedNormal);

    // Simple directional lighting
    vec3 lightDir = normalize(vec3(0.0, 1.0, 1.0));
    float nDotL = max(dot(blendedNormal, lightDir), 0.0);
    float light = 0.3 + 0.7 * nDotL;

    // Diffuse color
    vec4 diffuse = texture2D(diffuseMap, vUv);
    gl_FragColor = vec4(diffuse.rgb * light, diffuse.a);
  }
`;

interface WrinkleMaterialProps {
  diffuseMap?: THREE.Texture;
  normalMapFlat?: THREE.Texture;
  normalMapMid?: THREE.Texture;
  normalMapDeep?: THREE.Texture;
}

/**
 * Creates a wrinkle-animated ShaderMaterial.
 * Blend factors should be updated externally via the returned uniforms.
 */
export function useWrinkleMaterial(props: WrinkleMaterialProps) {
  const uniformsRef = useRef({
    diffuseMap: { value: props.diffuseMap ?? null },
    normalMapFlat: { value: props.normalMapFlat ?? _defaultNormalTexture() },
    normalMapMid: { value: props.normalMapMid ?? _defaultNormalTexture() },
    normalMapDeep: { value: props.normalMapDeep ?? _defaultNormalTexture() },
    blendAB: { value: 0.0 },
    blendBC: { value: 0.0 },
  });

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: uniformsRef.current,
        side: THREE.DoubleSide,
      }),
    [],
  );

  return { material, uniforms: uniformsRef.current };
}

/** Default flat normal map (pointing straight out: 128, 128, 255) */
function _defaultNormalTexture(): THREE.Texture {
  const size = 4;
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 128;
    data[i * 4 + 1] = 128;
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

