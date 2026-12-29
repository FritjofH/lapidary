import * as THREE from 'three';
import { SLATES, type SlateKind } from '../data/slates';
import { TOWERS } from '../data/towers';
import { buildTower } from './gemMeshes';
import { buildSlate } from './slates';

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
    const sun = new THREE.DirectionalLight('#ffe9c2', 3);
    sun.position.set(-2, 3, 3);
    this.scene.add(sun, new THREE.HemisphereLight('#dcecff', '#8a7a58', 2.4));
  }

  shoot(kind: string): string {
    if (Object.hasOwn(SLATES, kind)) return this.take(slateSample(kind as SlateKind), 0.8);
    const def = TOWERS[kind], { root, gem } = buildTower(def), group = def.gem ? gem : root;
    if (def.gem) group.position.y = 0;
    group.rotation.y = def.gem ? 0.35 : -0.9;
    return this.take(group, def.gem ? 0.72 : 0.82);
  }

  private take(group: THREE.Object3D, share: number): string {
    // Every icon is as large as its frame allows; the gem's size on the board tells its quality.
    const { center, radius } = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere());
    this.camera.position.set(0, 0.55, 1).setLength((radius * share) / Math.sin(THREE.MathUtils.degToRad(10))).add(center);
    this.camera.lookAt(center);
    this.scene.add(group);
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(group);
    return this.renderer.domElement.toDataURL();
  }
}

/** Tipped towards the camera, because a slate seen from the side is a line. */
function slateSample(kind: SlateKind) {
  const model = buildSlate(kind, 5);
  model.rotation.x = 0.75;
  return model;
}

let studio: Studio | null = null;
const taken = new Map<string, string>();

/** An image address for the icon of a tower or slate, or null where there is no page to draw on. */
export function portrait(kind: string): string | null {
  if (typeof document === 'undefined') return null;
  let url = taken.get(kind);
  if (!url) taken.set(kind, (url = (studio ??= new Studio()).shoot(kind)));
  return url;
}
