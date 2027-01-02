import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { storage, isFirebaseConfigured } from "@/lib/firebase";

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_INLINE_PDF_BYTES = 450 * 1024; // 450 KB (safe within 1 MB Firestore doc limit)

let storageUnavailableForSession = false;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function compressImageToDataUrl(file, maxDim = 1150, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || "");
      const img = new window.Image();
      img.onload = () => {
        try {
          let w = img.width || 1;
          let h = img.height || 1;
          if (w > h && w > maxDim) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else if (h >= w && h > maxDim) {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL("image/jpeg", quality);
          if (out.length > 260 * 1024) {
            out = canvas.toDataURL("image/jpeg", 0.55);
          }
          resolve(out);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

async function fileToFirestoreSafeUrl(file) {
  const isImage =
    (file.type || "").toLowerCase().startsWith("image/") ||
    /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name || "");

  if (isImage && typeof window !== "undefined") {
    return compressImageToDataUrl(file);
  }

  if (file.size <= MAX_INLINE_PDF_BYTES) {
    return readFileAsDataUrl(file);
  }

  throw new Error(
    "Firebase Storage bucket active nahi hai; please upload an image (JPG/PNG) or a PDF under 450 KB."
  );
}

/**
 * Uploads a document/receipt to Firebase Storage, falling back automatically
 * to compressed Data URL persistence when Firebase Storage is unavailable.
 */
export async function uploadFileToStorage(file, folderPath) {
  if (!file) {
    throw new Error("No file selected for upload.");
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("File size exceeds the 20 MB limit.");
  }

  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const fullPath = `${folderPath}/${safeName}`;

  if (!isFirebaseConfigured || !storage || storageUnavailableForSession) {
    const url = await fileToFirestoreSafeUrl(file);
    return {
      name: file.name,
      url,
      path: fullPath,
      size: file.size,
      contentType: file.type || "application/octet-stream",
      uploadedAt: new Date().toISOString(),
    };
  }

  try {
    const storageRef = ref(storage, fullPath);
    await uploadBytes(storageRef, file, {
      contentType: file.type || "application/octet-stream",
    });
    const url = await getDownloadURL(storageRef);

    return {
      name: file.name,
      url,
      path: fullPath,
      size: file.size,
      contentType: file.type || "application/octet-stream",
      uploadedAt: new Date().toISOString(),
    };
  } catch (err) {
    const code = err?.code || "";
    if (
      code === "storage/unknown" ||
      code === "storage/unauthorized" ||
      code === "storage/bucket-not-found" ||
      code === "storage/project-not-found" ||
      code === "storage/retry-limit-exceeded"
    ) {
      storageUnavailableForSession = true;
    }
    const url = await fileToFirestoreSafeUrl(file);
    return {
      name: file.name,
      url,
      path: fullPath,
      size: file.size,
      contentType: file.type || "application/octet-stream",
      uploadedAt: new Date().toISOString(),
    };
  }
}

export function openDocumentUrl(url) {
  if (!url || typeof window === "undefined") return;
  if (!url.startsWith("data:")) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  try {
    const [header, b64] = url.split(",");
    const mimeMatch = /data:([^;]+)/.exec(header || "");
    const mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
    const bin = window.atob(b64 || "");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
    window.open(blobUrl, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export async function deleteFileFromStorage(filePath) {
  if (
    !isFirebaseConfigured ||
    !storage ||
    !filePath ||
    storageUnavailableForSession
  ) {
    return;
  }
  try {
    const storageRef = ref(storage, filePath);
    await deleteObject(storageRef);
  } catch (err) {
    if (
      err?.code !== "storage/object-not-found" &&
      err?.code !== "storage/unknown"
    ) {
      console.warn("Storage delete warning:", err?.message || err);
    }
  }
}
