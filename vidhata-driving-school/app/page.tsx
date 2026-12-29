"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import {
  motion,
  AnimatePresence,
  animate,
  useInView,
  useMotionValue,
  useReducedMotion,
  useAnimationFrame,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import Image from "next/image";
import Car3D from "./Car3D";
import { Phone, MapPin, Car, Check, Menu, X, Lightbulb } from "lucide-react";

// ---------------------------------------------------------------------------
// Data

const INCLUDED = [
  "15 days course",
  "10 km driving every day",
  "Highway driving",
  "Traffic driving",
  "Parking practice",
  "Complete car knowledge (controls, maintenance, safety)",
];

const STEPS = [
  { n: "01", title: "Book your slot", desc: "Call or WhatsApp to pick a timing that works around your day." },
  { n: "02", title: "Learn with L-plates", desc: "Practice on quiet roads first, then move to real traffic conditions." },
  { n: "03", title: "RTO test prep", desc: "Mock tests and reversing, parking, and signal practice before your exam." },
  { n: "04", title: "Get licensed", desc: "Walk into your RTO test ready, and drive on your own." },
];

const WHY = [
  "RTO-recognized driving school",
  "Certified instructor, Rajesh Chauhan",
  "Dual-control car for safe learning",
  "Flexible morning and evening slots",
];

const STATS = [
  { to: 15, label: "days course" },
  { to: 10, label: "km driving every day" },
  { to: 150, label: "km total behind the wheel" },
];

type ControlId = "headlight" | "indicator" | "horn" | "clutch" | "brake" | "accelerator" | "handbrake";

const CONTROLS: { id: ControlId; label: string; title: string; text: string; tip: string }[] = [
  {
    id: "headlight",
    label: "Headlight",
    title: "Headlights",
    text: "Switch on headlights at night, in rain, in fog and inside tunnels. Use low beam in the city and when a vehicle comes from the front. Use high beam only on dark, empty roads.",
    tip: "Dip your high beam when another vehicle comes towards you.",
  },
  {
    id: "indicator",
    label: "Indicator",
    title: "Indicators",
    text: "Indicators tell other drivers where you are going. Switch on the indicator before you turn or change lane, then switch it off after the turn.",
    tip: "Indicate early, check the mirror, then turn.",
  },
  {
    id: "horn",
    label: "Horn",
    title: "Horn",
    text: "Use short, gentle beeps to warn others, for example at a blind turn. Do not use the horn in silent zones like hospitals and schools.",
    tip: "The horn is for warning, not for showing anger.",
  },
  {
    id: "clutch",
    label: "Clutch",
    title: "Clutch (left pedal)",
    text: "Press the clutch fully before you change gear, and also when you start or stop the car. Release it slowly, not suddenly.",
    tip: "Slow release of the clutch means a smooth start.",
  },
  {
    id: "brake",
    label: "Brake",
    title: "Brake (middle pedal)",
    text: "Press the brake smoothly to slow down. When you brake, the red brake lights glow so the driver behind you knows you are slowing.",
    tip: "Keep a safe distance so you can always brake in time.",
  },
  {
    id: "accelerator",
    label: "Accelerator",
    title: "Accelerator (right pedal)",
    text: "Press the accelerator gently to increase speed, and lift your foot to slow down. Pressing it suddenly wastes fuel and is unsafe.",
    tip: "Smooth foot, smooth drive.",
  },
  {
    id: "handbrake",
    label: "Handbrake",
    title: "Handbrake",
    text: "Pull the handbrake up every time you park, mainly on a slope. Release it fully before you start driving.",
    tip: "Driving with the handbrake on can damage the brakes.",
  },
];

const EASE = [0.22, 1, 0.36, 1] as const;

// ---------------------------------------------------------------------------
// Animation helpers

