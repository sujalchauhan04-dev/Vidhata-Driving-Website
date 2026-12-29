"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { createStage } from "./carScene";

// ---------------------------------------------------------------------------
// Types

type Sim = {
  speed: number; // km/h
  accel: boolean;
  brake: boolean;
  clutch: boolean;
  gear: number;
  stalled: boolean; // engine off
  hand: boolean;
  level: number;
  moved: boolean;
  rpm?: number;
};
type SpeedRef = { current: Sim };

type Props = {
  className?: string;
  lights?: boolean;
  indicator?: boolean;
  horn?: boolean;
  braking?: boolean;
  accelerating?: boolean;
  speedRef?: SpeedRef;
  rpm?: number;
  /** Which way the fallback photo faces (only used when WebGL is unavailable). */
  /** Only used for the photo fallback when WebGL is unavailable. */
  facing?: "left" | "right";
  /** Paint colour of the 3D car, e.g. "#f4f4f5" for white. */
  color?: string;
  onToggleLights?: () => void;
  onToggleIndicator?: () => void;
  onToggleHandbrake?: () => void;
  onHornStart?: () => void;
  onHornEnd?: () => void;
};

// ---------------------------------------------------------------------------
// Sound: everything is synthesised with the Web Audio API (no audio files)

const ENGINE_LAYERS = [900, 2800, 5200]; // rpm each looping sample was built for

export class CarAudio {
  /** One engine cycle (two crank turns, three firings) at the given rpm, with exhaust resonance baked in. */
  static cycle(ctx: AudioContext, rpm: number, seed: number) {
    const sr = ctx.sampleRate;
    const n = Math.round(sr / (rpm / 120));
    const buf = ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    let sd = seed;
    const rnd = () => {
      sd = (sd * 16807) % 2147483647;
      return sd / 2147483647;
    };
    const amps = [1, 0.8, 0.92];
    for (let c = 0; c < 3; c++) {
      const start = Math.round((c * n) / 3 + (rnd() - 0.5) * 0.04 * (n / 3));
      const len = Math.min(n, Math.round(sr * 0.05));
      for (let k = 0; k < len; k++) {
        const tt = k / sr;
        const env = Math.exp(-tt * 170);
        const tone =
          0.9 * Math.sin(2 * Math.PI * 95 * tt) +
          0.6 * Math.sin(2 * Math.PI * 190 * tt + 0.6) +
          0.35 * Math.sin(2 * Math.PI * 380 * tt + 1.1) +
          0.2 * Math.sin(2 * Math.PI * 760 * tt);
        const hiss = (rnd() * 2 - 1) * Math.exp(-tt * 900) * 0.6;
        d[(start + k) % n] += amps[c] * (env * tone + hiss);
      }
    }
    let peak = 0;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
    for (let i = 0; i < n; i++) d[i] = (d[i] / (peak || 1)) * 0.9;
    return buf;
  }

  ctx: AudioContext;
  private master: GainNode;
  private eng: GainNode;
  private engFilter: BiquadFilterNode;
  private layers: { src: AudioBufferSourceNode; gain: GainNode; base: number }[];
  private intakeGain: GainNode;
  private intakeFilter: BiquadFilterNode;
  private windGain: GainNode;
  private windFilter: BiquadFilterNode;
  private hornGain: GainNode;
  private squealGain: GainNode;
  private engineStartAt = 0;

  constructor() {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // Engine: three looping samples of a 3-cylinder firing cycle (idle / mid / high rpm), built in code.
    // Pitch follows rpm through playbackRate and the three layers cross-fade as rpm rises.
    const mix = ctx.createGain();
    this.layers = ENGINE_LAYERS.map((base, i) => {
      const src = ctx.createBufferSource();
      src.buffer = CarAudio.cycle(ctx, base, 31 + i * 7);
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(mix);
      return { src, gain, base };
    });
    const body = ctx.createBiquadFilter();
    body.type = "peaking";
    body.frequency.value = 240;
    body.Q.value = 0.9;
    body.gain.value = 5;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = "lowpass";
    this.engFilter.Q.value = 0.8;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * 2 - 1;
      curve[i] = Math.tanh(x * 1.6);
    }
    shaper.curve = curve;
    this.eng = ctx.createGain();
    this.eng.gain.value = 0;
    mix.connect(body).connect(this.engFilter).connect(shaper).connect(this.eng).connect(this.master);

    // Noise for intake / wind / road
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = "bandpass";
    this.intakeFilter.Q.value = 0.8;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    noise.connect(this.intakeFilter).connect(this.intakeGain).connect(this.master);
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "lowpass";
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(this.windFilter).connect(this.windGain).connect(this.master);

