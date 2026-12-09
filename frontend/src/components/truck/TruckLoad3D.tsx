"use client";

import { Canvas } from "@react-three/fiber";
import { ContactShadows, Edges, Html, OrbitControls } from "@react-three/drei";
import { useMemo, useState } from "react";
import type { CompartmentId, CompartmentView } from "@/lib/loadPlanner";
import { formatInr } from "@/lib/loadPlanner";
import { TruckModel } from "./TruckModel";
import { BAY_LEN, BAY_W, DECK_H, FLOOR_Y, GREEN, INK, RED, YELLOW } from "./truckConstants";

/**
 * Cutaway 3D truck with 6 cargo compartments (3 lower, 3 upper).
 * Cab is on the -X side, rear door on +X. Units are roughly metres.
 *
 * Colours follow the design system: green = free, yellow = booked,
 * ink = being added now, red = full.
 */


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
  const usedH = bookedH + addedH;
  const freeH = Math.max(0, h - usedH);
  const full = view.state === "FULL";
  const GREEN_TEXT = "#15803D";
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

      {/* Free space: the empty part of the bay, filled green */}
      {freeH > 0.02 && (
        <mesh position={[0, -h / 2 + usedH + freeH / 2, 0]}>
          <boxGeometry args={[w * 0.94, freeH, d * 0.94]} />
          <meshStandardMaterial
            color={GREEN}
            transparent
            opacity={0.34}
            depthWrite={false}
            roughness={0.8}
          />
          <Edges color={GREEN} lineWidth={1.2} />
        </mesh>
      )}

      <Html
        center
        position={[0, 0, d / 2 + 0.03]}
        distanceFactor={7}
        style={{ pointerEvents: "none" }}
        zIndexRange={[10, 0]}
      >
        <div
          className="flex items-center gap-1 whitespace-nowrap rounded-md bg-white px-1 py-0.5 font-mono text-[10px] leading-none shadow-[0_0_0_1px_rgba(17,17,17,0.22)]"
          style={{
            boxShadow: selected
              ? `0 0 0 2px ${INK}`
              : `0 0 0 1px ${full ? RED : "rgba(17,17,17,0.22)"}`,
          }}
        >
          <span
            className="rounded px-1 py-0.5 font-bold"
            style={{ background: selected ? YELLOW : INK, color: selected ? INK : YELLOW }}
          >
            {view.id}
          </span>
          <span className="font-bold" style={{ color: full ? RED : GREEN_TEXT }}>
            {full ? "FULL" : formatInr(view.freeKg)}
          </span>
        </div>
      </Html>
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
        <hemisphereLight args={["#FFFFFF", "#CFCBB8", 1.0]} />
        <directionalLight position={[6, 9, 6]} intensity={1.5} />
        <directionalLight position={[-7, 4, -5]} intensity={0.45} />
        <group position={[0.5, -1.1, 0]}>
          <ContactShadows position={[0.2, 0.005, 0]} opacity={0.42} scale={16} blur={2.4} far={3.2} frames={1} color="#2B2A22" />
          <mesh position={[0, -0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[14, 4.2]} />
            <meshBasicMaterial color="#EFEEE7" />
          </mesh>
          <TruckModel />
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
