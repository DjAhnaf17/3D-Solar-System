import * as THREE from 'three';
import { SPHERE_GEOMETRY } from './bodyFactory.js';

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSunPos;
  uniform float uIntensity;
  uniform float uPower;

  varying vec3 vNormalWorld;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    float viewDot = clamp(dot(vNormalWorld, vViewDir), 0.0, 1.0);
    float rim = pow(1.0 - viewDot, uPower);

    vec3 toSun = normalize(uSunPos - vWorldPos);
    float sunDot = dot(vNormalWorld, toSun);
    // Soft terminator so the atmosphere wraps slightly past the day/night line.
    float dayFactor = smoothstep(-0.35, 0.55, sunDot);

    float alpha = rim * dayFactor * uIntensity;
    gl_FragColor = vec4(uColor * (0.75 + 0.5 * dayFactor), alpha);
  }
`;

/**
 * Fresnel atmospheric rim shell that responds to the Sun's direction.
 */
export function createAtmosphereMesh(radius, { color, intensity = 0.75, power = 3.2, scale = 1.06 }) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(SPHERE_GEOMETRY, material);
  mesh.scale.setScalar(radius * scale);
  mesh.name = 'atmosphere';
  return mesh;
}