    // Horn: two tones, like a real car horn
    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0;
    const hornLp = ctx.createBiquadFilter();
    hornLp.type = "lowpass";
    hornLp.frequency.value = 2600;
    for (const f of [415, 525]) {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = 0.5;
      o.connect(g).connect(hornLp);
      o.start();
    }
    hornLp.connect(this.hornGain).connect(this.master);

    // Tyre squeal
    const sq = ctx.createOscillator();
    sq.type = "sawtooth";
    sq.frequency.value = 2200;
    const sqBp = ctx.createBiquadFilter();
    sqBp.type = "bandpass";
    sqBp.frequency.value = 2400;
    sqBp.Q.value = 9;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    sq.connect(sqBp).connect(this.squealGain).connect(this.master);

    this.layers.forEach((l) => l.src.start());
    noise.start();
    sq.start();
  }

  resume() {
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  update(s: { rpm: number; thr: number; on: boolean; speed: number; horn: boolean; braking: boolean; active: boolean }) {
    const t = this.ctx.currentTime;
    const r = Math.max(650, s.rpm);
    const ws = this.layers.map((l) => Math.max(0, 1 - Math.abs(Math.log(r / l.base)) / Math.log(3.1)));
    const norm = Math.sqrt(ws.reduce((a, w) => a + w * w, 0)) || 1;
    this.layers.forEach((l, i) => {
      l.src.playbackRate.setTargetAtTime(r / l.base, t, 0.035);
      l.gain.gain.setTargetAtTime(ws[i] / norm, t, 0.05);
    });
    // open the filter with throttle, close it when the foot is off (engine braking is duller)
    this.engFilter.frequency.setTargetAtTime(500 + s.rpm * 0.7 + s.thr * 2600, t, 0.05);
    const running = s.on && t >= this.engineStartAt;
    const vol = running ? 0.22 + 0.5 * s.thr + 0.18 * Math.min(1, s.rpm / 6000) : 0;
    this.eng.gain.setTargetAtTime(vol, t, running ? 0.06 : 0.04);
    this.intakeFilter.frequency.setTargetAtTime(500 + s.thr * 1400, t, 0.08);
    this.intakeGain.gain.setTargetAtTime(running ? 0.01 + 0.07 * s.thr * Math.min(1, s.rpm / 5000) : 0, t, 0.06);
    const sp = Math.min(1, s.speed / 110);
    this.windFilter.frequency.setTargetAtTime(300 + s.speed * 14, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.pow(sp, 1.3) * 0.12, t, 0.1);
    this.hornGain.gain.setTargetAtTime(s.horn ? 0.11 : 0, t, 0.015);
    this.squealGain.gain.setTargetAtTime(s.braking && s.speed > 35 ? Math.min(0.05, ((s.speed - 35) / 75) * 0.05) : 0, t, 0.05);
    this.master.gain.setTargetAtTime(s.active ? 0.9 : 0, t, 0.08);
  }

  /** Short click / tick (indicator, switches). */
  blip(freq: number, dur = 0.025, vol = 0.12, type: OscillatorType = "square") {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Gear lever clunk. */
  clunk() {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
    g.gain.setValueAtTime(0.3, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.15);
  }

  /** Engine stalls / switches off. */
  stall() {
    this.clunk();
    this.engineStartAt = Infinity;
  }

  /** Starter motor: cranks for ~0.65 s, then the engine catches. */
  crank() {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = 52;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.05);
    g.gain.setValueAtTime(0.07, t + 0.55);
    g.gain.linearRampToValueAtTime(0.0001, t + 0.7);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 9;
    const lg = ctx.createGain();
    lg.gain.value = 0.05;
    lfo.connect(lg).connect(g.gain);
    o.connect(lp).connect(g).connect(this.master);
    o.start(t);
    lfo.start(t);
    o.stop(t + 0.75);
    lfo.stop(t + 0.75);
    this.engineStartAt = t + 0.65;
  }

  /** Engine already running when sound is switched on. */
  markRunning() {
    this.engineStartAt = 0;
  }

  dispose() {
    void this.ctx.close();
  }
}

// ---------------------------------------------------------------------------
// Dashboard (driver's view): a tiny pseudo-3D road

const VW = 800;
const VH = 400;
const CX = 400;
const HY = 120; // horizon
const K = 277;
const CAM = 1.3; // camera height in metres
const LOOP_M = 96;

type Item = { X: number; d0: number; kind: "building" | "tree" | "pole"; w: number; h: number; color: string };

