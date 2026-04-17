'use client';

import React, { useRef, useState, useEffect, useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';

const WORDS = ['React', 'Python', 'AI/ML', 'Design', 'Leadership', 'Data Science', 'TypeScript', 'Node.js', 'SQL', 'Figma', 'Cloud', 'Security'];
const COLORS = ['#00f5ff', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899'];

// A single page of the book (thin flat box)
function BookPage({ index, total, exploded, explodedPos, explodedRot }: {
  index: number; total: number; exploded: boolean;
  explodedPos: THREE.Vector3; explodedRot: THREE.Euler;
}) {
  const ref = useRef<THREE.Group>(null);
  const t = index / total;
  const assembledX = -0.55 + t * 1.1; // spread across book width
  const color = COLORS[index % COLORS.length]!;

  useFrame(() => {
    if (!ref.current) return;
    const target = exploded ? explodedPos : new THREE.Vector3(assembledX, 0, 0.01 * index);
    ref.current.position.lerp(target, exploded ? 0.07 : 0.05);
    const targetRot = exploded ? explodedRot : new THREE.Euler(0, 0, 0);
    ref.current.rotation.x += (targetRot.x - ref.current.rotation.x) * 0.07;
    ref.current.rotation.y += (targetRot.y - ref.current.rotation.y) * 0.07;
    ref.current.rotation.z += (targetRot.z - ref.current.rotation.z) * 0.07;
    // Opacity
    ref.current.children.forEach(c => {
      if (c instanceof THREE.Mesh) {
        const m = c.material as THREE.MeshStandardMaterial;
        if (m.transparent) m.opacity += ((exploded ? 1 : 0) - m.opacity) * 0.1;
      }
    });
  });

  return (
    <group ref={ref} position={[assembledX, 0, 0.01 * index]}>
      <mesh>
        <boxGeometry args={[0.9, 1.3, 0.06]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} transparent opacity={0} roughness={0.3} />
      </mesh>
      <Text position={[0, 0, 0.04]} fontSize={0.11} color="#050510" anchorX="center" anchorY="middle">
        {WORDS[index % WORDS.length]}
      </Text>
    </group>
  );
}

// The main book body
function BookBody({ exploded }: { exploded: boolean }) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    if (!exploded) {
      groupRef.current.rotation.y = Math.sin(t * 0.4) * 0.2;
      groupRef.current.rotation.x = Math.sin(t * 0.25) * 0.06;
      groupRef.current.position.y = Math.sin(t * 0.35) * 0.12;
    }
    // Fade out when exploded
    groupRef.current.children.forEach(c => {
      if (c instanceof THREE.Mesh) {
        const m = c.material as THREE.MeshStandardMaterial;
        if (m.transparent) m.opacity += ((exploded ? 0 : 1) - m.opacity) * 0.08;
      }
    });
  });

  return (
    <group ref={groupRef}>
      {/* Front cover */}
      <mesh position={[0, 0, 0.22]}>
        <boxGeometry args={[1.4, 2.0, 0.06]} />
        <meshStandardMaterial color="#00f5ff" emissive="#00f5ff" emissiveIntensity={0.35} roughness={0.25} metalness={0.5} transparent opacity={1} />
      </mesh>
      {/* Back cover */}
      <mesh position={[0, 0, -0.22]}>
        <boxGeometry args={[1.4, 2.0, 0.06]} />
        <meshStandardMaterial color="#8b5cf6" emissive="#8b5cf6" emissiveIntensity={0.3} roughness={0.25} metalness={0.5} transparent opacity={1} />
      </mesh>
      {/* Spine */}
      <mesh position={[-0.68, 0, 0]}>
        <boxGeometry args={[0.08, 2.02, 0.5]} />
        <meshStandardMaterial color="#00f5ff" emissive="#00f5ff" emissiveIntensity={0.5} transparent opacity={1} />
      </mesh>
      {/* Pages block (white/cream) */}
      <mesh position={[0.02, 0, 0]}>
        <boxGeometry args={[1.28, 1.92, 0.36]} />
        <meshStandardMaterial color="#e8e0d0" roughness={0.9} transparent opacity={1} />
      </mesh>
      {/* Title on cover */}
      <Text position={[0, 0.3, 0.26]} fontSize={0.16} color="#050510" anchorX="center" anchorY="middle">Codex</Text>
      <Text position={[0, 0.0, 0.26]} fontSize={0.09} color="#333355" anchorX="center" anchorY="middle">AI Learning Platform</Text>
      {/* Decorative lines on cover */}
      <mesh position={[0, -0.5, 0.26]}>
        <boxGeometry args={[0.8, 0.008, 0.01]} />
        <meshStandardMaterial color="#050510" transparent opacity={0.4} />
      </mesh>
    </group>
  );
}

function Scene() {
  const [exploded, setExploded] = useState(false);
  const { gl } = useThree();

  // Precompute exploded positions/rotations for each page
  const pageData = useMemo(() => WORDS.map((_, i) => {
    const angle = (i / WORDS.length) * Math.PI * 2;
    const r = 3.5 + Math.random() * 2;
    return {
      pos: new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r * 0.7 + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 3),
      rot: new THREE.Euler(Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2),
    };
  }), []);

  useEffect(() => {
    const canvas = gl.domElement;
    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      setExploded(Math.hypot(e.clientX - cx, e.clientY - cy) < 180);
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, [gl]);

  return (
    <>
      <ambientLight intensity={0.4} />
      <pointLight position={[4, 4, 4]} intensity={2} color="#00f5ff" />
      <pointLight position={[-4, -3, 3]} intensity={1.5} color="#8b5cf6" />
      <pointLight position={[0, 0, 5]} intensity={0.8} color="#ffffff" />
      <BookBody exploded={exploded} />
      {WORDS.map((_, i) => (
        <BookPage key={i} index={i} total={WORDS.length} exploded={exploded} explodedPos={pageData[i]!.pos} explodedRot={pageData[i]!.rot} />
      ))}
    </>
  );
}

export default function ExplodingBook() {
  return (
    <div style={{ width: '100%', maxWidth: 640, height: 480, padding: '40px 60px', boxSizing: 'content-box', margin: '0 auto', position: 'relative' }} aria-label="Interactive 3D book">
      <Canvas camera={{ position: [0, 0, 6], fov: 45 }} gl={{ antialias: true, alpha: true }} dpr={[1, 2]} style={{ background: 'transparent' }}>
        <Scene />
      </Canvas>
    </div>
  );
}


