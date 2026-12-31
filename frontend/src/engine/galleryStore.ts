/**
 * Persistent Browser Studio Gallery backed by IndexedDB (with in-memory fallback).
 * Keeps generated couple swaps available across page refreshes on Netlify without needing a database server.
 */

import type { GalleryItem } from '../types'

const DB_NAME = 'antigravity_couple_studio_v1'
const STORE_NAME = 'gallery_outputs'
const MAX_ITEMS = 24

let memoryFallback: GalleryItem[] = []

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function listLocalGallery(): Promise<GalleryItem[]> {
  const db = await openDb()
  if (!db) return [...memoryFallback]

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const req = store.getAll()
      req.onsuccess = () => {
        const items = (req.result as GalleryItem[] | undefined) || []
        items.sort((a, b) => b.created_at.localeCompare(a.created_at))
        resolve(items)
      }
      req.onerror = () => resolve([...memoryFallback])
    } catch {
      resolve([...memoryFallback])
    }
  })
}

export async function saveLocalGalleryItem(item: GalleryItem): Promise<void> {
  memoryFallback = [item, ...memoryFallback.filter((i) => i.id !== item.id)].slice(0, MAX_ITEMS)

  const db = await openDb()
  if (!db) return

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.put(item)

      // Prune oldest items beyond MAX_ITEMS
      const getAllReq = store.getAll()
      getAllReq.onsuccess = () => {
        const all = (getAllReq.result as GalleryItem[] | undefined) || []
        if (all.length > MAX_ITEMS) {
          all.sort((a, b) => b.created_at.localeCompare(a.created_at))
          for (const oldItem of all.slice(MAX_ITEMS)) {
            store.delete(oldItem.id)
          }
        }
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

export async function deleteLocalGalleryItem(id: string): Promise<void> {
  memoryFallback = memoryFallback.filter((i) => i.id !== id && i.filename !== id)

  const db = await openDb()
  if (!db) return

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}
