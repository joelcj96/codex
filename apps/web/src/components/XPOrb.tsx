'use client';

/**
 * XPOrb — Three.js animated sphere representing a learner's XP level.
 *
 * Features:
 * - Color shifts from blue → violet → gold as level increases (levels 1–50)
 * - Slow rotation and gentle pulsing scale animation
 * - Particle trails orbiting the sphere
 * - Rendered via @react-three/fiber Canvas
 *
 * Usage: place on the profile page to visually represent the learner's progress.
 */

import { useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Sphere } from '@react-three/drei';
import * as THREE from 'three';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Number of orbiting particles */
const PARTICLE_COUNT = 40;

/** Maximum level for color interpolation */
const MAX_LEVEL = 50;

// ─── Color interpolation ──────────────────────────────────────────────────────

/**
 * Returns the orb color for a given level.
 * Level 1–17: blue (#3b82f6) → violet (#8b5cf6)
 * Level 17–34: violet (#8b5cf6) → gold (#f59e0b)
 * Level 34–50: gold (#f59e0b) → bright gold (#fbbf24)
 */
function getLevelColor(level: number): THREE.Color {
  const t = Math.min(level / MAX_LEVEL, 1);

  const blue = new THREE.Color('#3b82f6');
  const violet = new THREE.Color('#8b5cf6');
  const gold = new THREE.Color('#f59e0b');

  if (t < 0.5) {
    // blue → violet
    return blue.clone().lerp(violet, t * 2);
  } else {
    // violet → gold
    return violet.clone().lerp(gold, (t - 0.5) * 2);
  }
}

// ─── Particle trails ──────────────────────────────────────────────────────────

/**
 * Renders small particles orbiting the XP orb in elliptical paths.
 * Each particle has a random orbit radius, speed, and phase offset.
 */
function OrbParticles({ color }: { color: THREE.Color }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  // Pre-compute random orbit parameters for each particle
  const orbits = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, () => ({
        radius: 0.8 + Math.random() * 0.6,
        speed: 0.4 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        tilt: (Math.random() - 0.5) * Math.PI, // orbit plane tilt
        size: 0.02 + Math.random() * 0.03,
      })),
    []
  );

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();

    orbits.forEach((orbit, i) => {
      const angle = t * orbit.speed + orbit.phase;
      // Elliptical orbit in a tilted plane
      const x = Math.cos(angle) * orbit.radius;
      const y = Math.sin(angle) * orbit.radius * 0.4;
      const z = Math.sin(angle + orbit.tilt) * orbit.radius * 0.3;

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(orbit.size);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, PARTICLE_COUNT]}>
      <sphereGeometry args={[1, 4, 4]} />
      <meshBasicMaterial color={color} transparent opacity={0.7} />
    </instancedMesh>
  );
}

// ─── Core orb sphere ──────────────────────────────────────────────────────────

/**
 * The main XP orb sphere with rotation and pulse animation.
 */
function OrbSphere({ level }: { level: number }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const color = useMemo(() => getLevelColor(level), [level]);

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();
    // Slow rotation
    meshRef.current.rotation.y = t * 0.4;
    meshRef.current.rotation.x = Math.sin(t * 0.2) * 0.1;
    // Gentle pulse
    const scale = 1 + Math.sin(t * 1.5) * 0.04;
    meshRef.current.scale.setScalar(scale);
  });

  return (
    <group>
      {/* Core sphere with emissive glow */}
      <Sphere ref={meshRef} args={[0.6, 32, 32]}>
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.6}
          roughness={0.2}
          metalness={0.8}
        />
      </Sphere>

      {/* Outer glow shell (slightly larger, transparent) */}
      <Sphere args={[0.72, 16, 16]}>
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.08}
          side={THREE.BackSide}
        />
      </Sphere>

      {/* Orbiting particle trails */}
      <OrbParticles color={color} />
    </group>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────

interface XPOrbProps {
  /** Learner's current level (1–50+) */
  level: number;
  /** Canvas size in pixels */
  size?: number;
}

/**
 * XPOrb renders a Three.js animated sphere representing the learner's XP level.
 * Color shifts from blue → violet → gold as level increases.
 */
export default function XPOrb({ level, size = 200 }: XPOrbProps) {
  return (
    <div
      style={{ width: size, height: size }}
      aria-label={`XP Level ${level} orb`}
      role="img"
    >
      <Canvas
        camera={{ position: [0, 0, 2.5], fov: 50 }}
        gl={{ antialias: true, alpha: true }}
        dpr={[1, 2]}
      >
        {/* Ambient light for base illumination */}
        <ambientLight intensity={0.3} />
        {/* Point light from above for specular highlights */}
        <pointLight position={[2, 3, 2]} intensity={1.5} />
        <OrbSphere level={level} />
      </Canvas>
    </div>
  );
}
