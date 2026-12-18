/**
 * In-memory registry holding the raw browser `File` objects selected in Upload Documents
 * so the Product Onboarding Agent can read their actual bytes (PDF / images) when the
 * user advances to Processing. Kept outside React state & localStorage.
 */

const fileMap = new Map<string, File>()

export function registerDocumentFile(docId: string, file: File) {
  fileMap.set(docId, file)
}

export function getDocumentFile(docId: string): File | undefined {
  return fileMap.get(docId)
}

export function removeDocumentFile(docId: string) {
  fileMap.delete(docId)
}

export function clearDocumentFiles() {
  fileMap.clear()
}
