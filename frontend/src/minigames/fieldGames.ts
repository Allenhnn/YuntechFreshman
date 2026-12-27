import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Vector3,
  type Scene,
} from 'three';
import type { ResourceTracker } from '../core/resources';
import { actions, gameStore, type SportHud } from '../state/store';
import { FX, successFx } from '../ui/fx';
import { moundAt } from '../campus/mound';
import type { FieldSite, Frame } from '../campus/sportsArea';
import type { SportsGames } from './sportsGames';

/**
 * Track-and-field and baseball mini-games on the sports ground (使用者 2026-12-15：跳遠、丟鉛球、棒球場的小遊戲).
 * All third person, against 阿凱, in the same style as the ball games (sportsGames.ts):
 *  - 跳遠: watch from beside the runway. Space starts the run; press Space again at the take-off board
 *    (past it is a foul, early wastes distance); in the slow-motion that follows a meter swings — Space
 *    sets the take-off angle (best about 20°). Three jumps, the best counts.
 *  - 鉛球: stand in the circle, aim with the mouse (look down the sector), hold Space for power and let
 *    go. Outside the sector lines is a foul. Three throws, the best counts.
 *  - 棒球打擊: at home plate, 阿凱 pitches from the mound; press Space to swing as the ball reaches the
 *    plate. Early pulls to left field, late goes to right; a sweet swing clears the fence. Ten pitches.
 */
export interface FieldSites {
  longJump: (FieldSite & { pitLen: number; runup: number }) | null;
  shotPut: FieldSite | null;
  baseball: (FieldSite & { home: Frame; fence: [number, number][] }) | null;
}

const G = 9.8;
const RIVAL = '阿凱';
const BEST_KEY = 'yfm.fieldBest.v1';
const TITLES = { longjump: '🏃 跳遠', shotput: '🥎 鉛球', baseball: '⚾ 棒球打擊' } as const;
type Kind = keyof typeof TITLES;
const GUIDE_DOTS = 30;
const SECTOR = 0.305; // half-angle of the shot put sector (rad)

const swing = (t: number, period: number): number => {
  const u = (t / period) % 2;
  return u < 1 ? u : 2 - u;
};
function loadBest(): Record<Kind, number> {
  try {
    return { longjump: 0, shotput: 0, baseball: 0, ...(JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}') as Partial<Record<Kind, number>>) };
  } catch {
    return { longjump: 0, shotput: 0, baseball: 0 };
  }
}
function saveBest(b: Record<Kind, number>): void {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* private mode */ }
}
/** World → local of a frame (local +x = (cos yaw, −sin yaw), +z = (sin yaw, cos yaw)). */
const toLocal = (f: Frame, x: number, z: number): [number, number] => {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), dx = x - f.cx, dz = z - f.cz;
  return [dx * c - dz * s, dx * s + dz * c];
};
const toWorld = (f: Frame, x: number, z: number): [number, number] => {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.cx + x * c + z * s, f.cz - x * s + z * c];
};

