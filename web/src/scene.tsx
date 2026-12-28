import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Game } from './game'

type View = { yaw: number; pitch: number }

type SpaceSceneProps = {
  game: Game
  view: View
  onFrame: (deltaSeconds: number) => void
  className?: string
  showPreview?: boolean
  onRendererReady?: (canvas: HTMLCanvasElement) => void
}

type EnemyKind = Game['enemies'][number]['kind']
type PowerupKind = Game['powerups'][number]['kind']
type ProjectileKind = Game['projectiles'][number]['kind']
type Burst = Game['bursts'][number]
type XYZ = [number, number, number]

const ORIGIN = new THREE.Vector3()
const BLUE = '#64ebff'
const GOLD = '#ffb25f'
const GREEN = '#7dffb3'
const AMBIENT = '#aac8f4'

const noiseGLSL = `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.21, 0.32));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 p) {
    vec3 cell = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(cell), hash(cell + vec3(1, 0, 0)), f.x),
          mix(hash(cell + vec3(0, 1, 0)), hash(cell + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(cell + vec3(0, 0, 1)), hash(cell + vec3(1, 0, 1)), f.x),
          mix(hash(cell + vec3(0, 1, 1)), hash(cell + vec3(1, 1, 1)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float total = 0.0;
    float weight = 0.5;
    for (int i = 0; i < 4; i++) {
      total += noise(p) * weight;
      p = p * 2.08 + vec3(3.1, 0.4, 1.6);
      weight *= 0.5;
    }
    return total;
  }
`

