'use client';

import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

type Vec3 = [number, number, number];

interface PanelConfig {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  color: string;
  speed: number;
  offset: number;
}

const PANELS: PanelConfig[] = [
  {
    position: [-3.6, 1.85, -1.4],
    rotation: [0.34, 0.86, -0.18],
    scale: [1.8, 0.14, 0.72],
    color: '#74d9ff',
    speed: 0.42,
    offset: 0.2,
  },
  {
    position: [-2.7, -1.1, -0.7],
    rotation: [0.14, 0.52, 0.26],
    scale: [1.2, 0.12, 0.54],
    color: '#10b981',
    speed: 0.56,
    offset: 1.2,
  },
  {
    position: [3.6, 1.2, -1.8],
    rotation: [-0.22, -0.58, 0.2],
    scale: [1.46, 0.14, 0.62],
    color: '#8b5cf6',
    speed: 0.48,
    offset: 2.1,
  },
  {
    position: [2.9, -1.65, -1.2],
    rotation: [0.18, -0.4, -0.24],
    scale: [1.08, 0.11, 0.44],
    color: '#f59e0b',
    speed: 0.61,
    offset: 0.75,
  },
];

function ParticleField() {
  const pointsRef = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const data = new Float32Array(180 * 3);

    for (let index = 0; index < 180; index += 1) {
      const offset = index * 3;
      data[offset] = (Math.random() - 0.5) * 14;
      data[offset + 1] = (Math.random() - 0.5) * 8;
      data[offset + 2] = -2.5 - Math.random() * 3.5;
    }

    return data;
  }, []);

  useFrame(({ clock }) => {
    if (!pointsRef.current) {
      return;
    }

    const elapsed = clock.getElapsedTime();
    pointsRef.current.rotation.y = elapsed * 0.035;
    pointsRef.current.rotation.x = Math.sin(elapsed * 0.12) * 0.08;
  });

  return (
    <points ref={pointsRef} position={[0, 0, -0.8]}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#dffcff"
        size={0.038}
        transparent
        opacity={0.72}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
}

function FloatingPanel({ panel }: { panel: PanelConfig }) {
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!meshRef.current) {
      return;
    }

    const elapsed = clock.getElapsedTime() * panel.speed + panel.offset;
    meshRef.current.position.y = panel.position[1] + Math.sin(elapsed) * 0.16;
    meshRef.current.rotation.x = panel.rotation[0] + Math.sin(elapsed * 0.7) * 0.05;
    meshRef.current.rotation.y = panel.rotation[1] + Math.cos(elapsed * 0.5) * 0.06;
  });

  return (
    <mesh ref={meshRef} position={panel.position} rotation={panel.rotation} scale={panel.scale}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        color={panel.color}
        emissive={panel.color}
        emissiveIntensity={0.18}
        transparent
        opacity={0.12}
        metalness={0.22}
        roughness={0.18}
      />
    </mesh>
  );
}

function OrbitalCore() {
  const groupRef = useRef<THREE.Group>(null);
  const shellRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const ringARef = useRef<THREE.Mesh>(null);
  const ringBRef = useRef<THREE.Mesh>(null);
  const ringCRef = useRef<THREE.Mesh>(null);
  const accentRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();

    if (groupRef.current) {
      groupRef.current.position.y = Math.sin(elapsed * 0.28) * 0.18;
      groupRef.current.rotation.y = elapsed * 0.12;
    }

    if (shellRef.current) {
      shellRef.current.rotation.x = elapsed * 0.08;
      shellRef.current.rotation.y = elapsed * 0.18;
    }

    if (coreRef.current) {
      const pulse = 1 + Math.sin(elapsed * 0.9) * 0.035;
      coreRef.current.scale.setScalar(pulse);
    }

    if (ringARef.current) {
      ringARef.current.rotation.z = elapsed * 0.22;
    }

    if (ringBRef.current) {
      ringBRef.current.rotation.x = elapsed * 0.17;
      ringBRef.current.rotation.y = elapsed * 0.09;
    }

    if (ringCRef.current) {
      ringCRef.current.rotation.y = elapsed * -0.15;
    }

    if (accentRef.current) {
      accentRef.current.rotation.z = elapsed * -0.1;
      accentRef.current.position.x = -2.35 + Math.sin(elapsed * 0.33) * 0.08;
      accentRef.current.position.y = -1.2 + Math.cos(elapsed * 0.26) * 0.12;
    }
  });

  return (
    <>
      <group ref={groupRef} position={[1.9, 0.2, 0]}>
        <mesh ref={shellRef}>
          <icosahedronGeometry args={[1.45, 1]} />
          <meshStandardMaterial
            color="#7dd3fc"
            emissive="#7dd3fc"
            emissiveIntensity={0.24}
            transparent
            opacity={0.14}
            wireframe
          />
        </mesh>

        <mesh ref={coreRef}>
          <sphereGeometry args={[0.78, 32, 32]} />
          <meshStandardMaterial
            color="#d8fbff"
            emissive="#5fe0ff"
            emissiveIntensity={0.45}
            transparent
            opacity={0.18}
            metalness={0.1}
            roughness={0.12}
          />
        </mesh>

        <mesh ref={ringARef} rotation={[1.05, 0.12, 0.22]}>
          <torusGeometry args={[1.72, 0.028, 24, 120]} />
          <meshBasicMaterial color="#7dd3fc" transparent opacity={0.48} />
        </mesh>

        <mesh ref={ringBRef} rotation={[0.32, 1.02, -0.38]}>
          <torusGeometry args={[1.2, 0.02, 18, 96]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.34} />
        </mesh>

        <mesh ref={ringCRef} rotation={[0.7, -0.36, 1.04]}>
          <torusGeometry args={[2.02, 0.014, 18, 108]} />
          <meshBasicMaterial color="#8b5cf6" transparent opacity={0.28} />
        </mesh>
      </group>

      <group ref={accentRef} position={[-2.35, -1.2, -1.7]}>
        <mesh>
          <sphereGeometry args={[0.46, 26, 26]} />
          <meshStandardMaterial
            color="#10b981"
            emissive="#10b981"
            emissiveIntensity={0.24}
            transparent
            opacity={0.14}
            roughness={0.2}
          />
        </mesh>
        <mesh rotation={[0.68, 0.14, 0.5]}>
          <torusGeometry args={[0.86, 0.022, 18, 96]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.36} />
        </mesh>
      </group>
    </>
  );
}

export default function LandingHeroBackground() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <Canvas
        camera={{ position: [0, 0, 7.5], fov: 48 }}
        dpr={[1, 1.5]}
        gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
      >
        <fog attach="fog" args={['#050510', 7, 18]} />
        <ambientLight intensity={0.75} />
        <directionalLight position={[4, 5, 6]} intensity={1.1} color="#e0fbff" />
        <pointLight position={[3, 1, 4]} intensity={1.3} color="#00d7ff" />
        <pointLight position={[-4, -2, 3]} intensity={1.1} color="#10b981" />
        <pointLight position={[0, 4, -2]} intensity={0.8} color="#8b5cf6" />

        <ParticleField />
        <OrbitalCore />
        {PANELS.map((panel) => (
          <FloatingPanel
            key={`${panel.position.join(':')}:${panel.offset}`}
            panel={panel}
          />
        ))}
      </Canvas>
    </div>
  );
}