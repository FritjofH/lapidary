import * as THREE from 'three';
import { TOWERS } from '../data/towers';
import { buildTower } from './gemMeshes';

const PIXELS = 112;

/** Takes small pictures of the real gems, so that the icons match the board. */
class Studio {
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 0.1, 20);

  constructor() {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(PIXELS, PIXELS, false);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
  }

  shoot(kind: string): string {
    const def = TOWERS[kind], { gem, shards } = buildTower(def), group = new THREE.Group();
    gem.position.y = shards.position.y = 0;
    group.add(gem, shards);
    group.rotation.y = 0.35;
    // Every icon is as large as its frame allows; the gem's size on the board tells its quality.
    const { center, radius } = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere());
    this.camera.position.set(0, 0.55, 1).setLength((radius * (def.gem ? 0.72 : 0.8)) / Math.sin(THREE.MathUtils.degToRad(10))).add(center);
    this.camera.lookAt(center);
    this.scene.add(group);
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(group);
    return this.renderer.domElement.toDataURL();
  }
}

let studio: Studio | null = null;
const taken = new Map<string, string>();

/** An image address for a tower's icon, or null where there is no page to draw on. */
export function portrait(kind: string): string | null {
  if (typeof document === 'undefined') return null;
  let url = taken.get(kind);
  if (!url) taken.set(kind, (url = (studio ??= new Studio()).shoot(kind)));
  return url;
}
