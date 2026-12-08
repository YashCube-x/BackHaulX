"use client";

import { RoundedBox } from "@react-three/drei";
import {
  BAY_W,
  CARGO_HALF_LEN,
  CARGO_TOP,
  DECK_H,
  FLOOR_Y,
  FRAME,
  INK,
  YELLOW,
} from "./truckConstants";

const STEEL = "#8C8C86";
const GLASS = "#1D2A35";
const HALF_W = BAY_W / 2;

function Wheel({ x, z, r = 0.38, w = 0.28 }: { x: number; z: number; r?: number; w?: number }) {
  const side = z >= 0 ? 1 : -1;
  return (
    <group position={[x, r, z]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh>
        <cylinderGeometry args={[r, r, w, 28]} />
        <meshStandardMaterial color={INK} roughness={0.9} />
      </mesh>
      {/* rim */}
      <mesh position={[0, side * (w / 2 + 0.002), 0]}>
        <cylinderGeometry args={[r * 0.62, r * 0.62, 0.02, 24]} />
        <meshStandardMaterial color="#C9C8C0" metalness={0.3} roughness={0.5} />
      </mesh>
      {/* hub cap */}
      <mesh position={[0, side * (w / 2 + 0.015), 0]}>
        <cylinderGeometry args={[r * 0.22, r * 0.22, 0.03, 16]} />
        <meshStandardMaterial color={YELLOW} />
      </mesh>
    </group>
  );
}

function Cab() {
  // Local origin: front axle area. Cab spans roughly x -4.75 .. -3.0
  return (
    <group position={[-3.85, 0, 0]}>
      {/* Lower body */}
      <RoundedBox args={[1.75, 0.95, BAY_W - 0.05]} radius={0.09} smoothness={3} position={[0, 0.98, 0]}>
        <meshStandardMaterial color={YELLOW} roughness={0.55} />
      </RoundedBox>
      {/* Glasshouse */}
      <RoundedBox args={[1.28, 0.9, BAY_W - 0.1]} radius={0.1} smoothness={3} position={[0.22, 1.87, 0]}>
        <meshStandardMaterial color={YELLOW} roughness={0.55} />
      </RoundedBox>
      {/* Roof visor */}
      <mesh position={[-0.52, 2.36, 0]}>
        <boxGeometry args={[0.22, 0.06, BAY_W - 0.1]} />
        <meshStandardMaterial color={INK} />
      </mesh>
      {/* Windshield (slightly raked) */}
      <mesh position={[-0.43, 1.88, 0]} rotation={[0, 0, 0.16]}>
        <boxGeometry args={[0.04, 0.68, BAY_W - 0.32]} />
        <meshStandardMaterial color={GLASS} roughness={0.15} metalness={0.4} />
      </mesh>
      {/* Side windows */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0.25, 1.9, s * (HALF_W - 0.03)]}>
          <boxGeometry args={[0.78, 0.55, 0.03]} />
          <meshStandardMaterial color={GLASS} roughness={0.15} metalness={0.4} />
        </mesh>
      ))}
      {/* Door line */}
      {[-1, 1].map((s) => (
        <mesh key={`d${s}`} position={[0.28, 1.3, s * (HALF_W - 0.02)]}>
          <boxGeometry args={[0.02, 0.9, 0.02]} />
          <meshStandardMaterial color={INK} />
        </mesh>
      ))}
      {/* Grille */}
      <mesh position={[-0.885, 0.98, 0]}>
        <boxGeometry args={[0.04, 0.45, 1.25]} />
        <meshStandardMaterial color={INK} />
      </mesh>
      {[0.82, 0.92, 1.02, 1.12].map((y) => (
        <mesh key={y} position={[-0.91, y, 0]}>
          <boxGeometry args={[0.02, 0.025, 1.1]} />
          <meshStandardMaterial color={STEEL} metalness={0.5} roughness={0.4} />
        </mesh>
      ))}
      {/* Headlights */}
      {[-1, 1].map((s) => (
        <mesh key={`h${s}`} position={[-0.885, 0.9, s * 0.78]}>
          <boxGeometry args={[0.05, 0.2, 0.34]} />
          <meshStandardMaterial color="#FFFBE8" emissive="#FFF3B0" emissiveIntensity={0.7} />
        </mesh>
      ))}
      {/* Bumper */}
      <RoundedBox args={[0.22, 0.24, BAY_W + 0.04]} radius={0.05} smoothness={2} position={[-0.92, 0.5, 0]}>
        <meshStandardMaterial color={INK} roughness={0.7} />
      </RoundedBox>
      {/* Mirrors */}
      {[-1, 1].map((s) => (
        <group key={`m${s}`} position={[-0.32, 1.85, s * (HALF_W + 0.12)]}>
          <mesh>
            <boxGeometry args={[0.08, 0.34, 0.07]} />
            <meshStandardMaterial color={INK} />
          </mesh>
          <mesh position={[0, -0.02, -s * 0.07]}>
            <boxGeometry args={[0.05, 0.05, 0.14]} />
            <meshStandardMaterial color={INK} />
          </mesh>
        </group>
      ))}
      {/* Steps */}
      {[-1, 1].map((s) => (
        <mesh key={`s${s}`} position={[0.1, 0.48, s * (HALF_W - 0.02)]}>
          <boxGeometry args={[0.5, 0.05, 0.2]} />
          <meshStandardMaterial color={STEEL} metalness={0.4} roughness={0.5} />
        </mesh>
      ))}
      {/* Exhaust stack */}
      <mesh position={[0.98, 1.75, HALF_W - 0.12]}>
        <cylinderGeometry args={[0.055, 0.055, 1.5, 14]} />
        <meshStandardMaterial color={STEEL} metalness={0.7} roughness={0.35} />
      </mesh>
    </group>
  );
}

