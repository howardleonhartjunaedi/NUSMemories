// The way from the tree into the gallery, as one movement. It takes over the speed the camera already has, never stops on the way,
// goes through the branches, and comes to rest softly in front of the first picture.
import * as THREE from 'three';

const straight = new THREE.Quaternion(), spot = new THREE.Vector3();

export class Flight {
  // speed: how the camera is moving now, per second. to: where the visitor stands in the gallery
  constructor(camera, speed, to, calm) {
    this.from = camera.position.clone(); this.look = camera.quaternion.clone(); this.to = to.clone(); this.time = 0;
    const far = this.from.distanceTo(to); this.seconds = (2.5 + far * 0.09) * (calm ? 1.4 : 1);
    this.push = speed.clone().multiplyScalar(this.seconds).clampLength(0, far * 1.9); // faster than this and it would fly past
    if (this.push.z > 0) this.push.set(0, 0, 0); // it was moving away
  }
  get share() { return Math.min(1, this.time / this.seconds); }
  // A curve with a given speed at the start and none at the end, without any jolt at either.
  place(camera) {
    const t = this.share, a = t * t * t, s = a * (10 - 15 * t + 6 * t * t), v = t - a * (6 - 8 * t + 3 * t * t);
    camera.position.copy(this.from).lerp(this.to, s).add(spot.copy(this.push).multiplyScalar(v));
    camera.quaternion.copy(this.look).slerp(straight, s); camera.updateMatrixWorld();
  }
}
