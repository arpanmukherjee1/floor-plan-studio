import { describe, expect, it } from 'vitest';
import { asScan, roomMesh } from '../testing/boxRoomMesh';
import type { RoomScan } from '../types';
import { markerKind, readScanFile } from './readScanFile';
import { writeScanFile } from './writeScanFile';

const mesh = roomMesh([[0, 0], [2, 0], [2, 2], [0, 2]], 2.5);
const scan: RoomScan = {
  ...asScan({ ...mesh, colors: new Uint8Array(mesh.positions.length).fill(120) }),
  markers: [{ id: 'm1', kind: 'door', label: 'Front door', position: [1, 1, 0] }],
  path: [[0.5, 0.5], [1, 1]],
  sightLines: Float32Array.from([1, 1, 1, 2, 1, 1]),
  north: [0, -1],
  source: 'phone',
};

describe('scan files', () => {
  it('come back complete after saving', async () => {
    const file = new File([await writeScanFile(scan)], 'kitchen.fpscan.txt');
    const { scan: back, notes } = await readScanFile(file);
    expect(notes).toEqual([]);
    expect(back.markers).toEqual(scan.markers);
    expect(back.path).toEqual(scan.path);
    expect(back.north).toEqual(scan.north);
    expect(back.source).toBe('phone');
    expect([...back.sightLines!]).toEqual([...scan.sightLines!]);
    expect(back.mesh.indices.length).toBe(mesh.indices.length);
    expect(back.mesh.colors![0]).toBe(120);
  });

  it('reads an OBJ mesh', async () => {
    const lines = [];
    for (let i = 0; i < mesh.positions.length; i += 3) lines.push(`v ${mesh.positions[i]} ${mesh.positions[i + 1]} ${mesh.positions[i + 2]}`);
    for (let i = 0; i < mesh.indices.length; i += 3) lines.push(`f ${mesh.indices[i] + 1} ${mesh.indices[i + 1] + 1} ${mesh.indices[i + 2] + 1}`);
    const { scan: back } = await readScanFile(new File([lines.join('\n')], 'room.obj'));
    expect(back.name).toBe('room');
    expect(back.mesh.indices.length).toBe(mesh.indices.length);
  });

  it('explains what is wrong with files it cannot use', async () => {
    const cloud = 'ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nproperty float y\nproperty float z\nend_header\n0 0 0\n';
    await expect(readScanFile(new File([cloud], 'a.ply'))).rejects.toThrow(/no surface/);
    await expect(readScanFile(new File(['hello'], 'a.glb'))).rejects.toThrow(/not a scan/);
  });

  it('understands marker names from Room LiDAR', () => {
    expect(['Door', 'Window', 'Bed', 'Socket'].map(markerKind)).toEqual(['door', 'window', 'furniture', 'other']);
  });
});
