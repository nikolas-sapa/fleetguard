"use client";

import { useEffect, useMemo, useRef } from "react";
import BoatGlyph from "@/components/boat-glyph";
import { useReducedMotion } from "@/components/use-reduced-motion";
import type { Machine, MachineStatus } from "@/lib/fleet/types";

function money(value: number, digits = 6) {
  return `$${value.toFixed(digits)}`;
}

function toneFor(status: MachineStatus): "bright" | "soft" | "faint" {
  if (status === "running") return "bright";
  if (status === "starting" || status === "stopping") return "soft";
  return "faint";
}

function DitheredWater() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let webglAttached = false;

    const startCanvasFallback = () => {
      let target = canvas;
      let inserted = false;
      if (webglAttached) {
        target = document.createElement("canvas");
        target.className = canvas.className;
        target.setAttribute("aria-hidden", "true");
        canvas.insertAdjacentElement("afterend", target);
        canvas.style.display = "none";
        inserted = true;
      }
      target.dataset.waterRenderer = "canvas2d";

      const context = target.getContext("2d");
      if (!context) {
        return () => {
          if (inserted) target.remove();
        };
      }

      let frame = 0;
      let lastFrameAt = 0;
      let width = 0;
      let height = 0;

      const hash = (x: number, y: number) => {
        const noise = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        return noise - Math.floor(noise);
      };

      const draw = (time: number) => {
        context.clearRect(0, 0, width, height);
        const gradient = context.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, "#101a3f");
        gradient.addColorStop(0.42, "#0f1634");
        gradient.addColorStop(1, "#111d49");
        context.fillStyle = gradient;
        context.fillRect(0, 0, width, height);

        const gap = 9;
        const horizon = height * 0.18;
        for (let y = horizon; y < height; y += gap) {
          const depth = (y - horizon) / Math.max(1, height - horizon);
          for (let x = 0; x < width; x += gap) {
            const grain = hash(x, y);
            const clump = hash(Math.floor(x / 45), Math.floor(y / 27));
            const waveA = Math.sin(x * 0.017 + time * 0.00052 + y * 0.033);
            const waveB = Math.sin(x * 0.031 - time * 0.00031 + y * 0.012);
            const energy = waveA * 0.66 + waveB * 0.34;
            const band = Math.sin(y * 0.108 + waveA * 1.35 + time * 0.00038);
            const density = 0.08 + depth * 0.18 + clump * 0.08 + energy * 0.045 + (band > 0.82 ? 0.08 : 0);
            const offsetX = Math.round(waveB * 3);
            const offsetY = Math.round(waveA * 3);
            if (grain < density) {
              context.fillStyle = energy > 0.44 ? "rgba(74, 104, 205, 0.58)" : "rgba(38, 63, 169, 0.44)";
              context.fillRect(x + offsetX, y + offsetY, 2, 1);
            }
            if (energy > 0.82 && grain < 0.2) {
              context.fillStyle = "rgba(194, 201, 230, 0.34)";
              context.fillRect(x + offsetX, y + offsetY, 3, 1);
            }
          }
        }

        for (let y = horizon + 22; y < height; y += 37) {
          const wave = Math.sin(y * 0.04 + time * 0.00042);
          for (let x = -20; x < width; x += 74) {
            const drift = Math.round(Math.sin(x * 0.025 + time * 0.00036 + y * 0.02) * 12);
            const alpha = 0.1 + Math.max(0, wave) * 0.08;
            context.fillStyle = `rgba(194, 201, 230, ${alpha})`;
            context.fillRect(x + drift, y + Math.round(wave * 4), 28, 1);
          }
        }
      };

      const resize = () => {
        const rect = target.getBoundingClientRect();
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        width = Math.max(1, rect.width);
        height = Math.max(1, rect.height);
        target.width = Math.floor(width * ratio);
        target.height = Math.floor(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        draw(reducedMotion ? 3200 : performance.now());
      };

      const tick = (time: number) => {
        if (time - lastFrameAt > 140) {
          draw(time);
          lastFrameAt = time;
        }
        frame = window.requestAnimationFrame(tick);
      };

      resize();
      window.addEventListener("resize", resize);
      if (!reducedMotion) frame = window.requestAnimationFrame(tick);

      return () => {
        window.removeEventListener("resize", resize);
        window.cancelAnimationFrame(frame);
        if (inserted) {
          target.remove();
          canvas.style.display = "";
        }
      };
    };

    const gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return startCanvasFallback();
    webglAttached = true;

    const vertexSource = "attribute vec2 aPosition;void main(){gl_Position=vec4(aPosition,0.0,1.0);}";
    const fragmentSource = `
precision mediump float;
uniform vec2 uResolution;
uniform float uTime;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
void main(){
  vec2 uv=gl_FragCoord.xy/uResolution;
  vec2 drift=vec2(uTime*5.0,sin(uTime*0.28)*2.0);
  vec2 cell=floor((gl_FragCoord.xy+drift)/4.0);
  float waveA=sin(cell.x*0.11+uTime*0.52+cell.y*0.21);
  float waveB=sin(cell.x*0.19-uTime*0.31+cell.y*0.08);
  float energy=waveA*0.66+waveB*0.34;
  float grain=hash(cell);
  float clump=hash(floor(cell/vec2(7.0,5.0)));
  float depth=1.0-uv.y;
  float band=step(0.82,sin((uv.y*17.0+waveA*0.32+uTime*0.18)*3.14159));
  float density=0.10+depth*0.18+clump*0.10+energy*0.05+band*0.08;
  float ink=step(grain,density);
  float bright=step(0.82,energy)*step(grain,0.2);
  float scan=step(0.975,sin((uv.y*42.0+waveA*0.28)*3.14159));
  vec3 top=vec3(0.063,0.102,0.247);
  vec3 deep=vec3(0.058,0.086,0.204);
  vec3 floorBlue=vec3(0.067,0.114,0.286);
  vec3 tide=vec3(0.290,0.408,0.804);
  vec3 pale=vec3(0.759,0.788,0.902);
  vec3 base=mix(top,deep,smoothstep(0.0,0.38,uv.y));
  base=mix(base,floorBlue,smoothstep(0.42,1.0,depth));
  vec3 color=mix(base,tide,ink*(0.34+depth*0.18));
  color=mix(color,pale,bright*0.32+scan*0.06*ink+band*0.025);
  gl_FragColor=vec4(color,1.0);
}`;

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vertexShader = compile(gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = compile(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    if (!vertexShader || !fragmentShader || !program) return startCanvasFallback();

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return startCanvasFallback();

    canvas.dataset.waterRenderer = "webgl";

    const position = gl.getAttribLocation(program, "aPosition");
    const resolutionUniform = gl.getUniformLocation(program, "uResolution");
    const timeUniform = gl.getUniformLocation(program, "uTime");
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(program);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    let frame = 0;
    let lastFrameAt = 0;

    const render = (time: number) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.uniform2f(resolutionUniform, canvas.width, canvas.height);
      gl.uniform1f(timeUniform, time / 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(rect.width * ratio));
      canvas.height = Math.max(1, Math.floor(rect.height * ratio));
      render(reducedMotion ? 3200 : performance.now());
    };

    const tick = (time: number) => {
      if (time - lastFrameAt > 140) {
        render(time);
        lastFrameAt = time;
      }
      frame = window.requestAnimationFrame(tick);
    };

    resize();
    window.addEventListener("resize", resize);
    if (!reducedMotion) frame = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("resize", resize);
      window.cancelAnimationFrame(frame);
      gl.deleteProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      gl.deleteBuffer(buffer);
    };
  }, [reducedMotion]);

  return <canvas ref={canvasRef} className="ocean-canvas" data-water-renderer="pending" aria-hidden="true" />;
}

