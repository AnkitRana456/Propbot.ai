import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

interface SpinOptions {
  /** Starting angle in degrees. */
  initial?: number;
  /** Degrees added per frame while idle. */
  speed?: number;
  /** How far the camera looks down on the scene, in degrees. */
  tilt?: number;
  /** Whether to turn by itself (false when off screen, paused or reduced motion). */
  running: boolean;
  /** Max hover yaw in degrees (default: 32) */
  hoverYawMax?: number;
  /** Max hover pitch in degrees (default: 12) */
  hoverPitchMax?: number;
}

/**
 * Turns a 3D stage: slowly on its own, fluidly on mouse hover & scroll parallax,
 * or by calling rotate(). The angle is written straight to the element (no React render
 * per frame) and published as --ry and --tilt so billboards can face the viewer.
 */
export function useSpin(
  stage: RefObject<HTMLElement | null>,
  {
    initial = -30,
    speed = 0.16,
    tilt = 19,
    running,
    hoverYawMax = 32,
    hoverPitchMax = 12,
  }: SpinOptions,
) {
  const baseAngle = useRef(initial);
  const drag = useRef<{ x: number; a: number; moved: number } | null>(null);
  const boost = useRef(0);

  // Scroll tracking
  const targetScrollAngle = useRef(0);
  const currentScrollAngle = useRef(0);

  // Hover parallax tracking
  const targetHoverYaw = useRef(0);
  const targetHoverPitch = useRef(0);
  const currentHoverYaw = useRef(0);
  const currentHoverPitch = useRef(0);

  const apply = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const finalAngle = baseAngle.current + currentScrollAngle.current + currentHoverYaw.current;
    const finalTilt = tilt + currentHoverPitch.current;

    el.style.transform = `rotateX(${-finalTilt}deg) rotateY(${finalAngle}deg)`;
    el.style.setProperty('--ry', `${finalAngle}deg`);
    el.style.setProperty('--tilt', `${finalTilt}deg`);
  }, [stage, tilt]);

  useEffect(() => {
    apply();
  }, [apply]);

  // Window scroll reaction: rotate scene smoothly with scroll progress
  useEffect(() => {
    const onScroll = () => {
      // 0.22 degrees per pixel scrolled gives a very pleasing perspective glide
      targetScrollAngle.current = window.scrollY * 0.22;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Main animation frame loop
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      if (!drag.current) {
        baseAngle.current += speed + boost.current;
        boost.current = boost.current > 0.02 ? boost.current * 0.93 : 0;
      }

      // Smooth lerp for scroll rotation
      currentScrollAngle.current += (targetScrollAngle.current - currentScrollAngle.current) * 0.08;

      // Smooth lerp for hover parallax (exponential smoothing)
      currentHoverYaw.current += (targetHoverYaw.current - currentHoverYaw.current) * 0.08;
      currentHoverPitch.current += (targetHoverPitch.current - currentHoverPitch.current) * 0.08;

      apply();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running, speed, apply]);

  const rotate = useCallback(
    (deg: number) => {
      baseAngle.current += deg;
      apply();
    },
    [apply],
  );

  /** A short extra spin, for when something is clicked. */
  const spinUp = useCallback((v = 4) => {
    boost.current = v;
  }, []);

  /** Pointer handlers for hover parallax and optional dragging */
  const bind = useCallback(
    (onTap?: (e: ReactPointerEvent) => void) => ({
      onPointerEnter: (e: ReactPointerEvent) => {
        const el = e.currentTarget as HTMLElement;
        const rect = el.getBoundingClientRect();
        const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
        targetHoverYaw.current = nx * hoverYawMax;
        targetHoverPitch.current = -ny * hoverPitchMax;
      },
      onPointerMove: (e: ReactPointerEvent) => {
        const el = e.currentTarget as HTMLElement;
        const rect = el.getBoundingClientRect();
        const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));

        targetHoverYaw.current = nx * hoverYawMax;
        targetHoverPitch.current = -ny * hoverPitchMax;

        // If user is holding pointer to drag
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        d.moved = Math.max(d.moved, Math.abs(dx));
        if (d.moved > 4) {
          baseAngle.current = d.a + dx * 0.45;
          apply();
        }
      },
      onPointerLeave: () => {
        targetHoverYaw.current = 0;
        targetHoverPitch.current = 0;
        drag.current = null;
      },
      onPointerDown: (e: ReactPointerEvent) => {
        drag.current = { x: e.clientX, a: baseAngle.current, moved: 0 };
        try {
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        } catch {
          /* noop */
        }
      },
      onPointerUp: (e: ReactPointerEvent) => {
        const d = drag.current;
        drag.current = null;
        if (d && d.moved <= 4) onTap?.(e);
      },
      onPointerCancel: () => {
        drag.current = null;
        targetHoverYaw.current = 0;
        targetHoverPitch.current = 0;
      },
    }),
    [apply, hoverYawMax, hoverPitchMax],
  );

  return { angle: baseAngle, rotate, spinUp, bind, apply };
}
