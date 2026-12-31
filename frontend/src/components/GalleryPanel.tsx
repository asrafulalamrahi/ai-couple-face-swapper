import { Download, Trash2, Images, Eye } from 'lucide-react'
import type { GalleryItem } from '../types'

interface GalleryPanelProps {
  items: GalleryItem[]
  onSelect: (item: GalleryItem) => void
  onDelete: (item: GalleryItem) => void
}

export default function GalleryPanel({
  items,
  onSelect,
  onDelete,
}: GalleryPanelProps) {
  return (
    <section className="glass-card p-6 space-y-4 mt-10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Images className="w-5 h-5 text-[var(--color-uv-glow)]" />
          <h3
            className="text-lg font-semibold text-[var(--color-snow)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Studio Outputs Gallery
          </h3>
        </div>
        <span className="text-xs text-[var(--color-ghost)]">
          {items.length} {items.length === 1 ? 'saved swap' : 'saved swaps'}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-[var(--color-ghost)] text-center py-6">
          Your generated couple face swaps will automatically appear here for instant download and comparison.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="group relative rounded-xl overflow-hidden border border-[rgba(99,102,241,0.2)] bg-black aspect-square"
            >
              <img
                src={item.preview_url}
                alt={item.filename}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity p-2 flex flex-col justify-end gap-1.5">
                <span className="text-[10px] text-white/80 truncate font-mono">
                  #{item.job_id}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    className="flex-1 py-1 px-1.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-medium flex items-center justify-center gap-1 transition-colors"
                    title="View result"
                  >
                    <Eye className="w-3 h-3" />
                    View
                  </button>
                  <a
                    href={item.download_url}
                    download={item.filename}
                    className="p-1.5 rounded-md bg-[var(--color-uv-start)] hover:bg-[var(--color-uv-mid)] text-white transition-colors"
                    title="Download image"
                    aria-label={`Download ${item.filename}`}
                  >
                    <Download className="w-3 h-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onDelete(item)}
                    className="p-1.5 rounded-md bg-red-500/75 hover:bg-red-500 text-white transition-colors"
                    title="Delete image"
                    aria-label={`Delete ${item.filename}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
