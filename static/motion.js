/**
 * Spring physics, CSS linear() curve generator, and reduced-motion-safe WAAPI helper.
 * Preserves pure GPU transforms (60/120fps) and 240Hz sub-stepped spring integration.
 */

const SPRING_SAMPLES = 64;
const STILL_PROPERTIES = new Set([
  'opacity',
  'filter',
  'backgroundColor',
  'color',
  'boxShadow',
  'offset',
  'easing',
  'composite',
]);
const REDUCED_MAX_DURATION_MS = 220;

export function springCurve(durationSeconds, bounce = 0) {
  const dampingRatio = 1 - bounce;
  const omega = dampingRatio >= 1
    ? 9.23 / durationSeconds
    : 6.9 / (dampingRatio * durationSeconds);

  const values = [];
  for (let i = 0; i <= SPRING_SAMPLES; i += 1) {
    const t = (i / SPRING_SAMPLES) * durationSeconds;
    let displacement;
    if (dampingRatio >= 1) {
      displacement = (1 + omega * t) * Math.exp(-omega * t);
    } else {
      const omegaD = omega * Math.sqrt(1 - dampingRatio * dampingRatio);
      const decay = Math.exp(-dampingRatio * omega * t);
      displacement = decay * (
        Math.cos(omegaD * t)
        + (dampingRatio / Math.sqrt(1 - dampingRatio * dampingRatio)) * Math.sin(omegaD * t)
      );
    }
    values.push(1 - displacement);
  }
  values[0] = 0;
  values[SPRING_SAMPLES] = 1;
  return `linear(${values.map((v) => v.toFixed(4)).join(', ')})`;
}

const supportsLinearEasing = typeof CSS !== 'undefined'
  && typeof CSS.supports === 'function'
  && CSS.supports('transition-timing-function', 'linear(0, 1)');

export const SPRING = {
  standard: supportsLinearEasing ? springCurve(0.55) : 'cubic-bezier(0.22, 1, 0.36, 1)',
  slow: supportsLinearEasing ? springCurve(0.75) : 'cubic-bezier(0.22, 1, 0.36, 1)',
  pop: supportsLinearEasing ? springCurve(0.5, 0.3) : 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  card: supportsLinearEasing ? springCurve(0.6, 0.12) : 'cubic-bezier(0.3, 1.25, 0.5, 1)',
};

export const ACCELERATE = 'cubic-bezier(0.4, 0, 1, 1)';

const reducedQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null;

export function isMotionReduced() {
  return reducedQuery ? reducedQuery.matches : false;
}

function syncMotionAttribute() {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.motion = isMotionReduced() ? 'reduced' : 'full';
}

let motionInstalled = false;

export function installMotion() {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--spring', SPRING.standard);
  root.style.setProperty('--spring-slow', SPRING.slow);
  root.style.setProperty('--pop', SPRING.pop);
  root.style.setProperty('--spring-card', SPRING.card);
  root.style.setProperty('--accelerate', ACCELERATE);
  syncMotionAttribute();

  if (!motionInstalled && reducedQuery) {
    motionInstalled = true;
    const onChange = () => syncMotionAttribute();
    if (typeof reducedQuery.addEventListener === 'function') {
      reducedQuery.addEventListener('change', onChange);
    } else if (typeof reducedQuery.addListener === 'function') {
      reducedQuery.addListener(onChange);
    }
  }
}

function stripMotion(keyframes) {
  const still = [];
  for (const frame of keyframes) {
    const kept = {};
    for (const key of Object.keys(frame)) {
      if (STILL_PROPERTIES.has(key)) kept[key] = frame[key];
    }
    still.push(kept);
  }
  return still;
}

function stillFallback(keyframes) {
  const still = stripMotion(keyframes);
  const firstOpacity = still[0]?.opacity;
  const lastOpacity = still[still.length - 1]?.opacity;
  const hasOpacity = firstOpacity !== undefined || lastOpacity !== undefined;
  const hasAnyProperty = still.some((frame) => Object.keys(frame).length > 0);
  if (hasOpacity || hasAnyProperty) return still;
  return [{ opacity: 0 }, { opacity: 1 }];
}

export function animate(target, keyframes, options) {
  if (!target || typeof target.animate !== 'function') return null;
  if (!isMotionReduced()) {
    return target.animate(keyframes, options);
  }
  const duration = Math.min(options.duration ?? 200, REDUCED_MAX_DURATION_MS);
  const delay = Math.min(options.delay ?? 0, 120);
  return target.animate(stillFallback(keyframes), {
    duration,
    delay,
    easing: 'ease-out',
    fill: options.fill,
  });
}

export function settled(animation) {
  if (!animation || !animation.finished) return Promise.resolve();
  return animation.finished.then(
    () => undefined,
    () => undefined,
  );
}

/**
 * 240Hz sub-stepped damped harmonic oscillator for frame-rate-independent springs.
 * Frame-rate independent across 60Hz, 120Hz, and variable refresh displays.
 */
export class DampedSpring {
  constructor(initialValue = 0, stiffness = 360, dampingRatio = 0.88) {
    this.value = initialValue;
    this.velocity = 0;
    this.target = initialValue;
    this.stiffness = stiffness;
    this.dampingRatio = dampingRatio;
  }

  setTarget(target) {
    this.target = target;
  }

  snap(value) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  step(deltaSeconds) {
    const dt = Math.min(Math.max(deltaSeconds, 0), 0.05);
    if (dt === 0) return this.value;
    const damping = 2 * this.dampingRatio * Math.sqrt(this.stiffness);
    const subSteps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const subDt = dt / subSteps;

    for (let i = 0; i < subSteps; i += 1) {
      const displacement = this.value - this.target;
      const acceleration = -this.stiffness * displacement - damping * this.velocity;
      this.velocity += acceleration * subDt;
      this.value += this.velocity * subDt;
    }
    return this.value;
  }

  isAtRest(tolerance = 0.001) {
    return (
      Math.abs(this.value - this.target) < tolerance
      && Math.abs(this.velocity) < tolerance
    );
  }
}
