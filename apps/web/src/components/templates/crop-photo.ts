// Photo of a CV chosen in the start wizard: cropped in the browser to the portrait format the CV
// styles expect (3:4, as photo.jpg), then uploaded into the new project like any other file.

export const CV_PHOTO_WIDTH = 600;
export const CV_PHOTO_HEIGHT = 800;
export const CV_PHOTO_TYPES = ['image/jpeg', 'image/png'] as const;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('unreadable'));
    image.src = url;
  });
}

/**
 * JPEG of the photo in the CV format: the largest 3:4 area, centred across, a little above the
 * middle down (where a face usually is). The browser applies the EXIF orientation when drawing.
 */
export async function cropPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new Error('unreadable');
    const ratio = CV_PHOTO_WIDTH / CV_PHOTO_HEIGHT;
    const cropWidth = width / height > ratio ? height * ratio : width;
    const cropHeight = width / height > ratio ? height : width / ratio;
    const left = (width - cropWidth) / 2;
    const top = (height - cropHeight) * 0.3;
    const canvas = document.createElement('canvas');
    canvas.width = CV_PHOTO_WIDTH;
    canvas.height = CV_PHOTO_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('unreadable');
    // A transparent PNG gets a white background, as on paper.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, CV_PHOTO_WIDTH, CV_PHOTO_HEIGHT);
    context.drawImage(
      image,
      left,
      top,
      cropWidth,
      cropHeight,
      0,
      0,
      CV_PHOTO_WIDTH,
      CV_PHOTO_HEIGHT,
    );
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('unreadable'))),
        'image/jpeg',
        0.9,
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