export function MachineOcean({ machines }: { machines: Machine[] }) {
  const featured = useMemo(() => machines.find((machine) => machine.status === "running") ?? machines.find((machine) => machine.status === "starting") ?? machines[0], [machines]);
  const berthSlots = useMemo(() => Array.from({ length: 8 }, (_, index) => machines[index] ?? null), [machines]);
  const strips = machines.slice(0, 9);
  const hiddenCount = Math.max(0, machines.length - strips.length);

  return (
    <section className="machine-ocean" aria-labelledby="machine-ocean-title">
      <DitheredWater />
      <div className="ocean-content">
        <div className="ocean-header">
          <div>
            <div className="kicker">machine ocean · live state, not decoration</div>
            <h2 id="machine-ocean-title" className="ocean-title">
              {machines.length === 0 ? "calm water" : machines.every((machine) => machine.status === "stopped") ? "the tide is out" : "the fleet is visible"}
            </h2>
          </div>
          <div className="ocean-meta number">
            {machines.length} tracked
            <br />
            {machines.filter((machine) => machine.status === "running").length} running · {machines.filter((machine) => machine.rogue).length} rogue
            <br />
            provider-backed lifecycle
          </div>
        </div>

        <div className="berth-field" aria-label="numbered berth lanes for admitted machines">
          {berthSlots.map((machine, index) => (
            <div className={`berth-slot ${machine ? "occupied" : "vacant"}`} key={machine?.id ?? `vacant-${index}`} title={machine ? `${machine.id} · ${machine.status}` : `berth ${index + 1} vacant`}>
              <span className="berth-index">b{String(index + 1).padStart(2, "0")}</span>
              <span className="berth-boat">
                {machine ? (
                  <span className="boat-motion">
                    <BoatGlyph size={3} pixel={7} tone={toneFor(machine.status)} />
                  </span>
                ) : (
                  <span className="berth-vacancy" aria-hidden="true" />
                )}
              </span>
              <span className={`berth-state state-square ${machine?.status ?? "vacant"}`} aria-hidden="true" />
            </div>
          ))}
        </div>

        <div className="ocean-body">
          {machines.length === 0 ? (
            <div className="machine-empty">
              <div className="empty-patrol" aria-hidden="true">
                <div className="patrol-craft">
                  <span className="patrol-wake" />
                  <BoatGlyph size={5} pixel={7} tone="soft" />
                </div>
              </div>
              <div className="machine-empty-copy">
                <span>calm water. no machines admitted yet.</span>
                <span>run a bounded fleet or simulate the broken loop.</span>
              </div>
            </div>
          ) : (
            <>
              <div className="feature-machine">
                <div className="feature-boat-wrap boat-motion">
                  <BoatGlyph size={6} pixel={7} tone={featured ? toneFor(featured.status) : "soft"} />
                </div>
                {featured ? (
                  <>
                    <div className="feature-machine-id number">{featured.id}</div>
                    <div className="feature-machine-meta number">
                      {featured.status} · ttl {featured.ttlSeconds}s
                      <br />
                      {money(featured.costAccrued)} accrued
                      <br />
                      {featured.rogue ? "rogue workload · containment required" : "ordinary workload"}
                    </div>
                  </>
                ) : null}
              </div>

              <div className="machine-strips" aria-label="machine lifecycle strips">
                {strips.map((machine) => (
                  <div className="machine-strip number" key={machine.id}>
                    <span className={`state-square ${machine.status}`} aria-hidden="true" />
                    <span className="id">{machine.id}</span>
                    <span className={`state-${machine.status}`}>{machine.status}</span>
                    <span>ttl {machine.ttlSeconds}s</span>
                    <span className="optional">{money(machine.costAccrued)}</span>
                    <span className="optional">{machine.rogue ? "rogue yes" : machine.stopReason ?? "in ledger"}</span>
                  </div>
                ))}
                {hiddenCount > 0 ? <div className="machine-overflow">+{hiddenCount} additional machines kept in the machine ledger</div> : null}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="ocean-footer">
        <span className="tide-ascii" aria-hidden="true">~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~ ~~~~</span>
        <span>stepped pixel motion · reduced motion freezes water, never the state</span>
      </div>
    </section>
  );
}
