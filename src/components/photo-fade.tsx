import * as React from 'react'

/**
 * A photo that crossfades when `src` changes: the new one loads above the last
 * one, then gets `data-on`; the old one gives it up and fades out. The look of
 * both states lives in the caller's class. Decorative.
 */
export function PhotoFade({
  src,
  srcSet,
  sizes,
  className,
}: {
  src: string | null
  srcSet?: string
  sizes?: string
  className: string
}) {
  const [layers, setLayers] = React.useState<{ src: string; srcSet?: string }[]>([])
  const [loaded, setLoaded] = React.useState<ReadonlySet<string>>(new Set())

  // The newest goes last, over the one before it (state adjusted while rendering, no effect needed).
  if (src && layers.at(-1)?.src !== src)
    setLayers((old) => [...old.filter((l) => l.src !== src).slice(-1), { src, srcSet }])
  if (!src && layers.length > 0) setLayers([])

  // The photo before stays lit until the new one has arrived.
  const on = src && loaded.has(src) ? src : [...layers].reverse().find((l) => loaded.has(l.src))?.src
  const mark = (key: string) => setLoaded((old) => (old.has(key) ? old : new Set(old).add(key)))

  return layers.map((layer) => (
    <img
      key={layer.src}
      // A cached image can finish before React attaches onLoad.
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0) mark(layer.src)
      }}
      src={layer.src}
      srcSet={layer.srcSet}
      sizes={layer.srcSet ? sizes : undefined}
      alt=""
      decoding="async"
      draggable={false}
      onLoad={() => mark(layer.src)}
      data-on={layer.src === on || undefined}
      className={className}
    />
  ))
}