function makeItems(): Item[] {
  let seed = 11;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const palette = ["#d6d3d1", "#bfdbfe", "#fde68a", "#fecaca", "#c7d2fe", "#e5e7eb"];
  const out: Item[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++)
      out.push({ X: side * (9 + rnd() * 6), d0: i * (LOOP_M / 10) + rnd() * 3, kind: "building", w: 4 + rnd() * 4, h: 5 + rnd() * 11, color: palette[Math.floor(rnd() * palette.length)] });
    for (let i = 0; i < 12; i++) out.push({ X: side * (5.4 + rnd() * 0.8), d0: i * 8 + rnd() * 2, kind: "tree", w: 2.4, h: 3.4, color: "#3f8f4f" });
    for (let i = 0; i < 6; i++) out.push({ X: side * 4.7, d0: i * 16 + 5, kind: "pole", w: 0.2, h: 6, color: "#6b7280" });
  }
  return out.sort((a, b) => b.d0 - a.d0); // far first
}
const ITEMS = makeItems();

export function projectItem(it: Item, travel: number) {
  const raw = (((it.d0 - travel) % LOOP_M) + LOOP_M) % LOOP_M;
  const d = 2.5 + raw;
  const k = K / d;
  return { raw, d, k, x: CX + it.X * k, y: HY + CAM * k };
}

export function dashPoints(i: number, travel: number) {
  const P = 9;
  const M = 10;
  const span = P * M;
  const raw = (((i * P - travel) % span) + span) % span;
  const d1 = 1.6 + raw;
  const d2 = d1 + 3;
  const y1 = HY + (CAM * K) / d1;
  const y2 = HY + (CAM * K) / d2;
  const w1 = (0.09 * K) / d1;
  const w2 = (0.09 * K) / d2;
  return `${CX - w1},${y1} ${CX + w1},${y1} ${CX + w2},${y2} ${CX - w2},${y2}`;
}

const rad = (d: number) => (d * Math.PI) / 180;

function Gauge({ cx, cy, r, max, step, minor, redFrom, unit }: { cx: number; cy: number; r: number; max: number; step: number; minor: number; redFrom?: number; unit: string }) {
  const ang = (v: number) => rad(135 + (v / max) * 270);
  const parts: React.ReactNode[] = [];
  for (let v = 0; v <= max + 1e-6; v += minor) {
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    const a = ang(v);
    const r1 = r * (major ? 0.8 : 0.88);
    const r2 = r * 0.95;
    const red = redFrom !== undefined && v >= redFrom;
    parts.push(
      <line key={`t${v}`} x1={cx + Math.cos(a) * r1} y1={cy + Math.sin(a) * r1} x2={cx + Math.cos(a) * r2} y2={cy + Math.sin(a) * r2} stroke={red ? "#ef4444" : "#e5e7eb"} strokeWidth={major ? 1.6 : 0.8} />,
    );
    if (major)
      parts.push(
        <text key={`l${v}`} x={cx + Math.cos(a) * r * 0.64} y={cy + Math.sin(a) * r * 0.64} fontSize={r * 0.17} fill={red ? "#fca5a5" : "#e5e7eb"} textAnchor="middle" dominantBaseline="central">
          {v}
        </text>,
      );
  }
  let redArc: React.ReactNode = null;
  if (redFrom !== undefined) {
    const a1 = ang(redFrom);
    const a2 = ang(max);
    const rr = r * 0.97;
    redArc = <path d={`M${cx + Math.cos(a1) * rr} ${cy + Math.sin(a1) * rr} A${rr} ${rr} 0 0 1 ${cx + Math.cos(a2) * rr} ${cy + Math.sin(a2) * rr}`} stroke="#ef4444" strokeWidth="2.5" fill="none" />;
  }
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#08080a" stroke="#3f3f46" strokeWidth="2" />
      <circle cx={cx} cy={cy} r={r * 0.97} fill="none" stroke="#18181b" strokeWidth="1" />
      {redArc}
      {parts}
      <text x={cx} y={cy + r * 0.5} fontSize={r * 0.14} fill="#9ca3af" textAnchor="middle">
        {unit}
      </text>
    </g>
  );
}

const GEAR_POS: Record<string, [number, number]> = { N: [115, 372], "1": [75, 352], "2": [75, 392], "3": [115, 352], "4": [115, 392], "5": [155, 352] };
const SP = { x: 478, y: 294 };
const TC = { x: 322, y: 294 };

// ---------------------------------------------------------------------------

