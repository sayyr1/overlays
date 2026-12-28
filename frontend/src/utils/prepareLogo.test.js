import { prepareLogo } from './prepareLogo';

const file = (size, type = 'image/png', name = 'logo.png') => { const value = new File(['x'], name, { type }); Object.defineProperty(value, 'size', { value: size }); return value; };
const MB = 1024 * 1024;
const original = { Image: global.Image, create: URL.createObjectURL, revoke: URL.revokeObjectURL };
let drawn, blobs;
beforeEach(() => {
  drawn = []; blobs = [];
  URL.createObjectURL = jest.fn(() => 'blob:x'); URL.revokeObjectURL = jest.fn();
  global.Image = class { naturalWidth = 6000; naturalHeight = 3000; set src(value) { setTimeout(() => this.onload()); } };
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: (image, x, y, width, height) => drawn.push([width, height]) });
  jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(blobs.shift() || new Blob(['y'], { type: 'image/webp' })));
});
afterEach(() => { jest.restoreAllMocks(); global.Image = original.Image; URL.createObjectURL = original.create; URL.revokeObjectURL = original.revoke; });

test('un logo liviano se sube tal cual', async () => {
  const small = file(300 * 1024);
  expect(await prepareLogo(small)).toBe(small);
  expect(drawn).toEqual([]);
});
test('un logo pesado se reduce conservando su proporción', async () => {
  const result = await prepareLogo(file(12 * MB));
  expect(drawn).toEqual([[1200, 600]]);
  expect(result).toMatchObject({ name: 'logo.webp', type: 'image/webp' });
});
test('si todavía pesa demasiado, prueba un tamaño menor', async () => {
  blobs = [file(5 * MB, 'image/png')];
  await prepareLogo(file(12 * MB));
  expect(drawn).toEqual([[1200, 600], [800, 400]]);
});
test('explica qué hacer con un formato no admitido, un SVG enorme o una imagen dañada', async () => {
  await expect(prepareLogo(file(10, 'image/heic'))).rejects.toThrow('PNG, JPG');
  await expect(prepareLogo(file(4 * MB, 'image/svg+xml'))).rejects.toThrow('Expórtalo como PNG');
  global.Image = class { set src(value) { setTimeout(() => this.onerror()); } };
  await expect(prepareLogo(file(2 * MB))).rejects.toThrow('No se pudo leer');
});
