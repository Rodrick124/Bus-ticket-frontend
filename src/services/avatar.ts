import { ApiError } from '../api/error.ts';

const SIZE = 320;

/** The file types the backend accepts. */
export const photoTypes = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Crop a chosen picture to a small square before sending it. Phone photos are often larger than
 * the backend's 2 MB limit, and this also removes details saved in the file, such as its location.
 */
export async function toAvatar(file: File): Promise<Blob> {
  const unreadable = () => new ApiError('FILE_TYPE', 'Choose a JPEG, PNG or WebP picture.');
  if (!photoTypes.includes(file.type)) throw unreadable();
  const picture = await createImageBitmap(file).catch(() => { throw unreadable(); });
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, SIZE, SIZE);
  context.drawImage(
    picture,
    (picture.width - side) / 2, (picture.height - side) / 2, side, side,
    0, 0, SIZE, SIZE,
  );
  picture.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(unreadable())), 'image/jpeg', 0.88);
  });
}

const LOGO_SIZE = 640;

/**
 * Shrink a company logo to fit in a 640 px square, keeping its shape and any transparency. Small
 * logos keep their size.
 */
export async function toLogo(file: File): Promise<Blob> {
  const unreadable = () => new ApiError('FILE_TYPE', 'Choose a JPEG, PNG or WebP picture.');
  if (!photoTypes.includes(file.type)) throw unreadable();
  const picture = await createImageBitmap(file).catch(() => { throw unreadable(); });
  const scale = Math.min(1, LOGO_SIZE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  // PNG keeps transparent backgrounds.
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(unreadable())), 'image/png');
  });
}