function CargoFrame() {
  const xs = [-CARGO_HALF_LEN, -CARGO_HALF_LEN / 3, CARGO_HALF_LEN / 3, CARGO_HALF_LEN];
  const postH = CARGO_TOP - FLOOR_Y;
  const midY = FLOOR_Y + postH / 2;
  const L = CARGO_HALF_LEN * 2;
  const beam = (key: string, pos: [number, number, number], size: [number, number, number]) => (
    <mesh key={key} position={pos}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={FRAME} roughness={0.6} />
    </mesh>
  );
  return (
    <group>
      {/* Floor plate and deck divider */}
      <mesh position={[0, FLOOR_Y - 0.03, 0]}>
        <boxGeometry args={[L, 0.06, BAY_W]} />
        <meshStandardMaterial color="#2B2B2B" roughness={0.9} />
      </mesh>
      <mesh position={[0, FLOOR_Y + DECK_H, 0]}>
        <boxGeometry args={[L, 0.04, BAY_W]} />
        <meshStandardMaterial color={FRAME} roughness={0.7} transparent opacity={0.55} />
      </mesh>
      {/* Posts */}
      {xs.flatMap((x) =>
        [-1, 1].map((s) => beam(`p${x}${s}`, [x, midY, s * HALF_W], [0.07, postH, 0.07]))
      )}
      {/* Rails: top, deck, bottom, both sides */}
      {[CARGO_TOP, FLOOR_Y + DECK_H, FLOOR_Y].flatMap((y) =>
        [-1, 1].map((s) => beam(`r${y}${s}`, [0, y, s * HALF_W], [L, 0.06, 0.06]))
      )}
      {/* Roof cross beams */}
      {xs.map((x) => beam(`c${x}`, [x, CARGO_TOP, 0], [0.06, 0.06, BAY_W]))}
      {/* Headboard behind the cab */}
      <mesh position={[-CARGO_HALF_LEN - 0.04, midY, 0]}>
        <boxGeometry args={[0.06, postH, BAY_W]} />
        <meshStandardMaterial color={FRAME} roughness={0.6} transparent opacity={0.9} />
      </mesh>
      {/* Faint side glass so the box reads as a container */}
      {[-1, 1].map((s) => (
        <mesh key={`g${s}`} position={[0, midY, s * (HALF_W + 0.005)]}>
          <boxGeometry args={[L, postH, 0.005]} />
          <meshBasicMaterial color="#FFFFFF" transparent opacity={0.05} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

export function TruckModel() {
  return (
    <group>
      {/* Chassis rails */}
      {[-0.6, 0.6].map((z) => (
        <mesh key={z} position={[-0.7, 0.36, z]}>
          <boxGeometry args={[8.2, 0.16, 0.14]} />
          <meshStandardMaterial color={INK} roughness={0.8} />
        </mesh>
      ))}
      {[-3.6, -1.4, 0.8, 2.6].map((x) => (
        <mesh key={x} position={[x, 0.36, 0]}>
          <boxGeometry args={[0.1, 0.1, 1.3]} />
          <meshStandardMaterial color={INK} />
        </mesh>
      ))}

      <Cab />
      <CargoFrame />

      {/* Fuel tank */}
      <mesh position={[-2.55, 0.42, HALF_W - 0.35]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.24, 0.24, 1.1, 20]} />
        <meshStandardMaterial color={STEEL} metalness={0.6} roughness={0.4} />
      </mesh>

      {/* Wheels: front axle + tandem rear axle */}
      {[-4.05, 1.35, 2.5].flatMap((x) =>
        [-1, 1].map((s) => <Wheel key={`${x}${s}`} x={x} z={s * 1.2} />)
      )}
      {/* Mudguards over the rear tandem */}
      {[-1, 1].map((s) => (
        <mesh key={`mg${s}`} position={[1.92, 0.82, s * 1.2]}>
          <boxGeometry args={[1.7, 0.04, 0.34]} />
          <meshStandardMaterial color={INK} />
        </mesh>
      ))}

      {/* Rear bumper and tail lights */}
      <mesh position={[CARGO_HALF_LEN + 0.28, 0.5, 0]}>
        <boxGeometry args={[0.12, 0.16, BAY_W - 0.1]} />
        <meshStandardMaterial color={INK} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`t${s}`} position={[CARGO_HALF_LEN + 0.04, 0.72, s * (HALF_W - 0.15)]}>
          <boxGeometry args={[0.05, 0.14, 0.2]} />
          <meshStandardMaterial color="#DC2626" emissive="#DC2626" emissiveIntensity={0.6} />
        </mesh>
      ))}
    </group>
  );
}
