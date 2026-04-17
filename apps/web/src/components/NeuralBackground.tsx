'use client';

/**
 * NeuralBackground — persistent Three.js canvas rendered behind all pages.
 *
 * Displays an animated neural network of floating nodes and connecting edges
 * that react to mouse movement. Uses @react-three/fiber and @react-three/drei.
 *
 * Design: dark background (#050510), neon cyan nodes, violet mouse-reactive edges.
 * Mounted in root layout.tsx so it persists across page navigations.
 */

import { useRef, useMemo, useEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Number of neural network nodes in the scene */
const NODE_COUNT = 60;

/** Maximum distance between two nodes before an edge is drawn */
const EDGE_THRESHOLD = 3.5;

/** Neon cyan color for nodes */
const NODE_COLOR = new THREE.Color('#00f5ff');

/** Neon violet color for mouse-reactive edges */
const MOUSE_EDGE_COLOR = new THREE.Color('#8b5cf6');

/** Default edge color (dim cyan) */
const EDGE_COLOR = new THREE.Color('#003344');

// ─── Types ────────────────────────────────────────────────────────────────────

interface NodeData {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  phase: number; // random phase offset for oscillation
}

// ─── Neural nodes mesh ────────────────────────────────────────────────────────

/**
 * Renders all neural network nodes as instanced spheres for performance.
 * Each node drifts slowly through 3D space and oscillates gently.
 */
function NeuralNodes({ nodes }: { nodes: NodeData[] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const t = clock.getElapsedTime();

    nodes.forEach((node, i) => {
      // Gentle oscillation on top of drift velocity
      const x = node.position.x + Math.sin(t * 0.3 + node.phase) * 0.05;
      const y = node.position.y + Math.cos(t * 0.2 + node.phase) * 0.05;
      const z = node.position.z;

      dummy.position.set(x, y, z);
      dummy.scale.setScalar(0.06 + Math.sin(t + node.phase) * 0.01);
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, NODE_COUNT]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshBasicMaterial color={NODE_COLOR} transparent opacity={0.8} />
    </instancedMesh>
  );
}

// ─── Neural edges (line segments) ─────────────────────────────────────────────

/**
 * Renders edges between nearby nodes as a LineSegments object.
 * Edges close to the mouse cursor glow violet; others are dim cyan.
 */
function NeuralEdges({
  nodes,
  mouseRef,
}: {
  nodes: NodeData[];
  mouseRef: React.MutableRefObject<THREE.Vector2>;
}) {
  const linesRef = useRef<THREE.LineSegments>(null);
  const { camera } = useThree();

  // Pre-allocate geometry buffers for maximum possible edges
  const maxEdges = NODE_COUNT * NODE_COUNT;
  const positions = useMemo(() => new Float32Array(maxEdges * 6), [maxEdges]);
  const colors = useMemo(() => new Float32Array(maxEdges * 6), [maxEdges]);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [positions, colors]);

  useFrame(({ clock }) => {
    if (!linesRef.current) return;
    const t = clock.getElapsedTime();

    // Unproject mouse from NDC to world space (z=0 plane)
    const mouseWorld = new THREE.Vector3(mouseRef.current.x, mouseRef.current.y, 0.5);
    mouseWorld.unproject(camera);

    let edgeIndex = 0;

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]!;
      // Compute animated position for node a
      const ax = a.position.x + Math.sin(t * 0.3 + a.phase) * 0.05;
      const ay = a.position.y + Math.cos(t * 0.2 + a.phase) * 0.05;

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]!;
        const bx = b.position.x + Math.sin(t * 0.3 + b.phase) * 0.05;
        const by = b.position.y + Math.cos(t * 0.2 + b.phase) * 0.05;

        const dx = ax - bx;
        const dy = ay - by;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < EDGE_THRESHOLD) {
          // Determine if this edge is near the mouse cursor
          const midX = (ax + bx) / 2;
          const midY = (ay + by) / 2;
          const mouseDist = Math.sqrt(
            (midX - mouseWorld.x) ** 2 + (midY - mouseWorld.y) ** 2
          );

          // Choose color: violet near mouse, dim cyan otherwise
          const isMouseNear = mouseDist < 2.5;
          const alpha = (1 - dist / EDGE_THRESHOLD) * (isMouseNear ? 0.9 : 0.2);
          const col = isMouseNear ? MOUSE_EDGE_COLOR : EDGE_COLOR;

          const base = edgeIndex * 6;
          positions[base] = ax;
          positions[base + 1] = ay;
          positions[base + 2] = 0;
          positions[base + 3] = bx;
          positions[base + 4] = by;
          positions[base + 5] = 0;

          colors[base] = col.r * alpha;
          colors[base + 1] = col.g * alpha;
          colors[base + 2] = col.b * alpha;
          colors[base + 3] = col.r * alpha;
          colors[base + 4] = col.g * alpha;
          colors[base + 5] = col.b * alpha;

          edgeIndex++;
        }
      }
    }

    // Update draw range to only render active edges
    geometry.setDrawRange(0, edgeIndex * 2);
    geometry.attributes['position']!.needsUpdate = true;
    geometry.attributes['color']!.needsUpdate = true;
  });

  return (
    <lineSegments ref={linesRef} geometry={geometry}>
      <lineBasicMaterial vertexColors transparent />
    </lineSegments>
  );
}

// ─── Scene (nodes + edges + drift animation) ──────────────────────────────────

/**
 * The main Three.js scene containing nodes and edges.
 * Handles mouse tracking and node drift over time.
 */
function NeuralScene() {
  const mouseRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0));

  // Generate initial node positions and velocities
  const nodes = useMemo<NodeData[]>(() => {
    return Array.from({ length: NODE_COUNT }, () => ({
      position: new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 2
      ),
      velocity: new THREE.Vector3(
        (Math.random() - 0.5) * 0.003,
        (Math.random() - 0.5) * 0.003,
        0
      ),
      phase: Math.random() * Math.PI * 2,
    }));
  }, []);

  // Track mouse position in normalized device coordinates
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current.set(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1
      );
    };
    window.addEventListener('mousemove', onMouseMove);
    return () => window.removeEventListener('mousemove', onMouseMove);
  }, []);

  // Drift nodes slowly, wrapping around scene bounds
  useFrame(() => {
    for (const node of nodes) {
      node.position.add(node.velocity);
      // Wrap around edges of the scene
      if (node.position.x > 7) node.position.x = -7;
      if (node.position.x < -7) node.position.x = 7;
      if (node.position.y > 5) node.position.y = -5;
      if (node.position.y < -5) node.position.y = 5;
    }
  });

  return (
    <>
      <NeuralNodes nodes={nodes} />
      <NeuralEdges nodes={nodes} mouseRef={mouseRef} />
    </>
  );
}

// ─── Public component ─────────────────────────────────────────────────────────

/**
 * NeuralBackground — renders a full-screen Three.js canvas fixed behind all content.
 *
 * Usage: mount once in root layout.tsx, before <main>.
 */
export default function NeuralBackground() {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-0"
      aria-hidden="true"
      style={{ background: '#050510' }}
    >
      <Canvas
        camera={{ position: [0, 0, 8], fov: 60 }}
        gl={{ antialias: false, alpha: true }}
        dpr={[1, 1.5]} // cap pixel ratio for performance
      >
        <NeuralScene />
      </Canvas>
    </div>
  );
}