export function createFieldGames(scene: Scene, tracker: ResourceTracker, sites: FieldSites): SportsGames {
  const best = loadBest();
  const mat = (color: number, rough = 0.6, metal = 0): MeshStandardMaterial => tracker.material(new MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  const skin = mat(0xf1d2b0, 0.7), dark = mat(0x222428, 0.7);
  /** A simple figure (feet at the group origin, facing +z). */
  const figure = (shirt: number): Group => {
    const g = new Group();
    const body = new Mesh(tracker.geometry(new BoxGeometry(0.45, 0.7, 0.28)), mat(shirt)); body.position.y = 1.15;
    const head = new Mesh(tracker.geometry(new SphereGeometry(0.16, 12, 10)), skin); head.position.y = 1.65;
    const legs = new Mesh(tracker.geometry(new BoxGeometry(0.4, 0.8, 0.24)), dark); legs.position.y = 0.4;
    const arms = new Mesh(tracker.geometry(new BoxGeometry(0.9, 0.12, 0.12)), mat(shirt)); arms.position.y = 1.35;
    g.add(body, head, legs, arms);
    for (const m of [body, head, legs, arms]) m.castShadow = true;
    g.visible = false;
    scene.add(g);
    return g;
  };
  const runner = figure(0x1f8f4a); // you (the long jumper)
  const pitcher = figure(0x2b78c9); // 阿凱
  const ball = (color: number, r: number, rough = 0.5, metal = 0): Mesh => {
    const m = new Mesh(tracker.geometry(new SphereGeometry(r, 16, 12)), mat(color, rough, metal));
    m.castShadow = true;
    m.visible = false;
    scene.add(m);
    return m;
  };
  const shot = ball(0x6b6e72, 0.16, 0.35, 0.8);
  const bball = ball(0xf6f4ee, 0.09, 0.6);
  const bat = new Mesh(tracker.geometry(new CylinderGeometry(0.035, 0.055, 0.95, 8).translate(0, 0.47, 0)), mat(0xb98a4e, 0.5));
  bat.visible = false;
  scene.add(bat);
  // Landing marks: a sand dent for the long jump, a little red flag for the shot.
  const dent = new Mesh(tracker.geometry(new CircleGeometry(0.35, 16).rotateX(-Math.PI / 2)), tracker.material(new MeshBasicMaterial({ color: 0x9a7a4c })));
  dent.visible = false;
  scene.add(dent);
  const flag = new Group();
  {
    const pole = new Mesh(tracker.geometry(new CylinderGeometry(0.02, 0.02, 1.1, 6).translate(0, 0.55, 0)), mat(0xf2f2ee));
    const cloth = new Mesh(tracker.geometry(new PlaneGeometry(0.35, 0.24).translate(0.18, 0.95, 0)), tracker.material(new MeshBasicMaterial({ color: 0xe23b3b, side: 2 })));
    flag.add(pole, cloth);
  }
  flag.visible = false;
  scene.add(flag);
  // Dotted guide for the shot.
  const guide = new InstancedMesh(tracker.geometry(new SphereGeometry(0.08, 8, 6)), tracker.material(new MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.9, depthTest: false })), GUIDE_DOTS);
  guide.frustumCulled = false;
  guide.renderOrder = 10;
  guide.visible = false;
  scene.add(guide);
  const dotM = new Matrix4();
  const drawGuide = (p: Vector3, v: Vector3): void => {
    const q = p.clone(), w = v.clone();
    let n = 0;
    for (let i = 0; i < GUIDE_DOTS; i++) {
      for (let k = 0; k < 4; k++) { w.y -= G * 0.02; q.addScaledVector(w, 0.02); }
      if (q.y < 0.05) break;
      dotM.makeScale(1, 1, 1).setPosition(q);
      guide.setMatrixAt(i, dotM);
      n++;
    }
    guide.count = n;
    guide.instanceMatrix.needsUpdate = true;
    guide.visible = true;
  };

  // --- State -----------------------------------------------------------------------------------------
  let kind: Kind | null = null;
  let nowT = 0, message = '', messageUntil = 0;
  let spacePressed = false, spaceReleased = false;
  let charging: number | null = null;
  const say = (m: string, secs = 1.8): void => { message = m; messageUntil = nowT + secs; };
  const onKey = (e: KeyboardEvent): void => {
    if (!kind || e.code !== 'Space' || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (gameStore.getState().modal !== 'none') return;
    e.preventDefault();
    if (e.type === 'keydown') spacePressed = true;
    else spaceReleased = true;
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);

  let attempt = 0, bestRun = 0, rivalBest = 0, phaseT = 0;
  // Long jump.
  let ljPhase: 'ready' | 'run' | 'angle' | 'flight' | 'show' = 'ready';
  let ljS = 0, ljV = 0, ljTake = 0, ljLand = 0, ljFlightLen = 0, ljFoul = false, ljAngleT = 0;
  // Shot put.
  let spPhase: 'aim' | 'flight' | 'show' = 'aim';
  const spP = new Vector3(), spV = new Vector3();
  // Baseball.
  let bbPhase: 'windup' | 'pitch' | 'hit' | 'result' = 'windup';
  let pitches = 0, runs = 0, rivalRuns = 0, pitchT = 0, pitchDur = 0.75, swingAt = -1;
  const pitchFrom = new Vector3(), pitchTo = new Vector3(), hitP = new Vector3(), hitV = new Vector3();
  let hitDone = false;

  const site = (): FieldSite | null => (kind === 'longjump' ? sites.longJump : kind === 'shotput' ? sites.shotPut : kind === 'baseball' ? sites.baseball : null);
  const metres = (m: number): string => `${m.toFixed(2)} m`;

  const hud = (charge: number | null, sweet: [number, number] | null): void => {
    if (!kind) { actions.setSport(null); return; }
    const isBase = kind === 'baseball';
    const info = kind === 'longjump' ? `第 ${Math.min(3, attempt + 1)} / 3 跳・最佳 ${metres(bestRun)}`
      : kind === 'shotput' ? `第 ${Math.min(3, attempt + 1)} / 3 擲・最佳 ${metres(bestRun)}`
      : `第 ${Math.min(10, pitches + 1)} / 10 球・全壘打 4 分、長打 2 分、安打 1 分`;
    const h: SportHud = {
      title: TITLES[kind],
      score: isBase ? runs : Math.round(bestRun * 100) / 100,
      info,
      best: best[kind],
      charge,
      sweet,
      message: nowT < messageUntil ? message : '',
      hint: kind === 'longjump'
        ? (ljPhase === 'ready' ? '按 Space 起跑' : ljPhase === 'run' ? '踩到白色起跳板時按 Space 起跳（踩過線犯規）' : ljPhase === 'angle' ? '再按 Space 決定起跳角度（綠色區最好）' : '…') + ' · Q 結束'
        : kind === 'shotput' ? '滑鼠瞄準（往扇形裡面丟，鏡頭往下看會丟高一點）・按住 Space 蓄力，放開推出 · Q 結束'
        : '阿凱投球後，球飛到本壘板時按 Space 揮棒；早揮拉向左外野、晚揮推向右外野 · Q 結束',
      vs: { name: RIVAL, you: isBase ? String(runs) : metres(bestRun), them: isBase ? String(rivalRuns) : metres(rivalBest) },
      fp: false,
    };
    actions.setSport(h);
  };

  const cleanup = (): void => {
    kind = null;
    charging = null;
    runner.visible = pitcher.visible = shot.visible = bball.visible = bat.visible = dent.visible = flag.visible = guide.visible = false;
    actions.setSport(null);
  };
  const finish = (): number => {
    if (!kind) return 0;
    const k = kind;
    const mine = k === 'baseball' ? runs : bestRun, theirs = k === 'baseball' ? rivalRuns : rivalBest;
    const win = mine > theirs;
    const coins = k === 'longjump' ? Math.round(bestRun * 10) + (win ? 20 : 0) : k === 'shotput' ? Math.round(bestRun * 5) + (win ? 20 : 0) : runs * 5 + (win ? 20 : 0);
    const record = mine > best[k];
    if (record) { best[k] = Math.round(mine * 100) / 100; saveBest(best); }
    if (record || win) window.setTimeout(() => successFx(record ? '新紀錄！' : '勝利！', { color: FX.goal, big: true }), 200);
    const fmt = (v: number): string => (k === 'baseball' ? `${v} 分` : metres(v));
    const vs = win ? `　🏆 贏了${RIVAL}（${fmt(mine)} : ${fmt(theirs)}）` : mine === theirs ? `　🤝 和${RIVAL}平手` : `　😣 輸給${RIVAL}（${fmt(mine)} : ${fmt(theirs)}）`;
    actions.toast(`${TITLES[k]} 結束：${fmt(mine)}${record ? '（新紀錄！）' : ''}${vs}　+NT$ ${coins}`);
    cleanup();
    return coins;
  };

  // --- Long jump ----------------------------------------------------------------------------------------
  const lj = sites.longJump;
  const ljWorld = (s: number, y: number): Vector3 => new Vector3(lj!.x + lj!.dx * s, y, lj!.z + lj!.dz * s);
  const placeRunner = (s: number, y: number): void => {
    const p = ljWorld(s, y);
    runner.position.copy(p);
    runner.rotation.y = Math.atan2(lj!.dx, lj!.dz);
    runner.visible = true;
  };
  const ljReset = (): void => {
    ljPhase = 'ready';
    ljS = -lj!.runup;
    ljV = 0;
    placeRunner(ljS, 0.05);
  };
  const ljEndJump = (): void => {
    attempt++;
    phaseT = 0;
    ljPhase = 'show';
  };

  // --- Shot put -------------------------------------------------------------------------------------------
  const sp = sites.shotPut;

  // --- Baseball -------------------------------------------------------------------------------------------
  const bb = sites.baseball;
  /** The diamond's own level: it lies on the raised ground (mound.ts). */
  const bbY = bb ? moundAt(bb.x, bb.z) : 0;
  /** Distance from home to the fence along local angle phi (0 = first-base line, π/2 = third-base line). */
  const fenceAt = (phi: number): number => {
    if (!bb) return 100;
    const ux = Math.cos(phi), uz = Math.sin(phi);
    let bestT = Infinity;
    for (let i = 0; i + 1 < bb.fence.length; i++) {
      const [ax, az] = bb.fence[i]!, [bx, bz] = bb.fence[i + 1]!;
      const ex = bx - ax, ez = bz - az, den = ux * ez - uz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ez - az * ex) / den, u = (ax * uz - az * ux) / den;
      if (t > 0 && u >= -0.01 && u <= 1.01) bestT = Math.min(bestT, t);
    }
    return Number.isFinite(bestT) ? bestT : 100;
  };
  const nextPitch = (): void => {
    bbPhase = 'windup';
    pitchT = 0;
    swingAt = -1;
    bball.visible = false;
    pitchDur = Math.max(0.5, 0.8 - pitches * 0.025 + (Math.random() - 0.5) * 0.08);
  };

  const prompt = (x: number, y: number, z: number): string | null => {
    if (kind || y > 3.5) return null;
    if (lj && Math.hypot(x - lj.x, z - lj.z) < 5) return '按 E 開始跳遠（3 跳）';
    if (sp && Math.hypot(x - sp.x, z - sp.z) < 4.5) return '按 E 開始推鉛球（3 擲）';
    if (bb && Math.hypot(x - bb.x, z - bb.z) < 6) return '按 E 和阿凱比棒球打擊（10 球）';
    return null;
  };

  return {
    get active() { return kind !== null; },
    get frozen() { return kind !== null; },
    get firstPerson() { return false; },
    get speedFactor() { return 1; },
    prompt,
    start(x, y, z) {
      if (kind || !prompt(x, y, z)) return null;
      spacePressed = spaceReleased = false;
      charging = null;
      attempt = 0;
      bestRun = 0;
      message = '';
      if (lj && Math.hypot(x - lj.x, z - lj.z) < 5) {
        kind = 'longjump';
        rivalBest = 5.6 + Math.random() * 1.1;
        ljReset();
        say('按 Space 起跑！', 1.6);
        // Watch from beside the board, looking across the runway at it.
        const nx = -lj.dz, nz = lj.dx;
        const side = Math.sign(nx * (lj.x - x) + nz * (lj.z - z)) || 1; // stay on the side you came from
        // A little back and past the board, turned toward the run-up so the approach is in view.
        const vx = lj.x - nx * side * 5 + lj.dx * 3, vz = lj.z - nz * side * 5 + lj.dz * 3;
        const tx = lj.x - lj.dx * 9 - vx, tz = lj.z - lj.dz * 9 - vz;
        return { x: vx, z: vz, facing: Math.atan2(tx, tz) };
      }
      if (sp && Math.hypot(x - sp.x, z - sp.z) < 4.5) {
        kind = 'shotput';
        rivalBest = 8.5 + Math.random() * 4;
        spPhase = 'aim';
        say('看向扇形區，按住 Space 蓄力！', 1.8);
        return { x: sp.x - sp.dx * 0.5, z: sp.z - sp.dz * 0.5, facing: Math.atan2(sp.dx, sp.dz) };
      }
      if (bb) {
        kind = 'baseball';
        pitches = runs = 0;
        rivalRuns = 4 + Math.floor(Math.random() * 7);
        const [mx, mz] = toWorld(bb.home, 13.04, 13.04);
        pitcher.position.set(mx, bbY + 0.25, mz);
        pitcher.rotation.y = Math.atan2(-bb.dx, -bb.dz);
        pitcher.visible = true;
        nextPitch();
        say('阿凱準備投球！', 1.6);
        // The batter's box on the third-base side of the plate.
        const [bxw, bzw] = toWorld(bb.home, -0.65, 0.65);
        return { x: bxw, z: bzw, facing: Math.atan2(bb.dx, bb.dz) };
      }
      return null;
    },
    cancel() { if (kind) cleanup(); },
    update(dt, time, px, py, pz, viewYaw, viewPitch = 0.3) {
      nowT = time;
      if (!kind) return 0;
      const pressed = spacePressed, released = spaceReleased;
      spacePressed = spaceReleased = false;
      phaseT += dt;

      if (kind === 'longjump' && lj) {
        let charge: number | null = null;
        const sweet: [number, number] = [(18 - 8) / 37, (24 - 8) / 37];
        if (ljPhase === 'ready') {
          if (pressed) { ljPhase = 'run'; phaseT = 0; }
        } else if (ljPhase === 'run') {
          ljV = Math.min(9.6, ljV + 3.4 * dt);
          ljS += ljV * dt;
          placeRunner(ljS, 0.05 + Math.abs(Math.sin(time * 14)) * 0.08);
          if (pressed) {
            ljTake = ljS;
            if (ljTake > 0.12) { ljFoul = true; say('踩線犯規！', 1.6); ljLand = Math.min(lj.pitLen + 1.1, ljTake + 3); ljFlightLen = ljLand - ljTake; ljPhase = 'flight'; phaseT = 0; }
            else { ljFoul = false; ljPhase = 'angle'; ljAngleT = 0; phaseT = 0; }
          } else if (ljS > 0.6) {
            ljFoul = true; say('沒起跳，犯規！', 1.6);
            ljTake = ljS; ljLand = Math.min(lj.pitLen + 1.1, ljS + 2.2); ljFlightLen = ljLand - ljTake; ljPhase = 'flight'; phaseT = 0;
          }
        } else if (ljPhase === 'angle') {
          ljAngleT += dt;
          const m = swing(ljAngleT, 0.45);
          charge = m;
          if (pressed || ljAngleT > 1.3) {
            const deg = 8 + m * 37;
            const q = Math.max(0, 1 - ((deg - 21) / 16) ** 2);
            ljFlightLen = (4.3 + 3.5 * q) * (ljV / 9.6) * (0.96 + Math.random() * 0.06);
            ljLand = Math.min(lj.pitLen + 1.1 - 0.2, ljTake + ljFlightLen);
            ljFlightLen = ljLand - ljTake;
            ljPhase = 'flight';
            phaseT = 0;
          }
          placeRunner(ljS, 0.05);
        } else if (ljPhase === 'flight') {
          const T = 0.55 + ljFlightLen * 0.08, u = Math.min(1, phaseT / T);
          const s = ljTake + ljFlightLen * u, y = 0.05 + 4 * ljFlightLen * 0.16 * u * (1 - u);
          placeRunner(s, y);
          if (u >= 1) {
            dent.position.copy(ljWorld(ljLand, 0.08));
            dent.visible = true;
            if (ljFoul) say('犯規，不算成績', 1.8);
            else {
              const d = ljLand; // measured from the board
              if (d > bestRun) bestRun = d;
              say(`${metres(d)}${d >= rivalBest ? '　超過阿凱！' : ''}`, 1.8);
              successFx(metres(d), { color: FX.score, calm: d < rivalBest });
            }
            ljEndJump();
          }
        } else if (ljPhase === 'show') {
          if (phaseT > 2.0) {
            dent.visible = false;
            if (attempt >= 3) return finish();
            ljReset();
          }
        }
        hud(charge, ljPhase === 'angle' ? sweet : null);
        return 0;
      }

      if (kind === 'shotput' && sp) {
        let c: number | null = null;
        if (spPhase === 'aim') {
          if (pressed) charging = time;
          c = charging !== null ? swing(time - charging, 1.2) : null;
          const dx = -Math.sin(viewYaw), dz = -Math.cos(viewYaw);
          const theta = Math.max(0.3, Math.min(1.05, 0.72 + (0.3 - viewPitch) * 0.9));
          const speed = 6 + (c ?? 0.5) * 6.5; // a full, well-timed put lands about 15–17 m
          const p = new Vector3(px + dx * 0.3, py + 2.0, pz + dz * 0.3);
          const v = new Vector3(dx * Math.cos(theta) * speed, Math.sin(theta) * speed, dz * Math.cos(theta) * speed);
          drawGuide(p, v);
          shot.position.copy(p);
          shot.visible = true;
          if (released && charging !== null && c !== null) {
            charging = null;
            spP.copy(p);
            spV.copy(v);
            spPhase = 'flight';
            guide.visible = false;
            phaseT = 0;
          }
        } else if (spPhase === 'flight') {
          const steps = 4, h = dt / steps;
          for (let i = 0; i < steps; i++) { spV.y -= G * h; spP.addScaledVector(spV, h); }
          if (spP.y <= 0.16) {
            spP.y = 0.16;
            shot.position.copy(spP);
            const ox = spP.x - sp.x, oz = spP.z - sp.z, dist = Math.hypot(ox, oz) - 1.07;
            const ang = Math.acos(Math.max(-1, Math.min(1, (ox * sp.dx + oz * sp.dz) / (Math.hypot(ox, oz) || 1))));
            flag.position.set(spP.x, 0, spP.z);
            flag.visible = true;
            if (ang > SECTOR) say('出界犯規！', 1.8);
            else {
              if (dist > bestRun) bestRun = dist;
              say(`${metres(dist)}${dist >= rivalBest ? '　超過阿凱！' : ''}`, 1.8);
              successFx(metres(dist), { color: FX.score, calm: dist < rivalBest });
            }
            attempt++;
            spPhase = 'show';
            phaseT = 0;
          }
          shot.position.copy(spP);
        } else if (spPhase === 'show' && phaseT > 2.0) {
          flag.visible = false;
          if (attempt >= 3) return finish();
          spPhase = 'aim';
        }
        hud(c, spPhase === 'aim' && c !== null ? [0.82, 0.97] : null);
        return 0;
      }

      if (kind === 'baseball' && bb) {
        // The bat: held behind the shoulder, swept round on a swing.
        const fwdX = bb.dx, fwdZ = bb.dz, sideX = -fwdZ, sideZ = fwdX;
        const swingAge = swingAt >= 0 ? time - swingAt : 9;
        const sweep = Math.min(1, swingAge / 0.22);
        const a = -1.6 + sweep * 3.0; // angle round the batter
        bat.position.set(px + sideX * 0.25, py + 1.1, pz + sideZ * 0.25);
        bat.rotation.set(0, Math.atan2(fwdX, fwdZ) + a, swingAge < 0.5 ? -1.35 : -0.5);
        bat.visible = true;
        if (pressed && swingAt < 0 && (bbPhase === 'windup' || bbPhase === 'pitch')) swingAt = time;

        if (bbPhase === 'windup') {
          pitcher.rotation.y = Math.atan2(-bb.dx, -bb.dz) + Math.sin(pitchT * 6) * 0.15 * Math.min(1, pitchT);
          pitchT += dt;
          if (pitchT > 1.3) {
            bbPhase = 'pitch';
            pitchT = 0;
            pitchFrom.set(pitcher.position.x - bb.dx * 0.6, bbY + 1.9, pitcher.position.z - bb.dz * 0.6);
            const [hx, hz] = toWorld(bb.home, 0.1, 0.1);
            pitchTo.set(hx, bbY + 0.85 + (Math.random() - 0.5) * 0.3, hz);
            bball.visible = true;
            if (swingAt >= 0) swingAt = -1; // a swing before the pitch doesn't count
          }
        } else if (bbPhase === 'pitch') {
          pitchT += dt;
          const u = pitchT / pitchDur;
          bball.position.lerpVectors(pitchFrom, pitchTo, Math.min(u, 1.3));
          bball.position.y -= 0.35 * u * u;
          if (swingAt >= 0) {
            const e = (swingAt - (time - pitchT)) - pitchDur; // swing time relative to the ball's arrival
            if (Math.abs(e) < 0.2) {
              const q = 1 - Math.abs(e) / 0.2;
              const phi = Math.PI / 4 - (e / 0.2) * 0.95; // early → +phi (third-base side, left field)
              const speed = 15 + 23 * q * (0.92 + Math.random() * 0.12), elev = 0.3 + 0.22 * Math.random() + 0.1 * q;
              const [wx0, wz0] = toWorld(bb.home, 0, 0), [wx1, wz1] = toWorld(bb.home, Math.cos(phi), Math.sin(phi));
              const dxw = wx1 - wx0, dzw = wz1 - wz0;
              hitP.copy(bball.position);
              hitV.set(dxw * Math.cos(elev) * speed, Math.sin(elev) * speed, dzw * Math.cos(elev) * speed);
              hitDone = false;
              bbPhase = 'hit';
              pitchT = 0;
              if (phi < -0.02 || phi > Math.PI / 2 + 0.02) { say('界外球', 1.4); }
            } else if (e < -0.2 && u >= 1) {
              // swung far too early and the ball has arrived: strike
              say('揮棒落空！好球', 1.4); bbPhase = 'result'; pitchT = 0; pitches++; bball.visible = false;
            }
          }
          if (bbPhase === 'pitch' && u > 1.25) {
            say(swingAt >= 0 ? '揮棒落空！好球' : '好球！', 1.4);
            bbPhase = 'result';
            pitchT = 0;
            pitches++;
            bball.visible = false;
          }
        } else if (bbPhase === 'hit') {
          pitchT += dt;
          const steps = 4, h = dt / steps;
          for (let i = 0; i < steps; i++) { hitV.y -= G * h; hitV.multiplyScalar(1 - 0.12 * h); hitP.addScaledVector(hitV, h); }
          bball.position.copy(hitP);
          const [lx, lz] = toLocal(bb.home, hitP.x, hitP.z);
          const r = Math.hypot(lx, lz), phi = Math.atan2(lz, lx);
          const fair = phi >= -0.02 && phi <= Math.PI / 2 + 0.02;
          const fence = fenceAt(Math.max(0, Math.min(Math.PI / 2, phi)));
          if (!hitDone && fair && r >= fence - 0.5 && hitP.y > bbY + 1.3) {
            hitDone = true; runs += 4; say('全壘打！+4', 2); successFx('全壘打！', { color: FX.goal, big: true });
          }
          if (hitP.y <= bbY + 0.09 || pitchT > 6) {
            if (!hitDone) {
              if (!fair) say('界外球', 1.4);
              else if (r < 28) say('滾地出局', 1.4);
              else if (r < 55) { runs += 1; say('安打！+1', 1.6); successFx('安打！', { color: FX.score, calm: true }); }
              else { runs += 2; say('長打！+2', 1.6); successFx('長打！', { color: FX.score }); }
            }
            bbPhase = 'result';
            pitchT = 0;
            pitches++;
          }
        } else if (bbPhase === 'result') {
          pitchT += dt;
          if (pitchT > 1.6) {
            bball.visible = false;
            if (pitches >= 10) return finish();
            nextPitch();
          }
        }
        hud(null, null);
        return 0;
      }
      void site;
      return 0;
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      cleanup();
      for (const o of [runner, pitcher, shot, bball, bat, dent, flag, guide]) scene.remove(o);
    },
  };
}

/** Plays whichever of the given game sets the player starts here (ball games first). */
export function combineGames(...sets: SportsGames[]): SportsGames {
  const current = (): SportsGames | undefined => sets.find((s) => s.active);
  return {
    get active() { return sets.some((s) => s.active); },
    get frozen() { return current()?.frozen ?? false; },
    get firstPerson() { return current()?.firstPerson ?? false; },
    get speedFactor() { return current()?.speedFactor ?? 1; },
    prompt(x, y, z) {
      if (current()) return current()!.prompt(x, y, z);
      for (const s of sets) { const p = s.prompt(x, y, z); if (p) return p; }
      return null;
    },
    start(x, y, z) {
      if (current()) return null;
      for (const s of sets) if (s.prompt(x, y, z)) return s.start(x, y, z);
      return null;
    },
    cancel() { for (const s of sets) s.cancel(); },
    update(dt, time, px, py, pz, viewYaw, viewPitch) {
      let coins = 0;
      for (const s of sets) coins += s.update(dt, time, px, py, pz, viewYaw, viewPitch);
      return coins;
    },
    dispose() { for (const s of sets) s.dispose(); },
  };
}
