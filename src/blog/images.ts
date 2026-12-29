import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "../firebaseConfig";

const MAX_WIDTH = 1600;

/** Phone photos are often 5-10 MB. Shrink them before uploading. */
async function shrink(file: Blob): Promise<Blob> {
  if (file.type === "image/gif") return file; // A canvas would drop the animation.
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (err) {
    throw new Error("That image couldn’t be read. Try saving it as a JPEG or PNG first.");
  }
  const scale = Math.min(1, MAX_WIDTH / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  // Browsers that can't write WebP return a PNG here, which is also fine.
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
  if (!blob) throw new Error("That image couldn’t be processed.");
  return blob;
}

export async function uploadImage(file: Blob, uid: string): Promise<string> {
  const image = await shrink(file);
  const target = ref(storage, `blog-uploads/${uid}/${crypto.randomUUID()}`);
  await uploadBytes(target, image, {
    contentType: image.type,
    cacheControl: "public, max-age=31536000, immutable",
  });
  return getDownloadURL(target);
}

/**
 * Pasted images arrive embedded in the HTML and would quickly pass Firestore's
 * 1 MB document limit, so upload them and link to them instead.
 */
export async function uploadEmbeddedImages(html: string, uid: string): Promise<string> {
  if (!html.includes("data:image")) return html;
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const img of Array.from(body.querySelectorAll<HTMLImageElement>('img[src^="data:image"]'))) {
    const blob = await (await fetch(img.src)).blob();
    img.src = await uploadImage(blob, uid);
  }
  return body.innerHTML;
}
