"use client";

import { Canvas } from "@react-three/fiber";
import { Edges, Html, OrbitControls } from "@react-three/drei";
import { useMemo, useState } from "react";
import type { CompartmentId, CompartmentView } from "@/lib/loadPlanner";
import { formatInr } from "@/lib/loadPlanner";

/**
 * Cutaway 3D truck with 6 cargo compartments (3 lower, 3 upper).
 * Cab is on the -X side, rear door on +X. Units are roughly metres.
 *
 * Colours follow the design system: green = free, yellow = booked,
 * ink = being added now, red = full.
 */

const INK = "#111111";
const YELLOW = "#F5C400";
const GREEN = "#16A34A";
const RED = "#DC2626";
const SHELL = "#D8D6CC";

const BAY_LEN = 2;
const BAY_W = 2.1;
const DECK_H = 1.1;
const FLOOR_Y = 0.55;

function bayCenter(c: CompartmentView): [number, number, number] {
  const x = (c.slot - 1) * BAY_LEN;
  const y = FLOOR_Y + (c.deck === "LOWER" ? DECK_H / 2 : DECK_H * 1.5);
  return [x, y, 0];
}

function Bay({
  view,
  selected,
  onSelect,
}: {
  view: CompartmentView;
  selected: boolean;
  onSelect: (id: CompartmentId) => void;
}) {
  const [hover, setHover] = useState(false);
  const [cx, cy, cz] = bayCenter(view);
  const w = BAY_LEN - 0.08;
  const h = DECK_H - 0.08;
  const d = BAY_W - 0.08;

  const bookedFrac = view.bookedKg / view.capacityKg;
  const addedFrac = view.addedKg / view.capacityKg;
  const bookedH = Math.max(0, bookedFrac * h);
  const addedH = Math.max(0, addedFrac * h);
  const full = view.state === "FULL";
  const outline = selected ? INK : full ? RED : GREEN;

  return (
    <group position={[cx, cy, cz]}>
      {/* Hit/outline volume */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect(view.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHover(false);
          document.body.style.cursor = "";
        }}
      >
        <boxGeometry args={[w, h, d]} />
        <meshBasicMaterial
          color={selected ? YELLOW : hover ? GREEN : "#ffffff"}
          transparent
          opacity={selected ? 0.16 : hover ? 0.14 : 0.04}
          depthWrite={false}
        />
        <Edges color={outline} lineWidth={selected ? 3 : 1.5} />
      </mesh>

      {/* Booked cargo (locked in) */}
      {bookedH > 0.001 && (
        <mesh position={[0, -h / 2 + bookedH / 2, 0]}>
          <boxGeometry args={[w * 0.94, bookedH, d * 0.94]} />
          <meshStandardMaterial color={full ? RED : YELLOW} />
          <Edges color={INK} lineWidth={1} />
        </mesh>
      )}

      {/* Cargo being added now */}
      {addedH > 0.001 && (
        <mesh position={[0, -h / 2 + bookedH + addedH / 2, 0]}>
          <boxGeometry args={[w * 0.94, addedH, d * 0.94]} />
          <meshStandardMaterial color={INK} />
          <Edges color={YELLOW} lineWidth={1.5} />
        </mesh>
      )}

      <Html
        center
        position={[0, h * 0.18, d / 2 + 0.02]}
        distanceFactor={11}
        style={{ pointerEvents: "none" }}
        zIndexRange={[10, 0]}
      >
        <div
          className="whitespace-nowrap rounded px-1 py-px text-center font-mono text-[10px] font-semibold leading-tight"
          style={{
            background: selected ? INK : "rgba(255,255,255,0.92)",
            color: selected ? YELLOW : INK,
            border: `1px solid ${selected ? INK : "rgba(17,17,17,0.18)"}`,
          }}
        >
          {view.id}
          <span className="ml-1 font-normal opacity-75">
            {full ? "full" : formatInr(view.freeKg)}
          </span>
        </div>
      </Html>
    </group>
  );
}

function TruckBody() {
  const wheelX = [-4.1, -1.2, 1.6, 2.7];
  return (
    <group>
      {/* Chassis */}
      <mesh position={[0, FLOOR_Y - 0.12, 0]}>
        <boxGeometry args={[6.6, 0.24, BAY_W - 0.1]} />
        <meshStandardMaterial color={INK} />
      </mesh>

      {/* Cargo shell (open frame so the bays stay visible) */}
      <mesh position={[0, FLOOR_Y + DECK_H, 0]}>
        <boxGeometry args={[BAY_LEN * 3, DECK_H * 2, BAY_W]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        <Edges color={SHELL} lineWidth={2} />
      </mesh>
      {/* Deck divider */}
      <mesh position={[0, FLOOR_Y + DECK_H, 0]}>
        <boxGeometry args={[BAY_LEN * 3, 0.04, BAY_W]} />
        <meshStandardMaterial color={SHELL} />
      </mesh>

      {/* Cab */}
      <mesh position={[-3.85, FLOOR_Y + 0.85, 0]}>
        <boxGeometry args={[1.5, 1.7, BAY_W - 0.1]} />
        <meshStandardMaterial color={YELLOW} />
        <Edges color={INK} lineWidth={1.5} />
      </mesh>
      <mesh position={[-4.58, FLOOR_Y + 1.1, 0]}>
        <boxGeometry args={[0.06, 0.7, BAY_W - 0.5]} />
        <meshStandardMaterial color={INK} />
      </mesh>

      {/* Wheels */}
      {wheelX.map((x) =>
        [-1, 1].map((side) => (
          <mesh
            key={`${x}-${side}`}
            position={[x, 0.32, side * (BAY_W / 2 - 0.05)]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.32, 0.32, 0.22, 20]} />
            <meshStandardMaterial color={INK} />
          </mesh>
        ))
      )}

      {/* Road line */}
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[11, 3.4]} />
        <meshBasicMaterial color="#EEEDE6" />
      </mesh>
    </group>
  );
}

export interface TruckLoad3DProps {
  views: CompartmentView[];
  selectedId: CompartmentId | null;
  onSelect: (id: CompartmentId) => void;
  className?: string;
}

export function TruckLoad3D({ views, selectedId, onSelect, className }: TruckLoad3DProps) {
  const webgl = useMemo(() => {
    if (typeof document === "undefined") return true;
    try {
      const c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
      return false;
    }
  }, []);

  if (!webgl) {
    return (
      <div className={className} role="img" aria-label="3D view unavailable">
        <p className="p-4 text-sm text-neutral-600">
          3D view is not supported on this device. Use the compartment list below.
        </p>
      </div>
    );
  }

  return (
    <div className={className}>
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ position: [4.2, 4.6, 13.2], fov: 30 }}
        onPointerMissed={() => {
          document.body.style.cursor = "";
        }}
        aria-label="3D truck cargo view with six compartments"
      >
        <ambientLight intensity={1.1} />
        <directionalLight position={[6, 9, 5]} intensity={1.4} />
        <directionalLight position={[-6, 4, -5]} intensity={0.5} />
        <group position={[0.5, -1.1, 0]}>
          <TruckBody />
          {views.map((v) => (
            <Bay key={v.id} view={v} selected={v.id === selectedId} onSelect={onSelect} />
          ))}
        </group>
        <OrbitControls
          makeDefault
          enablePan={false}
          enableDamping
          minDistance={9}
          maxDistance={22}
          minPolarAngle={0.5}
          maxPolarAngle={Math.PI / 2.05}
          target={[-0.4, 0.9, 0]}
        />
      </Canvas>
    </div>
  );
}