function SplitText({ text, className, delay = 0 }: { text: string; className?: string; delay?: number }) {
  const words = text.split(" ");
  let i = 0;
  return (
    <span className={className} aria-label={text}>
      {words.map((word, wi) => (
        <Fragment key={wi}>
          {wi > 0 && " "}
          <span aria-hidden className="inline-block whitespace-nowrap">
            {word.split("").map((ch, ci) => {
              const idx = i++;
              return (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={{ opacity: 0, y: "0.6em", rotateX: -60 }}
                  animate={{ opacity: 1, y: 0, rotateX: 0 }}
                  transition={{ duration: 0.55, delay: delay + idx * 0.035, ease: EASE }}
                >
                  {ch}
                </motion.span>
              );
            })}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

function Reveal({
  children,
  className,
  delay = 0,
  y = 28,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      transition={{ duration: 0.65, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotion();
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      setVal(to);
      return;
    }
    const c = animate(0, to, { duration: 1.8, ease: "easeOut", onUpdate: (v) => setVal(Math.round(v)) });
    return () => c.stop();
  }, [inView, to, reduce]);
  return <span ref={ref}>{val}</span>;
}

function Tilt3D({ children, max = 10, className }: { children: React.ReactNode; max?: number; className?: string }) {
  const reduce = useReducedMotion();
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, { stiffness: 150, damping: 15 });
  const sry = useSpring(ry, { stiffness: 150, damping: 15 });
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (reduce) return;
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * max * 2);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * max * 2);
  }
  function onLeave() {
    rx.set(0);
    ry.set(0);
  }
  return (
    <div style={{ perspective: 1000 }} className={className} onPointerMove={onMove} onPointerLeave={onLeave}>
      <motion.div style={{ rotateX: srx, rotateY: sry, transformStyle: "preserve-3d" }}>{children}</motion.div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Interactive "Drive the WagonR" simulator

// index 0 = neutral
const MAX_SPEED = [0, 25, 45, 65, 85, 110];
const MIN_SPEED = [0, 0, 10, 22, 35, 48];
const ACCEL = [0, 12, 10, 8, 6, 5];
const GEAR_POS: Record<number, { x: number; y: number }> = {
  0: { x: 90, y: 60 },
  1: { x: 30, y: 25 },
  2: { x: 30, y: 95 },
  3: { x: 90, y: 25 },
  4: { x: 90, y: 95 },
  5: { x: 150, y: 25 },
};
const GEAR_GUIDE = [
  { g: 1, use: "Starting and very slow driving" },
  { g: 2, use: "Slow turns and heavy traffic" },
  { g: 3, use: "Normal city roads" },
  { g: 4, use: "Faster roads" },
  { g: 5, use: "Highway cruising" },
];

function GearShifter({ gear, onPick }: { gear: number; onPick: (g: number) => void }) {
  return (
    <svg viewBox="0 0 180 120" className="mx-auto w-full max-w-[16rem]" role="group" aria-label="Gear lever">
      <g stroke="#d4d4d4" strokeWidth="6" strokeLinecap="round">
        <line x1="30" y1="25" x2="30" y2="95" />
        <line x1="90" y1="25" x2="90" y2="95" />
        <line x1="150" y1="25" x2="150" y2="95" />
        <line x1="30" y1="60" x2="150" y2="60" />
      </g>
      {[1, 2, 3, 4, 5, 0].map((g) => (
        <g key={g} onClick={() => onPick(g)} style={{ cursor: "pointer" }}>
          <circle cx={GEAR_POS[g].x} cy={GEAR_POS[g].y} r="17" fill="#fff" stroke="#a3a3a3" strokeWidth="2" />
          <text x={GEAR_POS[g].x} y={GEAR_POS[g].y + 5} textAnchor="middle" fontSize="15" fontWeight="700" fill="#404040">
            {g === 0 ? "N" : g}
          </text>
        </g>
      ))}
      <circle cx="150" cy="95" r="13" fill="#f5f5f5" stroke="#d4d4d4" strokeWidth="2" />
      <text x="150" y="99" textAnchor="middle" fontSize="12" fontWeight="700" fill="#a3a3a3">R</text>
      <motion.circle
        r="11"
        fill="#dc2626"
        style={{ pointerEvents: "none" }}
        initial={false}
        animate={{ cx: GEAR_POS[gear].x, cy: GEAR_POS[gear].y }}
        transition={{ type: "spring", stiffness: 300, damping: 22 }}
      />
    </svg>
  );
}

function PedalButton({
  label,
  sub,
  pressed,
  onClick,
  tall,
}: {
  label: string;
  sub: string;
  pressed: boolean;
  onClick: () => void;
  tall?: boolean;
}) {
  return (
    <motion.button
      onClick={onClick}
      aria-pressed={pressed}
      animate={{ y: pressed ? 8 : 0 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
      className={`flex select-none flex-col items-center justify-end rounded-2xl border-b-8 px-2 pb-3 text-center ${
        tall ? "h-32" : "h-28"
      } ${
        pressed
          ? "border-red-800 bg-red-600 text-white shadow-inner"
          : "border-neutral-400 bg-neutral-200 text-neutral-900 hover:bg-neutral-300"
      }`}
    >
      <span className="text-base font-bold">{label}</span>
      <span className={`text-xs ${pressed ? "text-red-100" : "text-neutral-600"}`}>{pressed ? "Pressed" : sub}</span>
    </motion.button>
  );
}

function LearnCar() {
  const ref = useRef<HTMLElement>(null);
  const inView = useInView(ref, { amount: 0.15 });

  const [accel, setAccel] = useState(false);
  const [brake, setBrake] = useState(false);
  const [clutch, setClutch] = useState(false);
  const [gear, setGear] = useState(0);
  const [stalled, setStalled] = useState(false);
  const [hand, setHand] = useState(false);
  const [lights, setLights] = useState(false);
  const [indicator, setIndicator] = useState(false);
  const [horn, setHorn] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [speedText, setSpeedText] = useState(0);
  const [hint, setHint] = useState("");
  const [info, setInfo] = useState<ControlId>("clutch");

  // Mirror of the inputs for the animation loop
  const s = useRef({ accel, brake, clutch, gear, stalled, hand, speed: 0, level: 0, moved: false, rpm: 900 });
  s.current.accel = accel;
  s.current.brake = brake;
  s.current.clutch = clutch;
  s.current.gear = gear;
  s.current.stalled = stalled;
  s.current.hand = hand;

  const rpmMV = useMotionValue(900);
  const clutchMV = useMotionValue(0);
  const rpmScale = useTransform(rpmMV, [0, 6000], [0, 1]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  useAnimationFrame((_, delta) => {
    if (!inView) return;
    const dt = Math.min(delta, 50) / 1000;
    const c = s.current;

    c.level = c.clutch ? Math.min(1, c.level + dt * 6) : Math.max(0, c.level - dt * 1.1);
    clutchMV.set(c.level);
    const engage = c.level <= 0.15 ? 1 : c.level >= 0.6 ? 0 : (0.6 - c.level) / 0.45;
    const g = c.gear;
    let speed = c.speed;

    if (!c.stalled && g > 0 && !c.hand && engage > 0) {
      if (c.accel && speed < MAX_SPEED[g]) speed += ACCEL[g] * engage * dt;
      else if (speed > MAX_SPEED[g]) speed -= 14 * engage * dt;
      else if (!c.accel) speed -= 3 * engage * dt;
    }
    if (c.stalled && g > 0 && engage > 0.5) speed -= 10 * dt;
    speed -= 1.2 * dt;
    if (c.brake) speed -= 30 * dt;
    if (c.hand) speed -= 22 * dt;
    speed = Math.max(0, speed);

    const doStall = (msg: string) => {
      c.stalled = true;
      c.moved = false;
      setStalled(true);
      setNotice(msg);
    };
    if (!c.stalled && g > 0 && engage > 0.9) {
      if (c.accel && g >= 2 && speed < MIN_SPEED[g]) doStall("Engine stalled! Speed was too low for this gear. Use a lower gear.");
      else if (c.moved && speed < 2) doStall("Engine stalled! Press the clutch before the car stops.");
    }
    if (speed > 8) c.moved = true;
    if (speed < 2 && (g === 0 || engage < 0.5)) c.moved = false;
    c.speed = speed;

    let rpm: number;
    if (c.stalled) rpm = 0;
    else if (g > 0 && engage > 0.5) rpm = 900 + (speed / MAX_SPEED[g]) * 4600;
    else rpm = c.accel ? 4500 : 900;
    c.rpm = rpm;
    rpmMV.set(rpmMV.get() + (rpm - rpmMV.get()) * Math.min(1, dt * 6));


    const sp = Math.round(speed);
    setSpeedText((p) => (p === sp ? p : sp));

    let h = "Tip: keep a safe speed, and shift up one gear at a time.";
    if (c.stalled) h = "Engine is off. Press the clutch, then tap Start engine.";
    else if (c.hand && g > 0 && c.accel) h = "Release the handbrake first.";
    else if (g > 0 && c.accel && g < 5 && rpm > 4300) h = "Engine is revving high. Press the clutch and shift up.";
    else if (g === 0 && speed < 1) h = c.level > 0.7 ? "Now tap gear 1." : "Step 1: tap Clutch to press it. Step 2: tap gear 1.";
    else if (g === 1 && speed < 1) h = c.level > 0.7 ? (c.accel ? "Now tap Clutch again to release it slowly." : "Now tap Accelerator.") : "Press the Accelerator to move the car.";
    else if (c.brake && speed > 5 && engage > 0.9) h = "Tap Clutch while braking, or the engine will stall.";
    else if (!c.accel && !c.brake && speed > 3) h = "You are coasting. Tap Brake to slow down, and press the clutch before the car stops.";
    setHint((p) => (p === h ? p : h));
  });

  const pickGear = (g: number) => {
    if (g === gear) return;
    if (s.current.level < 0.7) {
      setNotice("Grrr! Press the clutch fully before you change gear.");
      return;
    }
    setGear(g);
  };
  const startEngine = () => {
    if (s.current.level < 0.7 && gear !== 0) {
      setNotice("Press the clutch (or select N) before starting the engine.");
      return;
    }
    s.current.stalled = false;
    setStalled(false);
    setNotice("Engine started.");
  };
  const stopEngine = () => {
    s.current.stalled = true;
    s.current.moved = false;
    setStalled(true);
    setNotice("Engine switched off. When parking: brake, clutch, N, handbrake, then engine off.");
  };
  const toggleAccel = () => {
    setInfo("accelerator");
    if (!accel) {
      setAccel(true);
      setBrake(false);
    } else setAccel(false);
  };
  const toggleBrake = () => {
    setInfo("brake");
    if (!brake) {
      setBrake(true);
      setAccel(false);
    } else setBrake(false);
  };
  const toggleClutch = () => {
    setInfo("clutch");
    setClutch((v) => !v);
  };

  const gearLabel = gear === 0 ? "N" : String(gear);
  const card = CONTROLS.find((c) => c.id === info)!;
  const extras: { id: ControlId; label: string; on: boolean }[] = [
    { id: "headlight", label: "Headlight", on: lights },
    { id: "indicator", label: "Indicator", on: indicator },
    { id: "handbrake", label: "Handbrake", on: hand },
  ];

  return (
    <section id="learn" ref={ref} className="bg-neutral-50 py-16">
      <div className="mx-auto max-w-5xl px-6">
        <Reveal>
          <h2 className="text-3xl font-bold sm:text-4xl">Drive the WagonR</h2>
          <p className="mt-2 max-w-xl text-base text-neutral-700">
            Try it yourself. Press the clutch, select 1st gear, press the accelerator and drive. Go up to 5th gear.
          </p>
        </Reveal>

        <div className="mt-8 grid gap-6 lg:grid-cols-5">
          {/* Left: scene + status + coach */}
          <div className="lg:col-span-3">
            <div className="rounded-2xl border border-neutral-200 bg-white p-3 shadow-sm sm:p-4">
              <div className="relative h-64 overflow-hidden rounded-xl bg-sky-50 sm:h-80">
                <Car3D
                  className="h-full w-full"
                  lights={lights}
                  indicator={indicator}
                  horn={horn}
                  braking={brake}
                  accelerating={accel}
                  speedRef={s}
                  onToggleLights={() => {
                    setInfo("headlight");
                    setLights((v) => !v);
                  }}
                  onToggleIndicator={() => {
                    setInfo("indicator");
                    setIndicator((v) => !v);
                  }}
                  onToggleHandbrake={() => {
                    setInfo("handbrake");
                    setHand((v) => !v);
                  }}
                  onHornStart={() => {
                    setInfo("horn");
                    setHorn(true);
                  }}
                  onHornEnd={() => setHorn(false)}
                />
              </div>

              <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-neutral-50 p-3">
                  <div className="text-sm font-semibold uppercase tracking-wide text-neutral-600">Speed</div>
                  <div className="text-3xl font-bold text-neutral-900">
                    {speedText}
                    <span className="text-base text-neutral-600"> km/h</span>
                  </div>
                </div>
                <div className="rounded-xl bg-neutral-50 p-3">
                  <div className="text-sm font-semibold uppercase tracking-wide text-neutral-600">Gear</div>
                  <div className="text-3xl font-bold text-red-600">{gearLabel}</div>
                </div>
                <div className="rounded-xl bg-neutral-50 p-3">
                  <div className="text-sm font-semibold uppercase tracking-wide text-neutral-600">Engine</div>
                  <div className={`text-3xl font-bold ${stalled ? "text-red-600" : "text-green-600"}`}>{stalled ? "OFF" : "ON"}</div>
                </div>
              </div>
              <div className="mt-3">
                <div className="mb-1 flex justify-between text-sm font-semibold text-neutral-600">
                  <span>Engine revs</span>
                  <span>{stalled ? "Stalled" : "Shift up when the bar is full"}</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-neutral-200">
                  <motion.div style={{ scaleX: rpmScale }} className="h-full origin-left rounded-full bg-gradient-to-r from-green-500 via-yellow-400 to-red-600" />
                </div>
              </div>
            </div>

            <div
              className={`mt-4 rounded-2xl border p-4 text-base ${
                notice ? "border-red-300 bg-red-50 text-red-800" : "border-neutral-200 bg-white text-neutral-800"
              }`}
              aria-live="polite"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-start gap-2">
                  <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  {notice ?? hint}
                </p>
                <button
                  onClick={stalled ? startEngine : stopEngine}
                  className={`rounded-lg px-4 py-2 text-base font-semibold text-white ${
                    stalled ? "bg-green-600 hover:bg-green-500" : "bg-neutral-800 hover:bg-neutral-700"
                  }`}
                >
                  {stalled ? "Start engine" : "Stop engine"}
                </button>
              </div>
            </div>

            <div className="mt-4 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
              <h3 className="text-xl font-bold text-neutral-900">Which gear when?</h3>
              <p className="mt-1 text-sm text-neutral-600">Speed range for each gear in this simulator.</p>
              <div className="mt-4 flex flex-col gap-3">
                {GEAR_GUIDE.map((row) => {
                  const lo = MIN_SPEED[row.g];
                  const hi = MAX_SPEED[row.g];
                  const act = gear === row.g;
                  return (
                    <div
                      key={row.g}
                      className={`rounded-xl border p-3 ${act ? "border-red-300 bg-red-50" : "border-neutral-200 bg-neutral-50"}`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-bold ${
                              act ? "bg-red-600 text-white" : "bg-neutral-200 text-neutral-800"
                            }`}
                          >
                            {row.g}
                          </span>
                          <span className="text-base text-neutral-800">{row.use}</span>
                        </div>
                        <span className="shrink-0 text-sm font-semibold text-neutral-700">
                          {lo}–{hi} km/h
                        </span>
                      </div>
                      <div className="relative mt-3 h-2 rounded-full bg-neutral-200">
                        <div
                          className={`absolute h-2 rounded-full ${act ? "bg-red-500" : "bg-neutral-400"}`}
                          style={{ left: `${(lo / 110) * 100}%`, width: `${((hi - lo) / 110) * 100}%` }}
                        />
                        <div
                          className="absolute -top-1 h-4 w-1 rounded bg-neutral-900"
                          style={{ left: `${Math.min(100, (speedText / 110) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 rounded-lg bg-neutral-100 p-3 text-base text-neutral-800">
                <strong>To park:</strong> brake, press the clutch, select N, pull the handbrake, then stop the engine.
              </p>
            </div>
          </div>

          {/* Right: controls */}
          <div className="flex flex-col gap-4 lg:col-span-2">
            <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="mb-3 text-sm font-semibold uppercase tracking-wide text-neutral-600">Pedals (tap to press, tap again to release)</p>
              <div className="grid grid-cols-3 items-end gap-3">
                <PedalButton label="Clutch" sub="Left" pressed={clutch} onClick={toggleClutch} />
                <PedalButton label="Brake" sub="Middle" pressed={brake} onClick={toggleBrake} />
                <PedalButton label="Accelerator" sub="Right" pressed={accel} onClick={toggleAccel} tall />
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-neutral-200" aria-hidden>
                <motion.div style={{ scaleX: clutchMV }} className="h-full origin-left rounded-full bg-red-600" />
              </div>
              <p className="mt-1 text-sm text-neutral-600">Clutch pedal depth. It releases slowly, like a real clutch.</p>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-600">Gear lever (5 gears)</p>
              <GearShifter
                gear={gear}
                onPick={(g) => {
                  setInfo("clutch");
                  pickGear(g);
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {extras.map((e) => (
                <motion.button
                  key={e.id}
                  whileTap={{ scale: 0.95 }}
                  aria-pressed={e.on}
                  onClick={() => {
                    setInfo(e.id);
                    if (e.id === "headlight") setLights((v) => !v);
                    if (e.id === "indicator") setIndicator((v) => !v);
                    if (e.id === "handbrake") setHand((v) => !v);
                  }}
                  className={`rounded-xl border px-4 py-3 text-base font-semibold ${
                    e.on ? "border-red-600 bg-red-600 text-white" : "border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100"
                  }`}
                >
                  {e.label}
                </motion.button>
              ))}
              <motion.button
                whileTap={{ scale: 0.95 }}
                aria-pressed={horn}
                onPointerDown={() => {
                  setInfo("horn");
                  setHorn(true);
                }}
                onPointerUp={() => setHorn(false)}
                onPointerLeave={() => setHorn(false)}
                onPointerCancel={() => setHorn(false)}
                className={`touch-none select-none rounded-xl border px-4 py-3 text-base font-semibold ${
                  horn ? "border-red-600 bg-red-600 text-white" : "border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-100"
                }`}
              >
                Horn (hold)
              </motion.button>
            </div>

            <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
              <AnimatePresence mode="wait">
                <motion.div
                  key={card.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.2 }}
                >
                  <h3 className="text-xl font-bold text-neutral-900">{card.title}</h3>
                  <p className="mt-2 text-base leading-relaxed text-neutral-700">{card.text}</p>
                  <p className="mt-3 rounded-lg bg-red-50 p-3 text-base text-red-700">{card.tip}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

export default function DrivingSchool() {
  const [menuOpen, setMenuOpen] = useState(false);

  const { scrollYProgress: pageP } = useScroll();
  const barScale = useSpring(pageP, { stiffness: 120, damping: 25 });

  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroP } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const heroY = useTransform(heroP, [0, 1], [0, 90]);
  const heroScale = useTransform(heroP, [0, 1], [1, 1.12]);
  const heroTextY = useTransform(heroP, [0, 1], [0, -30]);

  const instRef = useRef<HTMLElement>(null);
  const { scrollYProgress: instP } = useScroll({ target: instRef, offset: ["start end", "end start"] });
  const instRotate = useTransform(instP, [0, 0.4], [-40, 0]);
  const instX = useTransform(instP, [0, 0.4], [-60, 0]);
  const instOpacity = useTransform(instP, [0, 0.25], [0, 1]);
  const instImgY = useTransform(instP, [0, 1], [-25, 25]);

  return (
    <main className="min-h-screen overflow-x-clip bg-white text-neutral-900">
      {/* Scroll progress bar */}
      <motion.div style={{ scaleX: barScale }} className="fixed inset-x-0 top-0 z-[60] h-1 origin-left bg-red-600" />

      {/* Floating WhatsApp */}
      <motion.a
        href="https://wa.me/919898748020"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ delay: 2, type: "spring" }}
        className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-green-500 px-5 py-3 text-base font-semibold text-white shadow-xl"
      >
        <span className="absolute inset-0 -z-10 animate-ping rounded-full bg-green-400 opacity-60" />
        WhatsApp
      </motion.a>

      {/* Nav */}
      <motion.header
        initial={{ y: -60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: EASE }}
        className="sticky top-0 z-50 border-b border-neutral-200 bg-white/90 backdrop-blur"
      >
        <nav className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <span className="text-xl font-bold tracking-tight">
            Vidhata <span className="text-red-500">Driving School</span>
          </span>
          <div className="hidden items-center gap-8 text-base text-neutral-700 sm:flex">
            <a href="#learn" className="hover:text-neutral-950">Drive the car</a>
            <a href="#courses" className="hover:text-neutral-950">Course</a>
            <a href="#steps" className="hover:text-neutral-950">How it works</a>
            <a href="#contact" className="hover:text-neutral-950">Contact</a>
            <a href="tel:+919898748020" className="rounded-md bg-red-600 px-4 py-2 font-medium text-white transition hover:bg-red-500">
              Call now
            </a>
          </div>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="text-neutral-700 sm:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </nav>
        {menuOpen && (
          <div className="flex flex-col gap-1 border-t border-neutral-200 px-6 py-4 text-base text-neutral-700 sm:hidden">
            <a href="#learn" onClick={() => setMenuOpen(false)} className="rounded-md px-2 py-2 hover:bg-neutral-100">Drive the car</a>
            <a href="#courses" onClick={() => setMenuOpen(false)} className="rounded-md px-2 py-2 hover:bg-neutral-100">Course</a>
            <a href="#steps" onClick={() => setMenuOpen(false)} className="rounded-md px-2 py-2 hover:bg-neutral-100">How it works</a>
            <a href="#contact" onClick={() => setMenuOpen(false)} className="rounded-md px-2 py-2 hover:bg-neutral-100">Contact</a>
            <a href="tel:+919898748020" className="mt-2 rounded-md bg-red-600 px-4 py-2 text-center font-medium text-white">Call now</a>
          </div>
        )}
      </motion.header>

      {/* Hero */}
      <section ref={heroRef} className="relative overflow-hidden">
        <motion.div
          animate={{ x: [0, 60, 0], y: [0, 40, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -left-24 top-10 -z-10 h-80 w-80 rounded-full bg-red-200/60 blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -50, 0], y: [0, -30, 0] }}
          transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -right-20 bottom-0 -z-10 h-96 w-96 rounded-full bg-orange-100 blur-3xl"
        />
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 py-16 sm:py-24 md:grid-cols-2">
          <motion.div style={{ y: heroTextY }}>
            <motion.span
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1 text-sm text-neutral-700"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
              </span>
              Now taking new students · RTO-recognized · Porbandar
            </motion.span>
            <h1 className="mt-6 text-4xl font-bold leading-tight sm:text-6xl">
              <SplitText text="Learn to drive," delay={0.2} />
              <br />
              <SplitText text="the right way." delay={0.7} className="text-red-600" />
            </h1>
            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 1.3 }}
              className="mt-4 max-w-md text-neutral-700"
            >
              Vidhata Motor Driving School is an RTO-recognized school that trains new drivers on real roads with a
              dual-control car, patient instruction, and RTO test prep — taught by Rajesh Chauhan.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 1.5 }}
              className="mt-8 flex flex-wrap gap-3"
            >
              <motion.a
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.97 }}
                href="tel:+919898748020"
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-3 text-base font-semibold text-white transition hover:bg-red-500"
              >
                <Phone className="h-4 w-4" />
                9898748020
              </motion.a>
              <motion.a
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.97 }}
                href="https://wa.me/919898748020"
                className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-5 py-3 text-base font-semibold text-neutral-800 transition hover:bg-neutral-100"
              >
                WhatsApp us
              </motion.a>
            </motion.div>
          </motion.div>

          <motion.div style={{ y: heroY }}>
            <motion.div
              initial={{ opacity: 0, x: 60, rotateY: -25 }}
              animate={{ opacity: 1, x: 0, rotateY: 0 }}
              transition={{ duration: 0.9, delay: 0.3, ease: EASE }}
              style={{ transformPerspective: 1000 }}
            >
              <Tilt3D max={9}>
                <div className="relative" style={{ transformStyle: "preserve-3d" }}>
                  <div className="overflow-hidden rounded-2xl border border-neutral-200 shadow-2xl">
                    <motion.div style={{ scale: heroScale }}>
                      <Image
                        src="/car-front.jpg"
                        alt="Vidhata Driving School training car"
                        width={1040}
                        height={780}
                        className="h-full w-full object-cover"
                        priority
                      />
                    </motion.div>
                  </div>
                  <motion.div
                    animate={{ y: [0, -8, 0] }}
                    transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
                    style={{ transform: "translateZ(50px)" }}
                    className="absolute -bottom-4 left-4 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-lg"
                  >
                    RTO-recognized
                  </motion.div>
                </div>
              </Tilt3D>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* Stats */}
      <section className="mx-auto max-w-5xl px-6 py-16">
        <motion.div
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.4 }}
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.15 } } }}
          className="grid gap-4 sm:grid-cols-3"
        >
          {STATS.map((s) => (
            <motion.div
              key={s.label}
              variants={{ hidden: { opacity: 0, y: 24, scale: 0.95 }, show: { opacity: 1, y: 0, scale: 1 } }}
              whileHover={{ y: -4 }}
              className="rounded-2xl border border-neutral-200 bg-neutral-50 p-6 text-center"
            >
              <div className="text-5xl font-bold text-red-600">
                <CountUp to={s.to} />
              </div>
              <p className="mt-2 text-base text-neutral-700">{s.label}</p>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* Interactive car controls */}
      <LearnCar />

      {/* Course */}
      <section id="courses" className="mx-auto max-w-5xl px-6 py-16">
        <Reveal className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-red-600/15 text-red-500">
            <Car className="h-5 w-5" />
          </span>
          <h2 className="text-3xl font-bold sm:text-4xl">Four-wheeler course</h2>
        </Reveal>
        <Reveal delay={0.1}>
          <p className="mt-3 max-w-xl text-base text-neutral-700">
            RTO-recognized car training: 15 days, 10 km of driving every day, in a dual-control hatchback.
          </p>
        </Reveal>
        <motion.div
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.2 }}
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}
          className="mt-8 grid gap-4 sm:grid-cols-2"
        >
          {[...INCLUDED, ...WHY].map((item, i) => (
            <motion.div
              key={item + i}
              variants={{ hidden: { opacity: 0, x: i % 2 ? 30 : -30 }, show: { opacity: 1, x: 0 } }}
              whileHover={{ y: -3 }}
              className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-600/15 text-red-500">
                <Check className="h-4 w-4" />
              </span>
              <span className="text-base text-neutral-700">{item}</span>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* Steps */}
      <section id="steps" className="mx-auto max-w-5xl px-6 py-16">
        <Reveal>
          <h2 className="text-3xl font-bold sm:text-4xl">From first lesson to licensed</h2>
        </Reveal>
        <motion.div
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.2 }}
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.15 } } }}
          className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
        >
          {STEPS.map((step) => (
            <motion.div
              key={step.n}
              variants={{ hidden: { opacity: 0, y: 40, rotateX: -30 }, show: { opacity: 1, y: 0, rotateX: 0 } }}
              transition={{ duration: 0.6, ease: EASE }}
              whileHover={{ y: -6 }}
              style={{ transformPerspective: 800 }}
              className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm"
            >
              <span className="text-5xl font-bold text-red-600/30">{step.n}</span>
              <h3 className="mt-2 text-lg font-semibold text-neutral-900">{step.title}</h3>
              <p className="mt-2 text-base leading-relaxed text-neutral-700">{step.desc}</p>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* Instructor + car */}
      <section ref={instRef} className="mx-auto grid max-w-5xl items-center gap-10 px-6 py-16 md:grid-cols-2">
        <motion.div style={{ rotateY: instRotate, x: instX, opacity: instOpacity, transformPerspective: 1000 }}>
          <Tilt3D max={8}>
            <div className="overflow-hidden rounded-2xl border border-neutral-200 shadow-2xl">
              <motion.div style={{ y: instImgY, scale: 1.15 }}>
                <Image
                  src="/car-back.jpg"
                  alt="Vidhata Driving School car with L-plates"
                  width={900}
                  height={1000}
                  className="h-full w-full object-cover"
                />
              </motion.div>
            </div>
          </Tilt3D>
        </motion.div>
        <div>
          <Reveal>
            <h2 className="text-3xl font-bold sm:text-4xl">Trained by Rajesh Chauhan</h2>
          </Reveal>
          <Reveal delay={0.15}>
            <p className="mt-3 text-neutral-700">
              Every lesson is one-on-one, on a Maruti Suzuki WagonR fitted with L-plates and dual controls — so
              you&apos;re never learning alone, and never at risk.
            </p>
          </Reveal>
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="mx-auto max-w-5xl px-6 py-16">
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.7, ease: EASE }}
          className="relative overflow-hidden rounded-3xl bg-neutral-900 p-10 text-center text-white sm:p-14"
        >
          <motion.div
            animate={{ scale: [1, 1.3, 1], opacity: [0.35, 0.6, 0.35] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
            className="absolute left-1/2 top-1/2 h-96 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-600 blur-3xl"
          />
          <div className="relative">
            <h2 className="text-3xl font-bold sm:text-4xl">Ready to start driving?</h2>
            <p className="mx-auto mt-3 max-w-md text-base text-neutral-200">
              Call or WhatsApp Rajesh Chauhan to book your first lesson.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <motion.a
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.97 }}
                href="tel:+919898748020"
                className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3 text-base font-semibold text-red-600"
              >
                <Phone className="h-4 w-4" />
                9898748020
              </motion.a>
              <span className="inline-flex items-center gap-2 rounded-lg border border-white/40 px-6 py-3 text-base text-white">
                <MapPin className="h-4 w-4" />
                Porbandar, Gujarat
              </span>
            </div>
          </div>
        </motion.div>
        <p className="mt-10 text-center text-sm text-neutral-600">Vidhata Motor Driving School — Porbandar.</p>
      </section>
    </main>
  );
}
