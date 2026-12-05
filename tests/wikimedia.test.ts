import { describe, expect, it } from 'vitest'
import { scenicScore, toCommonsRef } from '../server/photos/wikimedia.js'
import { photoUrl } from '../shared/schema/photo.js'

const page = (over: Record<string, unknown> = {}, title = 'File:Munnar hills.jpg') => ({
  pageid: 42,
  title,
  imageinfo: [
    {
      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Munnar.jpg/1920px-Munnar.jpg',
      thumbwidth: 1920,
      thumbheight: 1280,
      width: 4000,
      height: 2667,
      mime: 'image/jpeg',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Munnar_hills.jpg',
      extmetadata: { Artist: { value: '<a href="x">Asha</a>' } },
      ...over,
    },
  ],
})

describe('Wikimedia place photos', () => {
  it('keeps a wide photograph with its author and file page', () => {
    const ref = toCommonsRef(page(), 'Kerala')
    expect(ref?.provider).toBe('wikimedia')
    expect(ref?.credit.name).toBe('Asha')
    expect(ref?.place).toBe('Kerala')
  })
  it('drops maps and flags, tall pictures, small ones and non photos', () => {
    expect(toCommonsRef(page({}, 'File:Kerala locator map.jpg'), 'Kerala')).toBeNull()
    expect(toCommonsRef(page({ width: 2000, height: 3000 }), 'Kerala')).toBeNull()
    expect(toCommonsRef(page({ width: 800, height: 500 }), 'Kerala')).toBeNull()
    expect(toCommonsRef(page({ mime: 'image/svg+xml' }), 'Kerala')).toBeNull()
  })
  it('refuses an image from any other site', () => {
    expect(toCommonsRef(page({ thumburl: 'https://example.com/x.jpg' }), 'Kerala')).toBeNull()
  })
  it('ranks a travel view above a stadium or a terminal', () => {
    expect(scenicScore('File:Kerala backwaters.jpg')).toBeGreaterThan(scenicScore('File:Azadi Stadium.jpg'))
    expect(scenicScore('File:Container terminal.JPG')).toBeLessThan(0)
  })
  it('uses the saved thumbnail address as it is', () => {
    const url = toCommonsRef(page(), 'Kerala')!.baseUrl
    expect(photoUrl(url, 480)).toBe(url)
  })
})
