import AxeBuilder from '@axe-core/playwright';
import { expect, type Download, type Page } from '@playwright/test';
import { parseSong } from '../src/song/file';
import { heavySongFile } from './songs';
import { chooseFile, download, loopFrames, openApp, parseWav, saveWindow, saveWith, test } from './support';

/**
 * La ventana de guardado de ChipGRID en el navegador: guarda la canción, un WAV o un MP3, y siempre
 * descarga (una página no puede elegir carpeta). Cmd+S de una canción con archivo no la abre, y
 * guardar un audio no da la canción por guardada. Sin reproducir nada: el audio se calcula aparte.
 */

/** WebKit entrega el nombre descompuesto (NFD), como lo guarda macOS: se compara ya compuesto. */
const fileName = (file: Download) => file.suggestedFilename().normalize('NFC');
const unsavedDot = (page: Page) => page.getByRole('img', { name: 'Cambios sin guardar' });

async function rename(page: Page, title: string) {
  const field = page.getByRole('textbox', { name: 'Nombre de la canción' });
  await field.fill(title);
  await field.press('Enter');
}

/** Lo que dice la cabecera del primer fotograma de un MP3 (tras una etiqueta ID3, si la hay). */
function mp3Header(bytes: Uint8Array) {
  let at = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    at = 10 + ((bytes[6]! << 21) | (bytes[7]! << 14) | (bytes[8]! << 7) | bytes[9]!);
  }
  const [b0, b1, b2, b3] = [bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!];
  return {
    sync: b0 === 0xff && (b1 & 0xe0) === 0xe0,
    /** 3 = MPEG-1. */
    version: (b1 >> 3) & 3,
    /** 1 = Layer III. */
    layer: (b1 >> 1) & 3,
    /** Índice de la tabla de MPEG-1 Layer III: 11 = 192 kbps (10 sería 160). */
    bitrate: b2 >> 4,
    /** 0 = 44 100 Hz, 1 = 48 000 Hz. */
    rate: (b2 >> 2) & 3,
    /** 3 = mono; lo demás, estéreo. */
    mode: b3 >> 6,
  };
}

test('Guardar como guarda la canción: un .chipgrid que se puede abrir, y luego Ctrl+S no pregunta', async ({ page }) => {
  await openApp(page);
  await rename(page, 'Aventura');
  await expect(unsavedDot(page)).toBeVisible();

  const saved = await saveWith(page);
  expect(fileName(saved.file)).toBe('Aventura.chipgrid');
  const parsed = parseSong(saved.bytes.toString('utf8'));
  expect(parsed.ok && parsed.song.title).toBe('Aventura');
  await expect(unsavedDot(page)).toBeHidden();

  // Con archivo, Ctrl+S vuelve a escribirlo (en el navegador, a descargarlo) sin abrir la ventana.
  await rename(page, 'Aventura 2');
  const again = await download(page, () => page.keyboard.press('Control+s'));
  expect(fileName(again.file)).toBe('Aventura 2.chipgrid');
  await expect(saveWindow(page)).toBeHidden();
  await expect(unsavedDot(page)).toBeHidden();
});

test('un WAV desde Guardar como: con el loop marcado, no mudo, y la canción sigue sin guardar', async ({ page }) => {
  await openApp(page);
  await rename(page, 'Aventura');

  const wav = await saveWith(page, { format: 'WAV' });
  expect(fileName(wav.file)).toBe('Aventura - Bosque.wav');
  const info = parseWav(wav.bytes);
  expect(info.sampleRate).toBe(44_100);
  expect(info.frames).toBe(loopFrames(4, 4, 140, 44_100));
  expect(info.loop).toEqual({ count: 1, start: 0, end: info.frames - 1, playCount: 0 });
  expect(info.peak, 'el WAV no está mudo').toBeGreaterThan(0.1);
  await expect(page.getByText('Se guardó «Aventura - Bosque.wav».')).toBeVisible();

  // Un audio no es la canción: sigue sin guardar y sin archivo, así que Ctrl+S abre la ventana.
  await expect(unsavedDot(page)).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(saveWindow(page)).toBeVisible();
  await expect(saveWindow(page).getByRole('radio', { name: 'Canción' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(saveWindow(page)).toBeHidden();
});

test('un MP3 desde Exportar: cabecera de 192 kbps en estéreo, su tamaño, y Exportar lo recuerda', async ({ page }) => {
  await openApp(page);
  // La extensión escrita se cambia por la del formato, no se repite.
  const mp3 = await saveWith(page, { via: 'Exportar', format: 'MP3', name: 'Aventura.wav' });
  expect(fileName(mp3.file)).toBe('Aventura.mp3');
  const header = mp3Header(mp3.bytes);
  const KBPS_192 = 11;
  expect(header).toEqual({ sync: true, version: 3, layer: 1, bitrate: KBPS_192, rate: 0, mode: header.mode });
  expect(header.mode, 'estéreo').not.toBe(3);
  // «Bosque»: 6,86 s a 192 kbps son unos 164 600 bytes, más el retardo del codificador.
  const expected = (loopFrames(4, 4, 140, 44_100) / 44_100) * (192_000 / 8);
  expect(mp3.bytes.length).toBeGreaterThan(expected * 0.97);
  expect(mp3.bytes.length).toBeLessThan(expected * 1.03);
  await expect(page.getByText('Se guardó «Aventura.mp3».')).toBeVisible();

  // La próxima vez, Exportar propone MP3.
  await page.getByRole('button', { name: 'Exportar' }).click();
  await expect(saveWindow(page).getByRole('radio', { name: 'MP3' })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
});

test('cancelar mientras se calcula el audio no descarga nada', async ({ page }) => {
  await openApp(page);
  // La canción más pesada: 16 compases, que tardan en calcularse.
  await chooseFile(page, async () => {
    await page.getByRole('button', { name: 'Archivo' }).click();
    await page.getByRole('menuitem').filter({ has: page.getByText('Abrir…', { exact: true }) }).click();
  }, { name: 'pesada.chipgrid', mimeType: 'application/json', buffer: heavySongFile() });
  await expect(page.getByRole('textbox', { name: 'Nombre de la canción' })).toHaveValue('Pesada');

  let downloads = 0;
  page.on('download', () => void (downloads += 1));
  await page.getByRole('button', { name: 'Exportar' }).click();
  const dialog = saveWindow(page);
  await dialog.getByRole('radio', { name: 'MP3' }).click();
  await dialog.getByRole('radio', { name: '48 kHz' }).click();
  await dialog.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(dialog.getByRole('progressbar')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toBeHidden();
  // Lo que tardaría en terminar el cálculo, y algo más: no llega ninguna descarga ni ningún aviso.
  await page.waitForTimeout(4000);
  expect(downloads).toBe(0);
  await expect(page.getByText(/^Se guardó/)).toHaveCount(0);
});

test('axe: la ventana de guardado abierta desde Guardar como, sin fallos graves ni de contraste', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Archivo' }).click();
  await page.getByRole('menuitem').filter({ has: page.getByText('Guardar como…', { exact: true }) }).click();
  await expect(saveWindow(page)).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});