export default function Car3D({
  className = "",
  lights = false,
  indicator = false,
  horn = false,
  braking = false,
  accelerating = false,
  speedRef,
  rpm = 900,
  facing = "left",
  color = "#2f8de4",
  onToggleLights,
  onToggleIndicator,
  onToggleHandbrake,
  onHornStart,
  onHornEnd,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [blink, setBlink] = useState(false);
  const [view, setView] = useState<"exterior" | "dashboard">("exterior");
  const [wiper, setWiper] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [gearTxt, setGearTxt] = useState("N");
  const [handUi, setHandUi] = useState(false);
  const [engineOff, setEngineOff] = useState(false);

  const audioRef = useRef<CarAudio | null>(null);
  const el = useRef<Record<string, Element | null>>({});
  const reg = (k: string) => (n: Element | null) => {
    el.current[k] = n;
  };
  const itemEls = useRef<(SVGGElement | null)[]>([]);
  const dashEls = useRef<(SVGPolygonElement | null)[]>([]);

  const live = useRef({ lights, indicator, horn, braking, accelerating, wiper, soundOn, view, facing, rpmProp: rpm, speedRef });
  live.current = { lights, indicator, horn, braking, accelerating, wiper, soundOn, view, facing, rpmProp: rpm, speedRef };

  const sound = () => (live.current.soundOn ? audioRef.current : null);

  // Indicator blink + tick-tock
  useEffect(() => {
    if (!indicator) {
      setBlink(false);
      return;
    }
    let on = false;
    const id = setInterval(() => {
      on = !on;
      setBlink(on);
      const a = sound();
      if (a) a.blip(on ? 2300 : 1500, 0.014, 0.16);
    }, 350);
    return () => clearInterval(id);
  }, [indicator]);

  // Switch clicks
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    sound()?.blip(900, 0.03, 0.14);
  }, [lights, wiper]);

  // 3D car + street (three.js). Drag to look around; vertical swipes still scroll the page.
  useEffect(() => {
    if (view !== "exterior") return;
    const mount = stageRef.current;
    if (!mount) return;
    try {
      const stage = createStage(
        mount,
        () => {
          const L = live.current;
          const sim = L.speedRef?.current;
          return { speed: sim?.speed ?? 0, lights: L.lights, indicator: L.indicator, horn: L.horn, braking: L.braking, accelerating: L.accelerating, stalled: sim?.stalled ?? false };
        },
        { color },
      );
      setWebglFailed(false);
      return () => stage.dispose();
    } catch {
      setWebglFailed(true);
    }
  }, [view, color]);

  // Main loop: movement, gauges, sound
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let t = 0;
    let travel = 0;
    let visible = true;
    const d = { speed: 0, rpm: 0, thr: 0, pitch: 0, night: 0, wiper: 0, rain: 0 };
    const prev = { init: false, stalled: false, gear: "N", hand: false, trip: "" };
    const prevRaw: number[] = [];
    const set = (k: string, name: string, v: string) => el.current[k]?.setAttribute(name, v);

    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting), { threshold: 0.05 });
    if (rootRef.current) io.observe(rootRef.current);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const L = live.current;
      const audio = audioRef.current;
      if (!visible || document.hidden) {
        audio?.update({ rpm: 900, thr: 0, on: false, speed: 0, horn: false, braking: false, active: false });
        return;
      }
      t += dt;
      const sim = L.speedRef?.current;
      const speed = sim?.speed ?? 0;
      const stalled = sim?.stalled ?? false;
      const rpmNow = stalled ? 0 : sim?.rpm ?? L.rpmProp;
      const gt = !sim || sim.gear === 0 ? "N" : String(sim.gear);
      travel += (speed / 3.6) * dt;

      // events
      if (!prev.init) {
        prev.init = true;
        prev.stalled = stalled;
        prev.gear = gt;
        prev.hand = sim?.hand ?? false;
      }
      if (gt !== prev.gear) {
        prev.gear = gt;
        setGearTxt(gt);
        if (L.soundOn) audio?.clunk();
      }
      if (stalled !== prev.stalled) {
        prev.stalled = stalled;
        setEngineOff(stalled);
        if (L.soundOn) stalled ? audio?.stall() : audio?.crank();
      }
      const hand = sim?.hand ?? false;
      if (hand !== prev.hand) {
        prev.hand = hand;
        setHandUi(hand);
        if (L.soundOn) audio?.blip(320, 0.05, 0.2);
      }

      d.speed += (speed - d.speed) * Math.min(1, dt * 8);
      d.rpm += (rpmNow - d.rpm) * Math.min(1, dt * 8);
      d.thr += ((L.accelerating ? 1 : 0) - d.thr) * Math.min(1, dt * 6);
      d.pitch += ((L.braking && speed > 1 ? -0.9 : L.accelerating && speed > 0.5 ? 0.7 : 0) - d.pitch) * Math.min(1, dt * 5);

      const shake = stalled ? 0 : Math.sin(t * 55) * 0.35;

      if (L.view === "dashboard") {
        // road dashes
        for (let i = 0; i < 10; i++) dashEls.current[i]?.setAttribute("points", dashPoints(i, travel));
        // roadside objects
        for (let i = 0; i < ITEMS.length; i++) {
          const g = itemEls.current[i];
          if (!g) continue;
          const p = projectItem(ITEMS[i], travel);
          if (prevRaw[i] !== undefined && p.raw - prevRaw[i] > 40) g.parentNode?.insertBefore(g, g.parentNode.firstChild);
          prevRaw[i] = p.raw;
          g.setAttribute("transform", `translate(${p.x} ${p.y}) scale(${p.k})`);
          g.setAttribute("opacity", p.d > 70 ? String(Math.max(0, (90 - p.d) / 20)) : "1");
        }
        // camera pitch + engine shake
        set("world", "transform", `translate(0 ${(d.pitch * 5 + shake).toFixed(2)})`);
        set("dashg", "transform", `translate(0 ${(shake * 0.6).toFixed(2)})`);
        // gauges
        set("spNeedle", "transform", `rotate(${(Math.min(d.speed, 160) / 160) * 270} ${SP.x} ${SP.y})`);
        set("rpmNeedle", "transform", `rotate(${(Math.min(d.rpm / 1000, 8) / 8) * 270} ${TC.x} ${TC.y})`);
        // night + headlights
        d.night += ((L.lights ? 1 : 0) - d.night) * Math.min(1, dt * 3);
        set("night", "opacity", (d.night * 0.42).toFixed(3));
        set("beams", "opacity", (d.night * 0.6).toFixed(3));
        // wipers + rain
        d.rain += ((L.wiper ? 1 : 0) - d.rain) * Math.min(1, dt * 3);
        const wTarget = L.wiper ? (Math.sin(t * 3.4) * 0.5 + 0.5) * 92 : 0;
        d.wiper += (wTarget - d.wiper) * Math.min(1, dt * (L.wiper ? 20 : 8));
        set("wipeA", "transform", `rotate(${d.wiper.toFixed(1)} 300 232)`);
        set("wipeB", "transform", `rotate(${d.wiper.toFixed(1)} 520 232)`);
        set("rain", "opacity", (d.rain * 0.55).toFixed(3));
        set("rainPat", "patternTransform", `translate(${(-(t * 90) % 60).toFixed(1)} ${((t * 420) % 80).toFixed(1)})`);
        // steering wheel life
        set("wheel", "transform", `rotate(${(Math.sin(t * 0.7) * 1.1 + (speed > 1 ? Math.sin(t * 2.3) * 0.4 : 0)).toFixed(2)} 400 500)`);
        // trip
        const trip = `TRIP ${(travel / 1000).toFixed(1)} km`;
        if (trip !== prev.trip) {
          prev.trip = trip;
          const n = el.current.trip;
          if (n) n.textContent = trip;
        }
      }

      // sound
      if (audio) {
        audio.update({ rpm: d.rpm || 900, thr: d.thr, on: !stalled, speed, horn: L.horn, braking: L.braking, active: L.soundOn });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  useEffect(
    () => () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    },
    [],
  );

  const toggleSound = () => {
    if (!soundOn) {
      if (!audioRef.current) audioRef.current = new CarAudio();
      audioRef.current.resume();
      if (!(live.current.speedRef?.current.stalled ?? false)) audioRef.current.markRunning();
      audioRef.current.blip(1200, 0.04, 0.15);
      setSoundOn(true);
    } else {
      setSoundOn(false);
    }
  };

  const speed = speedRef?.current?.speed ?? 0;
  const handbrake = handUi || (speedRef?.current?.hand ?? false);
  const arrowOn = indicator && blink;

  const btn = (on: boolean, onClr: string) =>
    `flex w-11 flex-col items-center rounded-lg px-1 py-0.5 text-[8px] font-bold leading-tight transition sm:w-[3.6rem] sm:px-1.5 sm:py-1 sm:text-[9px] ${on ? onClr : "bg-neutral-700 text-neutral-300 hover:bg-neutral-600"}`;

  return (
    <div ref={rootRef} className={`relative overflow-hidden rounded-xl bg-neutral-100 ${className}`}>
      {/* View + sound toggles */}
      <div className="absolute right-2 top-2 z-30 flex gap-1">
        <button onClick={() => setView("exterior")} className={`rounded-lg px-2.5 py-1 text-xs font-semibold shadow-md ${view === "exterior" ? "bg-red-600 text-white" : "bg-white/90 text-neutral-700"}`}>
          3D Car
        </button>
        <button onClick={() => setView("dashboard")} className={`rounded-lg px-2.5 py-1 text-xs font-semibold shadow-md ${view === "dashboard" ? "bg-red-600 text-white" : "bg-white/90 text-neutral-700"}`}>
          Dashboard
        </button>
        <button onClick={toggleSound} aria-pressed={soundOn} className={`rounded-lg px-2.5 py-1 text-xs font-semibold shadow-md ${soundOn ? "bg-green-600 text-white" : "animate-pulse bg-white/90 text-neutral-700"}`}>
          {soundOn ? "🔊 Sound on" : "🔇 Sound off"}
        </button>
      </div>

      {/* Status pills */}
      <div className="absolute left-2 top-2 z-30 flex flex-wrap gap-1">
        {accelerating && <span className="rounded-full bg-green-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">▲ Accel</span>}
        {braking && <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">● Brake</span>}
        {lights && <span className="rounded-full bg-yellow-400 px-2 py-0.5 text-[10px] font-bold text-neutral-900 shadow">Lights</span>}
        {indicator && <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow ${blink ? "bg-orange-500" : "bg-orange-300"}`}>Indicator</span>}
        {wiper && <span className="rounded-full bg-sky-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">Wiper</span>}
        {handbrake && <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-[10px] font-bold text-white shadow">Handbrake</span>}
      </div>

      {view === "exterior" ? (
        /* ===================== OUTSIDE VIEW (3D) ===================== */
        <div className="relative h-full w-full select-none overflow-hidden" style={{ cursor: "grab" }}>
          <div ref={stageRef} className="absolute inset-0" />
          {webglFailed && (
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-sky-200 to-sky-50">
              <div className={`relative h-[80%] w-[88%] ${facing === "right" ? "-scale-x-100" : ""}`}>
                <Image src="/car-front.jpg" alt="Vidhata Driving School car" fill className="object-contain drop-shadow-2xl" sizes="(max-width: 768px) 95vw, 480px" />
              </div>
            </div>
          )}
          <p className="pointer-events-none absolute bottom-2 left-3 z-10 rounded-full bg-white/85 px-3 py-1 text-xs font-semibold text-neutral-700 shadow">Drag to look around</p>
        </div>
      ) : (
        /* ===================== DASHBOARD (driver's view) ===================== */
        <div className="relative h-full w-full overflow-hidden bg-[#0b0b0d]">
          <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" role="img" aria-label="Driver's view with working instrument cluster">
            <defs>
              <linearGradient id="skyg" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#7dd3fc" />
                <stop offset="1" stopColor="#e0f2fe" />
              </linearGradient>
              <linearGradient id="beamg" x1="0" x2="0" y1="1" y2="0">
                <stop offset="0" stopColor="#fde68a" stopOpacity="0.9" />
                <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="dashg" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#26262b" />
                <stop offset="1" stopColor="#101012" />
              </linearGradient>
              <pattern id="rainpat" ref={reg("rainPat")} width="60" height="80" patternUnits="userSpaceOnUse">
                <line x1="10" y1="6" x2="6" y2="26" stroke="#e0f2fe" strokeWidth="1.6" strokeLinecap="round" />
                <line x1="38" y1="40" x2="34" y2="62" stroke="#e0f2fe" strokeWidth="1.2" strokeLinecap="round" />
                <circle cx="50" cy="12" r="2" fill="#e0f2fe" />
                <circle cx="22" cy="58" r="2.4" fill="#e0f2fe" />
              </pattern>
              <clipPath id="screen">
                <rect x="0" y="0" width={VW} height="236" />
              </clipPath>
            </defs>

            {/* the world outside */}
            <g ref={reg("world")} clipPath="url(#screen)">
              <rect x="-40" y="-40" width={VW + 80} height={HY + 40} fill="url(#skyg)" />
              <circle cx="640" cy="64" r="26" fill="#fef9c3" opacity="0.9" />
              <rect x="-40" y={HY} width={VW + 80} height="300" fill="#a3cf93" />
              <polygon points={`${CX},${HY} -354,400 1154,400`} fill="#3a3a3f" />
              <polygon points={`${CX - 0.05},${HY} ${CX + 0.05},${HY} ${CX + 3.4 * 280 / CAM},400 ${CX + 3.2 * 280 / CAM},400`} fill="#f5f5f5" />
              <polygon points={`${CX - 0.05},${HY} ${CX + 0.05},${HY} ${CX - 3.2 * 280 / CAM},400 ${CX - 3.4 * 280 / CAM},400`} fill="#f5f5f5" />
              {[...Array(10)].map((_, i) => (
                <polygon key={i} ref={(n) => { dashEls.current[i] = n; }} points="0,0 0,0 0,0 0,0" fill="#f5f5f5" />
              ))}
              {ITEMS.map((it, i) => (
                <g key={i} ref={(n) => { itemEls.current[i] = n; }}>
                  {it.kind === "building" && (
                    <>
                      <rect x={-it.w / 2} y={-it.h} width={it.w} height={it.h} fill={it.color} />
                      <rect x={-it.w / 2} y={-it.h} width={it.w} height="0.5" fill="#00000022" />
                    </>
                  )}
                  {it.kind === "tree" && (
                    <>
                      <rect x="-0.12" y="-1.5" width="0.24" height="1.5" fill="#78350f" />
                      <circle cx="0" cy="-2.7" r="1.3" fill={it.color} />
                    </>
                  )}
                  {it.kind === "pole" && (
                    <>
                      <rect x="-0.05" y="-6" width="0.1" height="6" fill={it.color} />
                      <rect x={it.X > 0 ? -1.1 : 0} y="-6" width="1.1" height="0.08" fill={it.color} />
                      <circle cx={it.X > 0 ? -1.1 : 1.1} cy="-5.9" r="0.2" fill="#fef9c3" />
                    </>
                  )}
                </g>
              ))}
              {/* headlight beams + evening shade */}
              <g ref={reg("beams")} opacity="0">
                <polygon points="250,240 400,240 420,128 380,128" fill="url(#beamg)" />
                <polygon points="400,240 550,240 420,128 380,128" fill="url(#beamg)" />
              </g>
              <rect ref={reg("night")} x="-40" y="-40" width={VW + 80} height="320" fill="#050a24" opacity="0" />
              {/* rain + wipers */}
              <rect ref={reg("rain")} x="0" y="0" width={VW} height="240" fill="url(#rainpat)" opacity="0" />
              <g ref={reg("wipeA")}>
                <line x1="300" y1="232" x2="110" y2="232" stroke="#0a0a0a" strokeWidth="5" strokeLinecap="round" />
              </g>
              <g ref={reg("wipeB")}>
                <line x1="520" y1="232" x2="360" y2="232" stroke="#0a0a0a" strokeWidth="5" strokeLinecap="round" />
              </g>
            </g>

            {/* car interior */}
            <g ref={reg("dashg")}>
              <polygon points="0,0 70,0 26,236 0,236" fill="#121214" />
              <polygon points={`${VW},0 ${VW - 70},0 ${VW - 26},236 ${VW},236`} fill="#121214" />
              <rect x="0" y="0" width={VW} height="24" fill="#0f0f11" />
              <rect x="350" y="10" width="100" height="32" rx="7" fill="#1b1b1f" />
              <rect x="357" y="15" width="86" height="22" rx="4" fill="#9ec5e8" opacity="0.85" />
              <path d={`M0 238 Q${CX} 214 ${VW} 238 L${VW} ${VH} L0 ${VH} Z`} fill="url(#dashg)" />
              <path d={`M0 238 Q${CX} 214 ${VW} 238`} stroke="#3a3a40" strokeWidth="2" fill="none" />

              {/* centre stack (left, right-hand-drive car) */}
              {[96, 150].map((x) => (
                <g key={x}>
                  <circle cx={x} cy="262" r="18" fill="#0b0b0d" stroke="#34343a" strokeWidth="2" />
                  {[-8, -3, 2, 7].map((o) => (
                    <line key={o} x1={x - 12} y1={262 + o} x2={x + 12} y2={262 + o} stroke="#2a2a30" strokeWidth="1.5" />
                  ))}
                </g>
              ))}
              <rect x="70" y="290" width="110" height="34" rx="5" fill="#08080a" stroke="#2a2a30" />
              <text x="125" y="311" textAnchor="middle" fontSize="12" fill={engineOff ? "#3b82f680" : "#60a5fa"}>
                FM 98.3
              </text>

              {/* gear lever plate */}
              <g stroke="#3a3a40" strokeWidth="4" strokeLinecap="round">
                <line x1="75" y1="352" x2="75" y2="392" />
                <line x1="115" y1="352" x2="115" y2="392" />
                <line x1="155" y1="352" x2="155" y2="392" />
                <line x1="75" y1="372" x2="155" y2="372" />
              </g>
              {Object.entries(GEAR_POS).map(([g, [x, y]]) => (
                <text key={g} x={x} y={y - 12} textAnchor="middle" fontSize="9" fill="#6b7280">
                  {g}
                </text>
              ))}
              <circle cx="0" cy="0" r="9" fill="#ef4444" stroke="#7f1d1d" strokeWidth="2" style={{ transform: `translate(${GEAR_POS[gearTxt][0]}px, ${GEAR_POS[gearTxt][1]}px)`, transition: "transform .22s" }} />

              {/* instrument cluster */}
              <rect x="252" y="246" width="296" height="96" rx="18" fill="#08080a" stroke="#2a2a30" strokeWidth="2" />
              <Gauge cx={TC.x} cy={TC.y} r={42} max={8} step={1} minor={0.5} redFrom={6.5} unit="x1000 rpm" />
              <Gauge cx={SP.x} cy={SP.y} r={42} max={160} step={20} minor={10} unit="km/h" />
              <g ref={reg("rpmNeedle")}>
                <line x1={TC.x} y1={TC.y} x2={TC.x + Math.cos(rad(135)) * 36} y2={TC.y + Math.sin(rad(135)) * 36} stroke="#f97316" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx={TC.x} cy={TC.y} r="4.5" fill="#27272a" stroke="#f97316" />
              </g>
              <g ref={reg("spNeedle")}>
                <line x1={SP.x} y1={SP.y} x2={SP.x + Math.cos(rad(135)) * 36} y2={SP.y + Math.sin(rad(135)) * 36} stroke="#f97316" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx={SP.x} cy={SP.y} r="4.5" fill="#27272a" stroke="#f97316" />
              </g>

              {/* centre display: gear + warning lights */}
              <rect x="366" y="262" width="68" height="64" rx="8" fill="#05080f" stroke="#1f2937" />
              <polygon points="374,272 384,266 384,278" fill={arrowOn ? "#22c55e" : "#14301f"} />
              <polygon points="426,272 416,266 416,278" fill={arrowOn ? "#22c55e" : "#14301f"} />
              <text x="400" y="304" textAnchor="middle" fontSize="30" fontWeight="700" fill={engineOff ? "#52525b" : "#e5e7eb"}>
                {gearTxt}
              </text>
              <circle cx="378" cy="318" r="6" fill="none" stroke={handbrake ? "#ef4444" : "#3f1d1d"} strokeWidth="1.6" />
              <text x="378" y="321" textAnchor="middle" fontSize="8" fontWeight="700" fill={handbrake ? "#ef4444" : "#3f1d1d"}>
                P
              </text>
              <rect x="390" y="312" width="20" height="12" rx="2" fill="none" stroke={engineOff ? "#f59e0b" : "#3d2e0a"} strokeWidth="1.4" />
              <text x="400" y="321" textAnchor="middle" fontSize="6" fontWeight="700" fill={engineOff ? "#f59e0b" : "#3d2e0a"}>
                ENG
              </text>
              <circle cx="422" cy="318" r="5" fill={lights ? "#22c55e" : "#14301f"} />
              <text ref={reg("trip")} x="400" y="337" textAnchor="middle" fontSize="7" fill="#9ca3af">
                TRIP 0.0 km
              </text>

              {/* steering wheel (top of the rim) */}
              <g ref={reg("wheel")}>
                <ellipse cx="400" cy="500" rx="215" ry="140" fill="none" stroke="#0a0a0c" strokeWidth="26" />
                <ellipse cx="400" cy="500" rx="215" ry="140" fill="none" stroke="#26262b" strokeWidth="2" transform="translate(0 -9)" />
              </g>
            </g>
          </svg>

          {/* Controls */}
          <div className="absolute right-1.5 top-10 z-20 flex flex-col gap-0.5 rounded-2xl bg-black/55 p-1 backdrop-blur-md sm:right-2 sm:top-11 sm:gap-1 sm:p-1.5">
            <button onClick={onToggleLights} className={btn(lights, "bg-yellow-400 text-neutral-900 shadow-[0_0_10px_2px_rgba(250,204,21,0.6)]")}>
              <span className="text-xs sm:text-sm">💡</span>Lights
            </button>
            <button onClick={onToggleIndicator} className={btn(indicator, blink ? "bg-orange-500 text-white shadow-[0_0_10px_2px_rgba(249,115,22,0.7)]" : "bg-orange-400 text-white")}>
              <span className="text-xs sm:text-sm">↩</span>Indicator
            </button>
            <button onClick={() => setWiper((v) => !v)} className={btn(wiper, "bg-sky-500 text-white shadow-[0_0_10px_2px_rgba(14,165,233,0.6)]")}>
              <span className="text-xs sm:text-sm">🌧️</span>Wiper
            </button>
            <button onClick={onToggleHandbrake} className={btn(handbrake, "bg-red-600 text-white shadow-[0_0_10px_2px_rgba(220,38,38,0.6)]")}>
              <span className="text-xs sm:text-sm">🅿</span>Handbrake
            </button>
            <button onPointerDown={onHornStart} onPointerUp={onHornEnd} onPointerLeave={onHornEnd} onPointerCancel={onHornEnd} className={`touch-none ${btn(horn, "bg-red-500 text-white shadow-[0_0_10px_2px_rgba(239,68,68,0.7)]")}`}>
              <span className="text-xs sm:text-sm">📢</span>Horn
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
