import {
  BoxGeometry, CapsuleGeometry, CatmullRomCurve3, Group, Mesh, MeshStandardMaterial,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry, type Object3D,
} from 'three';
import type { ResourceTracker } from '../core/resources';

type Form = { model: Group; animate: (dt: number, speed: number) => void };

function parts() {
  const model = new Group();
  const paints = new Map<number, MeshStandardMaterial>();
  const sphere = new SphereGeometry(1, 20, 14);
  function pivot(parent: Object3D, x: number, y: number, z: number) {
    const g = new Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }
  function part(parent: Object3D, color: number, shape: BufferGeometry, x: number, y: number, z: number) {
    if (!paints.has(color)) paints.set(color, new MeshStandardMaterial({ color }));
    const mesh = new Mesh(shape, paints.get(color)!);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function oval(parent: Object3D, color: number, x: number, y: number, z: number, a: number, b = a, c = a) {
    const mesh = part(parent, color, sphere, x, y, z);
    mesh.scale.set(a, b, c);
    return mesh;
  }
  function tube(parent: Object3D, color: number, radius: number, points: number[][]) {
    const path = new CatmullRomCurve3(points.map(([x,y,z]) => new Vector3(x,y,z)));
    return part(parent, color, new TubeGeometry(path, points.length * 4, radius, 8), 0, 0, 0);
  }
  return { model, pivot, part, oval, tube };
}

const sides = [-1, 1];
const ink = 0x301f26;

function animal(pig: boolean): Form {
  const { model, pivot, oval, tube } = parts();
  const coat = pig ? 0xffa5ad : 0x904c32;
  const light = pig ? 0xff7589 : 0xffd19a;
  const body = pivot(model, 0, pig ? .41 : .58, 0);
  const head = pivot(body, 0, pig ? .13 : .43, pig ? .35 : .04);
  oval(body, coat, 0, 0, 0, pig ? .34 : .23, .32, pig ? .48 : .2);
  oval(head, coat, 0, 0, 0, .34, .31, .29);
  const limbs: Group[] = [];
  for (const s of sides) {
    if (pig) {
      oval(head, light, s*.21, .23, .02, .105, .16, .06).rotation.z = -s*.48;
    } else {
      oval(head, coat, s*.328, .015, 0, .13);
      oval(head, light, s*.342, .015, .06, .09, .09, .075);
      oval(head, light, s*.117, .014, .219, .153, .18, .074);
    }
    oval(head, ink, s*.128, .016, .29, .034, .047, .022);
    oval(head, 0xffffff, s*.128-.009, .034, .309, .01);
    oval(head, 0xf5787b, s*.195, -.06, .248, .044, .018, .012);
    for (const front of [false, true]) {
      const arm = front && !pig;
      const limb = pivot(body, s*(pig ? .18 : arm ? .238 : .116), arm ? .16 : -.14, pig ? (front ? .245 : -.245) : 0);
      limbs.push(limb);
      const length = pig ? .214 : arm ? .36 : .37;
      oval(limb, coat, 0, -length/2, 0, .083, length/2+.05, .083);
      oval(limb, pig ? 0x643946 : light, 0, -length, .023, .088, pig ? .056 : .07, arm ? .09 : .111);
    }
  }
  oval(head, light, 0, -.096, .285, .15, .096, .076);
  if (pig) {
    for (const s of sides) oval(head, 0x8b394a, s*.053, -.096, .355, .019, .032, .012);
    tube(body, light, .018, [[0,.06,-.44],[.065,.11,-.54],[0,.17,-.56],[-.045,.11,-.57],[.035,.09,-.59],[.07,.15,-.63]]);
  } else {
    oval(body, light, 0, -.024, .121, .169, .223, .091);
    oval(head, coat, .04, .29, 0, .06, .11, .07).rotation.z = -.74;
    oval(head, ink, 0, -.055, .353, .035, .021, .014);
    tube(head, ink, .008, [[-.06,-.116,.355],[0,-.14,.354],[.06,-.116,.355]]);
    tube(body, coat, .043, [[0,-.13,-.1],[.11,-.21,-.39],[.39,-.02,-.48],[.41,.21,-.46],[.26,.22,-.45],[.28,.11,-.45]]);
  }
  let phase = 0;
  const rest = body.position.y;
  return { model, animate(dt, speed) {
    phase += dt * (2 + speed*2);
    const stride = Math.min(1, speed);
    body.position.y = rest + .032*stride*Math.sin(phase)**2;
    head.rotation.z = .042*Math.sin(phase);
    limbs.forEach((limb,i) => { limb.rotation.x = (i === 0 || i === 3 ? 1 : -1)*.55*stride*Math.sin(phase); });
  }};
}

function motorcycle(): Form {
  const { model, pivot, part, oval, tube } = parts();
  const steel = 0xabbac6, rubber = 0x191b24, red = 0xd62c32;
  const wheels = sides.map(s => {
    const wheel = pivot(model, 0, .28, s*.62);
    part(wheel, rubber, new TorusGeometry(.211,.069,10,32),0,0,0).rotation.y = Math.PI/2;
    part(wheel, steel, new TorusGeometry(.154,.017,8,28),0,0,0).rotation.y = Math.PI/2;
    oval(wheel, steel, 0,0,0,.11,.057,.057);
    for (let i=0; i<4; i++) part(wheel, steel, new BoxGeometry(.032,.31,.018),0,0,0).rotation.x = i*Math.PI/4;
    return wheel;
  });
  for (const s of sides) {
    tube(model, steel,.028,[[s*.11,.28,.62],[s*.11,.8,.41],[s*.18,.92,.35],[s*.35,.92,.32]]);
    tube(model, rubber,.035,[[s*.105,.28,-.62],[s*.105,.36,-.07],[s*.105,.74,.32]]);
    tube(model, steel,.012,[[s*.24,.92,.34],[s*.32,1.06,.38]]);
    oval(model,rubber,s*.32,1.06,.38,.074,.049,.02);
  }
  part(model,0x434955,new BoxGeometry(.32,.27,.38),0,.415,0);
  for (let i=0;i<5;i++) part(model,steel,new BoxGeometry(.35,.015,.26),0,.36+i*.038,.04);
  tube(model,steel,.056,[[.15,.36,.1],[.2,.27,-.22],[.2,.45,-.72]]);
  oval(model,red,0,.66,.15,.2,.165,.275);
  oval(model,red,0,.61,-.36,.177,.094,.42).rotation.x=.15;
  oval(model,rubber,0,.692,-.33,.182,.074,.365).rotation.x=.13;
  oval(model,0xff3a22,0,.67,-.76,.12,.045,.034);
  oval(model,red,0,.765,.476,.16,.14,.11);
  oval(model,0xfff4cd,0,.765,.556,.117,.096,.046);
  return { model, animate(dt,speed) { for (const w of wheels) w.rotation.x += dt*speed/.28; } };
}

function tall(source: Object3D): Form {
  const { model, pivot, part, oval } = parts();
  const white = 0xfff9ed, green = 0x007545, gold = 0xf6b52c, shorts = 0x23212a;
  const torso = pivot(model,0,.85,0);
  // Outfit meshes are temporary and get disposed when the wardrobe changes.
  const head = source.clone(false);
  for (const child of source.children) {
    if (child.name === 'skull' || child.name === 'face' || child.name.startsWith('leaf')) head.add(child.clone());
  }
  head.traverse(o => { o.name = ''; });
  head.position.set(0,.594,0);
  head.rotation.set(0,0,0);
  head.scale.setScalar(.35);
  torso.add(head);
  oval(torso,white,0,.56,0,.069,.11,.069);
  oval(torso,green,0,.31,0,.205,.275,.129);
  oval(torso,green,0,.16,0,.174,.2,.11);
  oval(torso,gold,0,.069,0,.178,.04,.115);
  oval(torso,white,0,.38,.124,.056,.056,.009);
  oval(torso,shorts,0,.003,0,.18,.111,.119);
  const limbs = sides.map(s => {
    const arm = pivot(torso,s*.213,.473,0);
    arm.rotation.z = s*.095;
    part(arm,white,new CapsuleGeometry(.054,.484),0,-.267,0);
    oval(arm,green,0,-.033,0,.069,.108,.076);
    oval(arm,white,0,-.585,.01,.059,.085,.061);
    const hip = pivot(torso,s*.093,0,0);
    part(hip,white,new CapsuleGeometry(.072,.303),0,-.225,0);
    part(hip,shorts,new CapsuleGeometry(.092,.158),0,-.093,0);
    const knee = pivot(hip,0,-.4,0);
    part(knee,white,new CapsuleGeometry(.058,.278),0,-.178,0);
    oval(knee,white,0,-.388,.04,.073,.062,.122);
    return { arm, hip, knee, s };
  });
  let phase = 0;
  return { model, animate(dt,speed) {
    phase += dt*speed*2.6;
    const amount = Math.min(1,speed);
    for (const {arm,hip,knee,s} of limbs) {
      const swing = s*amount*Math.sin(phase);
      hip.rotation.x = swing*.53;
      knee.rotation.x = Math.max(0,s*amount*Math.cos(phase))*.74;
      arm.rotation.x = -swing*.45;
    }
  }};
}

const forms = new Map<string, (head: Object3D) => Form>([
  ['蔡皇翔', () => animal(false)], ['張勝閎', () => animal(true)],
  ['洪雋凱', motorcycle], ['黃鴻仁', tall],
]);

export function createHiddenForms(root: Object3D, resources: ResourceTracker, name: () => string, enabled: () => boolean) {
  const body = root.getObjectByName('body');
  const head = root.getObjectByName('head');
  const cache = new Map<string, Form>();
  let selected = '';
  let shown: Form | undefined;
  let previous = true;

  function onKey(e: KeyboardEvent) {
    if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
    if (e.code !== 'Semicolon' && e.key !== ';' && e.key !== '；') return;
    if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('input,textarea,select'))) return;
    if (!enabled()) return;
    const key = name();
    if (forms.has(key)) selected = selected === key ? '' : key;
  }
  function restore() {
    if (!shown || !body) return;
    shown.model.removeFromParent();
    body.visible = previous;
    shown = undefined;
  }
  window.addEventListener('keydown', onKey);
  return {
    update(dt: number, speed: number, suspended: boolean, reset = false) {
      if (!selected && !shown) return;
      if (reset || selected !== name()) selected = '';
      if (!selected || suspended || !body || !head) return restore();
      if (!shown) {
        shown = cache.get(selected);
        if (!shown) {
          shown = forms.get(selected)!(head);
          resources.object(shown.model);
          cache.set(selected, shown);
        }
        previous = body.visible;
        body.visible = false;
        root.add(shown.model);
      }
      shown.animate(dt, speed);
    },
    dispose() {
      window.removeEventListener('keydown', onKey);
      restore();
    },
  };
}