function sky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec3 vSkyColor;
      ${noiseGLSL}
      void main() {
        vec3 ray = normalize(position);
        vec3 p = ray * 4.7;
        float turbulence = fbm(p + vec3(12.0, 0.0, 3.8));
        float filament = fbm(p * 1.72 + vec3(turbulence * 2.7));
        float galacticBand = abs(dot(ray, normalize(vec3(-0.28, 0.72, 0.28))));
        float cloud = exp(-galacticBand * 8.0) * smoothstep(0.22, 0.71, turbulence);
        float clouds = cloud * smoothstep(0.23, 0.75, filament);
        float teal = smoothstep(-0.24, 0.73, ray.x + ray.y * 0.3);
        vec3 color = vec3(0.013, 0.022, 0.044);
        color += clouds * mix(vec3(0.12, 0.039, 0.26), vec3(0.011, 0.16, 0.24), teal);
        color += cloud * 0.035 * vec3(0.45, 0.95, 1.2);
        vSkyColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vSkyColor;
      void main() {
        gl_FragColor = vec4(vSkyColor, 1.0);
      }
    `,
  })

  const dome = new THREE.Mesh(new THREE.SphereGeometry(610, 128, 64), material)
  dome.renderOrder = -100
  return dome
}

function randomSequence(initial: number) {
  let seed = initial
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function makeStars() {
  const farCount = 1050
  const nearCount = 180
  const count = farCount + nearCount
  const random = randomSequence(8305)
  const coords = new Float32Array(count * 3)
  const sizes = new Float32Array(count)
  const phases = new Float32Array(count)
  const colors = new Float32Array(count * 3)
  const speeds = new Float32Array(nearCount)
  const palette = ['#86acfe', '#b6d3ff', '#f8f3e6', '#8eece8', '#ffd1a7'].map(
    (color) => new THREE.Color(color),
  )
  for (let index = 0; index < count; index++) {
    const offset = index * 3
    if (index < farCount) {
      const heading = random() * Math.PI * 2
      const altitude = random() * 2 - 1
      const radius = 550
      const flattened = Math.sqrt(1 - altitude * altitude) * radius
      coords[offset] = Math.sin(heading) * flattened
      coords[offset + 1] = altitude * radius
      coords[offset + 2] = Math.cos(heading) * flattened
      sizes[index] = random() ** 5 * 3.6 + 1
    } else {
      coords[offset] = random() * 330 - 165
      coords[offset + 1] = random() * 180 - 90
      coords[offset + 2] = random() * 350 - 285
      sizes[index] = random() ** 4 * 2.1 + 1
      speeds[index - farCount] = random() * 45 + 19
    }
    phases[index] = random() * Math.PI * 2
    const color = palette[Math.floor(random() * palette.length)]
    colors.set([color.r, color.g, color.b], offset)
  }

  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(coords, 3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setAttribute('starSize', new THREE.BufferAttribute(sizes, 1))
  geometry.setAttribute('starPhase', new THREE.BufferAttribute(phases, 1))
  geometry.setAttribute('starColor', new THREE.BufferAttribute(colors, 3))

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, pixelRatio: { value: 1 }, warp: { value: 0 } },
    vertexShader: `
      attribute float starSize;
      attribute float starPhase;
      attribute vec3 starColor;
      uniform float time;
      uniform float pixelRatio;
      uniform float warp;
      varying vec3 vColor;
      varying float vLight;
      varying float vGlint;
      void main() {
        vec4 point = modelViewMatrix * vec4(position, 1.0);
        bool nearby = length(position) < 420.0;
        gl_Position = projectionMatrix * point;
        gl_PointSize = starSize * pixelRatio * (nearby ? 1.1 + warp * 0.75 : 1.0);
        vColor = starColor;
        vLight = (0.64 + sin(time * 1.4 + starPhase) * 0.25) * (nearby ? 1.0 : 0.79);
        vGlint = smoothstep(2.55, 4.5, starSize);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vLight;
      varying float vGlint;
      void main() {
        vec2 p = abs(gl_PointCoord - 0.5);
        float core = 1.0 - smoothstep(0.06, 0.48, length(p));
        float cross = (1.0 - smoothstep(0.01, 0.13, min(p.x,p.y))) *
                      (1.0 - smoothstep(0.13, 0.49, max(p.x,p.y)));
        gl_FragColor = vec4(vColor, max(core, cross * vGlint) * vLight);
      }
    `,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = -90

  return {
    points,
    update(delta: number, time: number, warp: boolean, pixelRatio: number) {
      material.uniforms.time.value = time
      material.uniforms.warp.value = Number(warp)
      material.uniforms.pixelRatio.value = pixelRatio
      for (let index = 0; index < nearCount; index++) {
        const offset = (farCount + index) * 3 + 2
        coords[offset] += speeds[index] * delta * (warp ? 1.75 : 1)
        if (coords[offset] > 65) coords[offset] -= 350
      }
      if (delta > 0) position.needsUpdate = true
    },
  }
}

const globeVertex = `
  varying vec3 vLocal;
  varying vec3 vNormal;
  varying vec3 vToEye;
  void main() {
    vLocal = normalize(position);
    vNormal = normalize(normalMatrix * normal);
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    vToEye = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`

function makePlanet() {
  const sphere = new THREE.SphereGeometry(24, 64, 40)
  const surface = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({
      vertexShader: globeVertex,
      toneMapped: false,
      fragmentShader: `
        varying vec3 vLocal;
        varying vec3 vNormal;
        varying vec3 vToEye;
        ${noiseGLSL}
        void main() {
          vec3 p = normalize(vLocal);
          vec3 eye = normalize(vToEye);
          vec3 n = normalize(vNormal);
          float diffuse = smoothstep(-0.11, 0.94, dot(n, normalize(vec3(-0.77, 0.50, 0.48))));
          float land = fbm(p * 4.4 + vec3(2.0, 11.7, 0.0));
          float detail = fbm(p * 15.0 + vec3(3.2, 1.5, 7.0));
          float coast = smoothstep(0.47, 0.56, land + detail * 0.14);
          vec3 water = mix(vec3(0.015, 0.095, 0.24), vec3(0.014, 0.38, 0.57), detail);
          vec3 ground = mix(vec3(0.035, 0.24, 0.29), vec3(0.26, 0.47, 0.43), land + detail * 0.3);
          float cloud = fbm(p * vec3(9.3, 18.6, 9.3) + vec3(4.0 * detail, 3.0, 0.0));
          float ice = smoothstep(0.8, 0.97, abs(p.y) + detail * 0.10);
          vec3 surface = mix(water, ground, coast);
          surface = mix(surface, vec3(0.54, 0.78, 0.85), max(ice, smoothstep(0.48, 0.70, cloud) * 0.63));
          float rim = pow(1.0 - max(0.0, dot(n, eye)), 3.05);
          float night = (1.0 - diffuse) * step(0.72, noise(p * 172.0)) * coast;
          vec3 color = surface * (0.055 + 0.97 * diffuse)
                     + vec3(0.12, 0.76, 1.0) * rim * (0.09 + 0.65 * diffuse)
                     + vec3(0.42, 0.16, 0.03) * night * 0.38;
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    }),
  )

  const atmosphere = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({
      vertexShader: globeVertex,
      fragmentShader: `
        varying vec3 vNormal;
        varying vec3 vToEye;
        void main() {
          vec3 n = normalize(vNormal);
          float rim = pow(1.0 - abs(dot(n, normalize(vToEye))), 4.8);
          float sun = smoothstep(-0.46, 0.78, dot(n, normalize(vec3(-0.77, 0.50, 0.48))));
          gl_FragColor = vec4(0.12, 0.57, 0.94, rim * (0.065 + sun * 0.50));
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  )
  atmosphere.scale.setScalar(1.06)

  const planet = new THREE.Group()
  planet.add(surface, atmosphere)
  return planet
}

function glow(color: string) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false })
}

function gloss(color: string, emissive = '#000000', emissiveIntensity = 0.3) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    roughness: 0.42,
    metalness: 0.12,
  })
}

type Shape = {
  material: THREE.Material
  position: XYZ
  scale: XYZ
  roll?: number
}

function mergeShapes(sphere: THREE.BufferGeometry, shapes: Shape[]) {
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>()
  const result = new THREE.Group()
  for (const shape of shapes) {
    const geometry = sphere.clone()
    geometry
      .scale(...shape.scale)
      .rotateZ(shape.roll ?? 0)
      .translate(...shape.position)
    const batch = batches.get(shape.material) ?? []
    batch.push(geometry)
    batches.set(shape.material, batch)
  }

  for (const [material, geometries] of batches) {
    const batch = mergeGeometries(geometries)
    for (const geometry of geometries) geometry.dispose()
    if (batch) result.add(new THREE.Mesh(batch, material))
  }
  return result
}

function makeAlien(sphere: THREE.BufferGeometry, kind: EnemyKind) {
  const boss = kind === 'boss'
  const brute = kind === 'brute'
  const colors: Record<EnemyKind, [string, string, string]> = {
    scout: ['#388a55', '#154937', '#8efa8d'],
    brute: ['#cd591f', '#8c3b21', '#ffc16b'],
    escort: ['#a93228', '#6b211d', '#ff866f'],
    boss: ['#8544b0', '#482367', '#eabbff'],
  }
  const [shell, armor, tint] = colors[kind]
  const shellMaterial = gloss(shell, shell, 0.22)
  const armorMaterial = gloss(armor, armor, 0.17)
  const mouthMaterial = gloss('#22061e', '#7d153c', 0.24)
  const veins = gloss(tint, tint, 0.53)
  const eyes = glow('#ff363e')
  const white = gloss('#f3eabf', '#f3eabf', 0.38)
  const shapes: Shape[] = []

  function part(material: THREE.Material, position: XYZ, scale: XYZ, roll?: number) {
    shapes.push({ material, position, scale, roll })
  }

  part(shellMaterial, [0, 0, 0], [1.31, 0.98, 1.02])
  part(armorMaterial, [0, 0.49, -0.11], [1.22, 0.68, 0.96])
  part(mouthMaterial, [0, -0.34, 0.86], [0.67, 0.42, 0.33])
  part(shellMaterial, [0, -0.61, 0.87], [0.67, 0.16, 0.31])
  part(veins, [0, -0.48, 1.12], [0.20, 0.09, 0.24])

  for (const sign of [-1, 1]) {
    part(armorMaterial, [sign * 0.96, 0.12, 0.52], [0.43, 0.64, 0.52], sign * -0.54)
    part(mouthMaterial, [sign * 0.49, 0.24, 0.91], [0.34, 0.31, 0.22], sign * -0.35)
    part(eyes, [sign * 0.49, 0.24, 1.13], [0.21, 0.16, 0.12], sign * 0.32)
    part(white, [sign * 0.44, 0.29, 1.23], [0.052, 0.046, 0.03])
    part(armorMaterial, [sign * 0.48, 0.45, 1.02], [0.35, 0.14, 0.19], sign * 0.40)
    part(veins, [sign * 0.77, 0.67, 0.58], [0.098, 0.42, 0.072], -sign * 0.42)
    for (let ridge = 0; ridge < 3; ridge++) {
      part(shellMaterial, [sign * (0.83 + ridge * 0.14), -0.16 - ridge * 0.13, 0.72], [0.31, 0.088, 0.086], sign * 0.42)
    }
    if (boss) {
      for (let spine = 0; spine < 4; spine++) {
        part(white, [sign * (0.23 + spine * 0.25), 1.06 - spine * 0.09, 0.20 - spine * 0.16],
          [0.078, 0.49 - spine * 0.058, 0.09], -sign * (0.33 + spine * 0.19))
      }
    }
  }

  for (let tooth = 0; tooth < 5; tooth++) {
    const x = (tooth - 2) * 0.22
    part(white, [x, -0.11, 1.13 - Math.abs(x) * 0.14], [0.075, 0.16 - Math.abs(x) * 0.07, 0.074])
  }

  const head = mergeShapes(sphere, shapes)
  shapes.length = 0

  const tentacles = boss ? 5 : 4
  const segments = boss ? 7 : brute ? 5 : 4
  for (let index = 0; index < tentacles; index++) {
    const base = (index - (tentacles - 1) / 2) * 0.49
    for (let step = 0; step < segments; step++) {
      const sway = Math.sin(step * 0.80 + index * 1.55) * step * 0.052
      const width = (boss ? 0.165 : 0.124) - step * 0.011
      const position: XYZ = [base + sway, -0.80 - step * 0.27, -0.21 + step * 0.061]
      part(step % 2 === 0 ? shellMaterial : armorMaterial, position, [width, 0.21, width], -sway * 1.2)
      if (index % 2 === 0) {
        part(veins, [position[0], position[1], position[2] + width * 0.85], [width * 0.58, width * 0.47, 0.042])
      }
    }
  }
  const limbs = mergeShapes(sphere, shapes)
  const alien = new THREE.Group()
  alien.add(head, limbs)
  alien.scale.setScalar(boss ? 5.15 : brute ? 1.48 : kind === 'escort' ? 1.34 : 1.14)
  return alien
}

function makeMouth(sphere: THREE.BufferGeometry) {
  const gums = gloss('#671832', '#b8193c', 0.37)
  const inside = gloss('#1d0616')
  const teeth = gloss('#ffebc4', '#ffad8f', 0.51)
  const tongue = glow('#f25a72')
  const shapes: Shape[] = [
    { material: gums, position: [0, 0, 0], scale: [0.63, 0.43, 0.36] },
    { material: inside, position: [0, 0.06, 0.25], scale: [0.48, 0.28, 0.18] },
    { material: tongue, position: [0, -0.28, 0.35], scale: [0.16, 0.08, 0.27] },
  ]
  for (let index = -2; index <= 2; index++) {
    const x = index * 0.16
    shapes.push({ material: teeth, position: [x, 0.22 - Math.abs(x) * 0.19, 0.4], scale: [0.052, 0.14, 0.055] })
    if (index !== 0) {
      shapes.push({ material: teeth, position: [x, -0.15, 0.39], scale: [0.047, 0.09, 0.05] })
    }
  }
  return mergeShapes(sphere, shapes)
}

function additive(color: string, opacity: number, side: THREE.Side = THREE.FrontSide) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side,
  })
}

function makePowerup(sphere: THREE.BufferGeometry, kind: PowerupKind) {
  const color = { missile: GOLD, bubble: BLUE, shield: GREEN }[kind]
  const orb = new THREE.Mesh(sphere, additive(color, 0.18, THREE.DoubleSide))
  orb.scale.setScalar(1.4)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.035, 6, 36), additive(color, 0.76))
  const cross = new THREE.Mesh(new THREE.TorusGeometry(1.50, 0.022, 5, 36), additive(color, 0.48))
  cross.rotateX(1.04)
  const coreGeometry = kind === 'shield'
    ? new THREE.OctahedronGeometry(0.58)
    : kind === 'bubble'
      ? new THREE.IcosahedronGeometry(0.48, 1)
      : new THREE.ConeGeometry(0.25, 1.1, 7)
  const core = new THREE.Mesh(coreGeometry, glow(color))
  const pickup = new THREE.Group()
  pickup.add(orb, rim, cross, core)
  return pickup
}

function makeShot(sphere: THREE.BufferGeometry, kind: 'missile' | 'bubble_shot') {
  const projectile = new THREE.Group()
  if (kind === 'missile') {
    const body = new THREE.Mesh(sphere, glow('#ffdc87'))
    body.scale.set(0.20, 0.20, 0.56)
    const plume = new THREE.Mesh(
      new THREE.ConeGeometry(0.19, 1.8, 7).rotateX(-Math.PI / 2),
      additive(GOLD, 0.81),
    )
    plume.position.z = -1.08
    projectile.add(body, plume)
  } else {
    const outer = new THREE.Mesh(sphere, additive(BLUE, 0.48, THREE.DoubleSide))
    const core = new THREE.Mesh(sphere, glow('#d5fcff'))
    outer.scale.setScalar(0.42)
    core.scale.setScalar(0.17)
    projectile.add(outer, core)
  }
  return projectile
}

function makeCockpit(sphere: THREE.BufferGeometry) {
  const cockpit = new THREE.Group()
  const laser = new THREE.Group()
  const shaft = new THREE.CylinderGeometry(0.035, 0.053, 22.9, 9).rotateX(Math.PI / 2)
  shaft.translate(0, -0.16, -12.75)
  const beam = new THREE.Mesh(shaft, additive(BLUE, 0.84))
  const core = new THREE.Mesh(shaft, additive('#f4ffff', 0.92))
  core.scale.set(0.56, 0.89, 1)
  const flash = new THREE.Mesh(sphere, additive(BLUE, 0.38))
  flash.scale.set(0.12, 0.07, 0.25)
  flash.position.set(0, -0.16, -1.36)
  laser.add(beam, core, flash)

  const shockwave = new THREE.Group()
  for (const radius of [0.69, 0.82, 1]) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.009, radius + 0.009, 72),
      additive(radius === 1 ? BLUE : '#b5fcff', 0.6, THREE.DoubleSide),
    )
    shockwave.add(ring)
  }
  shockwave.position.z = -4
  cockpit.add(laser, shockwave)
  return { cockpit, laser, shockwave }
}

type Track = Map<number, THREE.Group>

function sync<T extends { id: number }>(
  group: THREE.Group,
  track: Track,
  items: readonly T[],
  create: (item: T) => THREE.Group,
  paint: (mesh: THREE.Group, item: T) => void,
  remove?: (mesh: THREE.Group) => void,
) {
  const liveIds = new Set<number>()
  for (const item of items) {
    let mesh = track.get(item.id)
    if (!mesh) {
      mesh = create(item)
      track.set(item.id, mesh)
      group.add(mesh)
    }

    liveIds.add(item.id)
    paint(mesh, item)
  }

  for (const [id, mesh] of track) {
    if (liveIds.has(id)) continue
    group.remove(mesh)
    track.delete(id)
    remove?.(mesh)
  }
}

function release(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>()
  const geometries = new Set<THREE.BufferGeometry>()
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Points)) return
    geometries.add(object.geometry)
    if (Array.isArray(object.material)) {
      for (const material of object.material) materials.add(material)
    } else {
      materials.add(object.material)
    }
  })
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) material.dispose()
}

function createStage() {
  const root = new THREE.Group()
  const templateRoot = new THREE.Group()
  templateRoot.visible = false
  const space = new THREE.Group()
  const stars = makeStars()
  const planet = makePlanet()
  const sphere = new THREE.SphereGeometry(1, 13, 9)
  const { cockpit, laser, shockwave } = makeCockpit(sphere)
  const shockwaveMaterials = shockwave.children.map((child) => (child as THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>).material)
  const burstRing = new THREE.RingGeometry(0.86, 1.0, 26)
  const preview = new THREE.Group()
  const aliens = new Map<number, THREE.Group>()
  const projectiles = new Map<number, THREE.Group>()
  const pickups = new Map<number, THREE.Group>()
  const bursts = new Map<number, THREE.Group>()
  const parasites = new Map<number, THREE.Group>()
  const direction = new THREE.Vector3()

  const alienModels: Record<EnemyKind, THREE.Group> = {
    scout: makeAlien(sphere, 'scout'),
    brute: makeAlien(sphere, 'brute'),
    escort: makeAlien(sphere, 'escort'),
    boss: makeAlien(sphere, 'boss'),
  }
  const pickupModels: Record<PowerupKind, THREE.Group> = {
    missile: makePowerup(sphere, 'missile'),
    bubble: makePowerup(sphere, 'bubble'),
    shield: makePowerup(sphere, 'shield'),
  }
  const shotModels: Record<ProjectileKind, THREE.Group> = {
    missile: makeShot(sphere, 'missile'),
    bubble_shot: makeShot(sphere, 'bubble_shot'),
    mouth: makeMouth(sphere),
  }
  templateRoot.add(...Object.values(alienModels), ...Object.values(pickupModels), ...Object.values(shotModels))

  const demoActors = [
    { object: alienModels.boss.clone(), base: new THREE.Vector3(26, 4.3, -56), phase: 0.2 },
    { object: alienModels.scout.clone(), base: new THREE.Vector3(12, -8.3, -32), phase: 1.8 },
    { object: alienModels.escort.clone(), base: new THREE.Vector3(37, 7.6, -73), phase: 0.7 },
    { object: alienModels.brute.clone(), base: new THREE.Vector3(30, -9.2, -56), phase: 2.2 },
  ]
  for (const { object } of demoActors) preview.add(object)

  const sun = new THREE.DirectionalLight('#e9efff', 2.05)
  sun.position.set(-12, 19, 11)
  const edge = new THREE.DirectionalLight('#47a7ff', 1.38)
  edge.position.set(13, 6, -20)
  root.add(sky(), stars.points, planet, sun, edge, new THREE.HemisphereLight(AMBIENT, '#623953', 1.25))
  root.add(templateRoot, space, cockpit, preview)

  function createBurst(burst: Burst) {
    const group = new THREE.Group()
    const orb = new THREE.Mesh(sphere, additive(burst.color, 0.64))
    const ring = new THREE.Mesh(burstRing, additive(burst.color, 0.70, THREE.DoubleSide))
    group.add(orb, ring)
    return group
  }

  function removeBurst(group: THREE.Group) {
    for (const child of group.children) (child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>).material.dispose()
  }

  return {
    root,
    update(game: Game, time: number, dt: number, camera: THREE.PerspectiveCamera, showPreview: boolean, pixelRatio: number) {
      stars.update(dt, time, game.stage === 'approach', pixelRatio)
      planet.visible = game.planetVisible || showPreview
      planet.rotation.set(0.05, time * 0.125, -0.21)
      planet.scale.setScalar(showPreview ? 1.39 : 1)
      if (showPreview) planet.position.set(47, 6, -115)
      else planet.position.copy(game.planetPosition)
      space.visible = !showPreview
      cockpit.visible = !showPreview
      preview.visible = showPreview

      if (showPreview) {
        for (const { object, base, phase } of demoActors) {
          object.position.copy(base).addScaledVector(THREE.Object3D.DEFAULT_UP, Math.sin(time * 0.8 + phase) * 0.6)
          object.lookAt(ORIGIN)
          object.rotateZ(Math.sin(time + phase) * 0.15 + phase * 0.11 - 0.14)
        }
        return
      }

      sync(space, aliens, game.enemies, (enemy) => alienModels[enemy.kind].clone(), (mesh, enemy) => {
        mesh.position.copy(enemy.position)
        mesh.lookAt(ORIGIN)
        mesh.rotateZ(Math.sin(time * 2.9 + enemy.position.x * 0.06) * 0.11)
        mesh.children[1].rotation.z = Math.sin(time * 3.1 + enemy.id) * 0.13
      })

      sync(space, projectiles, game.projectiles, (shot) => shotModels[shot.kind].clone(), (mesh, shot) => {
        mesh.position.copy(shot.position)
        mesh.lookAt(direction.copy(shot.position).add(shot.velocity))
        if (shot.kind === 'mouth') {
          mesh.scale.setScalar(shot.radius > 0.7 ? 1.53 : 1)
          mesh.rotateZ(time * 3.5 + shot.id)
        }
      })

      sync(space, pickups, game.powerups, (pickup) => pickupModels[pickup.kind].clone(), (mesh, pickup) => {
        mesh.position.copy(pickup.position)
        mesh.rotation.set(time * 1.15, time * 1.80 + pickup.id, time * 0.68)
        const flicker = pickup.ttl < 3 && Math.sin(pickup.ttl * 23) < -0.4
        mesh.visible = !flicker
        mesh.scale.setScalar(1 + Math.sin(time * 5.2 + pickup.id) * 0.105)
      })

      sync(space, bursts, game.bursts, createBurst, (mesh, burst) => {
        const life = burst.ttl / burst.duration
        mesh.position.copy(burst.position)
        mesh.lookAt(ORIGIN)
        const orb = mesh.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
        const ring = mesh.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
        orb.scale.setScalar(0.42 + (1 - life) * 2.8)
        ring.scale.setScalar(0.36 + (1 - life) * 4.6)
        orb.material.opacity = life * 0.64
        ring.material.opacity = life * 0.90
      }, removeBurst)

      cockpit.quaternion.copy(camera.quaternion)
      sync(cockpit, parasites, game.latchedMouths, () => shotModels.mouth.clone(), (mouth, parasite) => {
        mouth.position.copy(parasite.position)
        mouth.scale.setScalar(parasite.isBoss ? 0.35 : 0.25)
        mouth.rotation.z = time * 0.96 + parasite.id
      })

      laser.visible = game.muzzleTimer > 0
      shockwave.visible = game.bombFlashTimer > 0
      if (shockwave.visible) {
        const life = game.bombFlashTimer / 0.28
        shockwave.scale.setScalar(0.26 + (1 - life) * 4.7)
        for (const mat of shockwaveMaterials) mat.opacity = life * 0.65
      }
    },
    dispose() {
      release(root)
      burstRing.dispose()
    },
  }
}

function FlightView({ game, view, onFrame, showPreview = false }: SpaceSceneProps) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const scene = useThree((state) => state.scene)
  const stage = useRef<ReturnType<typeof createStage> | null>(null)
  const previewTime = useRef(0)
  const lastGameTime = useRef(0)

  useLayoutEffect(() => {
    const activeStage = createStage()
    scene.add(activeStage.root)
    stage.current = activeStage

    return () => {
      scene.remove(activeStage.root)
      activeStage.dispose()
      stage.current = null
    }
  }, [scene])

  useFrame(({ gl }, delta) => {
    onFrame(delta)
    camera.rotation.set(view.pitch, view.yaw, 0, 'YXZ')
    // The menu formation is composed for a fixed 85° horizontal view. Limit
    // vertical overscan only in combat so portrait targets remain legible.
    const vertical = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(85) / 2) / camera.aspect)
    const degrees = THREE.MathUtils.radToDeg(vertical)
    const fov = showPreview ? degrees : THREE.MathUtils.clamp(degrees, 48, 76)
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    const frameDelta = showPreview
      ? Math.min(delta, 0.05)
      : THREE.MathUtils.clamp(game.elapsed - lastGameTime.current, 0, 0.05)
    if (showPreview) previewTime.current += frameDelta
    lastGameTime.current = game.elapsed
    const time = showPreview ? previewTime.current : game.elapsed
    stage.current?.update(game, time, frameDelta, camera, showPreview, gl.getPixelRatio())
  })

  return null
}

export function SpaceScene(props: SpaceSceneProps) {
  return (
    <Canvas
      aria-hidden="true"
      className={props.className}
      camera={{ near: 0.10, far: 700, position: [0, 0, 0], fov: 53 }}
      dpr={[1, 1.7]}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => props.onRendererReady?.(gl.domElement)}
      fallback={<div>WebGL 2 is required to display Hyper Jump.</div>}
    >
      <FlightView {...props} />
    </Canvas>
  )
}
