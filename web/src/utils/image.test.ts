import { describe, expect, it } from 'vitest';
import { fitWithin, formatBytes, jpegName } from './image';

describe('fitWithin', () => {
  it('reduce el lado mayor a 1280 px sin deformar', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 960, height: 1280 });
  });

  it('no agranda fotos pequeñas', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1280, 720)).toEqual({ width: 1280, height: 720 });
  });
});

describe('jpegName / formatBytes', () => {
  it('cambia la extensión a .jpg', () => {
    expect(jpegName('columnas piso 5.HEIC')).toBe('columnas piso 5.jpg');
    expect(jpegName('plano.png')).toBe('plano.jpg');
    expect(jpegName('sin_extension')).toBe('sin_extension.jpg');
  });

  it('muestra el peso en KB o MB', () => {
    expect(formatBytes(300 * 1024)).toBe('300 KB');
    expect(formatBytes(3.4 * 1024 * 1024)).toBe('3.4 MB');
  });
});
