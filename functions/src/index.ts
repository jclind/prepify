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

// Default bucket, us-central1 (the extension's default location; Prepify's
// .env doesn't set one). 1 GiB matches FUNCTION_MEMORY=1024.
export const generateRecipeImageVariants = onObjectFinalized(
  { region: 'us-central1', memory: '1GiB' },
  async event => {
    const object = event.data as StorageObjectLike
    await handleUpload(getStorage().bucket(object.bucket), object)
  }
)
