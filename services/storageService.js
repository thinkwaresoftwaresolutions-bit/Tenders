import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { storage, isFirebaseConfigured } from "@/lib/firebase";

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB

function fileToDataUrl(file) {
  return new Promise((resolve) => {
    if (file.size > 1.5 * 1024 * 1024) {
      resolve(URL.createObjectURL(file));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve(URL.createObjectURL(file));
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads a document/receipt to Firebase Storage (or Local preview URL in local mode).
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

  if (!isFirebaseConfigured || !storage) {
    const url = await fileToDataUrl(file);
    return {
      name: file.name,
      url,
      path: fullPath,
      size: file.size,
      contentType: file.type || "application/octet-stream",
      uploadedAt: new Date().toISOString(),
    };
  }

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
}

export async function deleteFileFromStorage(filePath) {
  if (!isFirebaseConfigured || !storage || !filePath) return;
  try {
    const storageRef = ref(storage, filePath);
    await deleteObject(storageRef);
  } catch (err) {
    if (err?.code !== "storage/object-not-found") {
      console.warn("Storage delete warning:", err?.message || err);
    }
  }
}
