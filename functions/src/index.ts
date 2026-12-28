/*
 * Recipe image variants. Replaces the Firebase "Resize Images" extension
 * (firebase/storage-resize-images), which Firebase shuts down on 2027-03-31.
 * The resize rules live in ./resize.ts, ported from the extension's source.
 * Runbook: docs/IMAGE_PIPELINE.md.
 */

import { initializeApp } from 'firebase-admin/app'
import { getStorage } from 'firebase-admin/storage'
import { onObjectFinalized } from 'firebase-functions/v2/storage'
import { handleUpload } from './handler'
import { StorageObjectLike } from './resize'

initializeApp()

// Default bucket. The region has to fit both projects' buckets: dev's is in
// us-east1, and prod's is US multi-region, which takes any US region. 1 GiB
// matches the extension's setting.
export const generateRecipeImageVariants = onObjectFinalized(
  { region: 'us-east1', memory: '1GiB' },
  async event => {
    const object = event.data as StorageObjectLike
    await handleUpload(getStorage().bucket(object.bucket), object)
  }
)
