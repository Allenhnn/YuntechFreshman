import { CapsuleGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';

/** The local origin follows the lake surface. Only the hand breaks the water. */
export function lakeHand() {
  const hand = new Group();
  const skin = new MeshStandardMaterial({ color: 0xffbf8d });
  const palm = new Mesh(new SphereGeometry(1, 16, 12), skin);
  palm.scale.set(.112, .149, .06);
  palm.position.y = .135;
  hand.add(palm);
  const wrist = new Mesh(new CapsuleGeometry(.076, .14), skin);
  hand.add(wrist);
  for (const [x, y, length, tilt] of [
    [-.123, .174, .102, .74], [-.086, .294, .12, .21], [-.028, .31, .15, .055],
    [.033, .302, .136, -.085], [.092, .275, .095, -.28],
  ]) {
    const finger = new Mesh(new CapsuleGeometry(.026, length), skin);
    finger.position.set(x, y, 0);
    finger.rotation.z = tilt;
    hand.add(finger);
  }
  return hand;
}
