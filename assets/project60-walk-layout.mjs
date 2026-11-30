import { Vector3 } from 'three';

// Coordinates follow the Blender model in metres. Positive Z points to the entrance.
const floor = .39;
const scale = .01465;
const halfWidth = 356 * scale - .39;
const halfDepth = 223 * scale - .39;
const radius = .19;
const cell = .035;
const columns = Math.ceil(2 * halfWidth / cell);
const rows = Math.ceil(2 * halfDepth / cell);

// Start in the hall, facing the opening into the furnished living room.
export const walkStart = {
  x: (699 - 639) * scale, y: floor + 1.58, z: (406 - 396.5) * scale,
  yaw: Math.PI / 2, pitch: -.045,
};

const column = x => Math.floor((x + halfWidth) / cell);
const row = z => Math.floor((z + halfDepth) / cell);

// A cell intersects the triangle footprint if their projections overlap on all
// edge normals. This also works for walls, whose vertical faces project to lines.
function edgeAxis(a, b, c) {
  const nx = b.z - a.z;
  const nz = a.x - b.x;
  const end = nx * a.x + nz * a.z;
  const tip = nx * c.x + nz * c.z;
  const halfCell = (Math.abs(nx) + Math.abs(nz)) * cell / 2;
  return {nx, nz, min: Math.min(end, tip) - halfCell, max: Math.max(end, tip) + halfCell};
}

function markTriangle(grid, a, b, c) {
  // Floor finishes and door lintels do not obstruct a person walking upright.
  if (Math.max(a.y, b.y, c.y) <= floor + .09 || Math.min(a.y, b.y, c.y) >= floor + 1.96) return;
  const left = Math.max(0, column(Math.min(a.x, b.x, c.x)));
  const right = Math.min(columns - 1, column(Math.max(a.x, b.x, c.x)));
  const back = Math.max(0, row(Math.min(a.z, b.z, c.z)));
  const front = Math.min(rows - 1, row(Math.max(a.z, b.z, c.z)));
  const axes = [edgeAxis(a, b, c), edgeAxis(b, c, a), edgeAxis(c, a, b)];
  for (let j = back; j <= front; j++) {
    const z = (j + .5) * cell - halfDepth;
    for (let i = left; i <= right; i++) {
      const index = j * columns + i;
      if (grid[index]) continue;
      const x = (i + .5) * cell - halfWidth;
      let overlap = true;
      for (const axis of axes) {
        const t = x * axis.nx + z * axis.nz;
        if (t < axis.min || t > axis.max) { overlap = false; break; }
      }
      if (overlap) grid[index] = 1;
    }
  }
}

function interiorFootprints(interior) {
  const grid = new Uint8Array(columns * rows);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  interior.updateWorldMatrix(true, true);
  interior.traverse(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const positions = geometry.attributes.position;
    const indices = geometry.index;
    const count = indices ? indices.count : positions.count;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(positions, indices ? indices.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(positions, indices ? indices.getX(i + 1) : i + 1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(positions, indices ? indices.getX(i + 2) : i + 2).applyMatrix4(mesh.matrixWorld);
      markTriangle(grid, a, b, c);
    }
  });
  return grid;
}

// Add clearance for the visitor's body once, instead of testing the meshes every frame.
function addClearance(footprints) {
  const blocked = footprints.slice();
  const reach = Math.ceil(radius / cell);
  const offsets = [];
  for (let dz = -reach; dz <= reach; dz++) {
    for (let dx = -reach; dx <= reach; dx++) {
      if (Math.hypot(dx, dz) * cell <= radius) offsets.push([dx, dz]);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      if (!footprints[j * columns + i]) continue;
      for (const [dx, dz] of offsets) {
        const x = i + dx, z = j + dz;
        if (x >= 0 && x < columns && z >= 0 && z < rows) blocked[z * columns + x] = 1;
      }
    }
  }
  return blocked;
}

export function createWalkLayout(modelRoot) {
  const interior = modelRoot.getObjectByName('Interior');
  if (!interior) throw new Error('Walkthrough requires the project interior');
  const blocked = addClearance(interiorFootprints(interior));
  function canStand(x, z) {
    return Math.abs(x) <= halfWidth - radius && Math.abs(z) <= halfDepth - radius &&
      !blocked[row(z) * columns + column(x)];
  }
  function move(position, dx, dz) {
    // Small steps prevent crossing thin obstacles even when a frame is late.
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (cell / 2)));
    const stepX = dx / steps, stepZ = dz / steps;
    for (let i = 0; i < steps; i++) {
      const x = position.x + stepX, z = position.z + stepZ;
      if (canStand(x, z)) {
        position.x = x;
        position.z = z;
      } else if (stepX && canStand(x, position.z)) {
        position.x = x;
      } else if (stepZ && canStand(position.x, z)) {
        position.z = z;
      }
    }
  }
  return {canStand, move};
}
