// Types for the parts of vantagekit-three.js (v0.8.2) the portal calls.
import type * as THREE from "three";
import type CameraControls from "camera-controls";

export interface VantageOptions {
  THREE: typeof THREE;
  CameraControls: typeof CameraControls;
  camera: THREE.PerspectiveCamera;
  dom?: HTMLElement;
  modes?: ("orbit" | "fly")[];
  origin?: { lon: number; lat: number };
  axes?: string;
  metersPerUnit?: number;
  exaggeration?: number | (() => number);
  mouse?: "rotate-left" | "pan-left";
  pan?: "screen" | "ground";
  minDistance?: number;
  maxDistance?: number;
  maxPolarAngle?: number;
  keys?: boolean | "focus";
  gamepad?: boolean;
  pad?: "map" | "object";
  link?: boolean | { app?: { read?: (params: URLSearchParams) => void; write?: (params: URLSearchParams) => void } };
}

export declare class Vantage extends EventTarget {
  controls: CameraControls;
  readonly mode: "orbit" | "fly";
  readonly pivot: "free" | "fixed";
  setPivot(mode: "free" | "fixed", options?: { emit?: boolean }): void;
  update(dt: number): boolean;
  setLookAt(eye: THREE.Vector3 | number[], target: THREE.Vector3 | number[], animate?: boolean): Promise<void>;
  placePivot(point: THREE.Vector3 | number[], options?: { animate?: boolean; center?: boolean }): Promise<void>;
  fitBox(box: THREE.Box3, options?: { bearingDeg?: number; elevationDeg?: number; factor?: number; animate?: boolean }): unknown;
  saveHome(): void;
  home(animate?: boolean): void;
  rescaleVertical(prev: number, next: number, anchorY: number): number;
  view(): Record<string, number>;
  readLink(search?: string): unknown;
  applyLink(animate?: boolean): boolean;
  writeLink(): boolean;
  dispose(): void;
}

export declare function createVantage(options: VantageOptions): Vantage;
